// Run with Node 18+: node --test tests/proposal_validation_ui.test.cjs
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {setImmediate} = require('node:timers/promises');
const {test} = require('node:test');
const vm = require('node:vm');

const root = join(__dirname, '..', 'funding');
const apiScript = readFileSync(join(root, 'static/js/main.js'), 'utf8');
const formScript = readFileSync(join(root, 'templates/proposals/edit.html'), 'utf8')
  .match(/<script>([\s\S]*?)<\/script>/)[1];

async function submit(body, status, contentType = 'application/json') {
  const alerts = ['stale error'];
  const location = {href: '/proposals/new'};
  const context = vm.createContext({
    console: {log() {}},
    window: {location},
    document: {
      getElementById(id) {
        if (id === 'error') {
          return {replaceChildren: () => alerts.splice(0), appendChild: alert => alerts.push(alert)};
        }
      },
      createElement: () => ({setAttribute(name, value) { this[name] = value; }}),
    },
    EasyMDE: class { codemirror = {on() {}}; value() { return ''; } },
    FormData: class { get() { return null; } },
    fetch: () => Promise.resolve(new Response(body, {status, headers: {'Content-Type': contentType}})),
  });
  vm.runInContext(apiScript, context);
  vm.runInContext(formScript, context);
  assert.equal(context.formSubmit(), false);
  await setImmediate();
  return {alerts, href: location.href};
}

test('renders all field messages as text, without navigating', async () => {
  const result = await submit(JSON.stringify({errors: JSON.stringify([
    {loc: ['title'], msg: 'use at least 8 characters'},
    {loc: ['funds_target'], msg: '<b>must be positive</b>'},
  ])}), 400);
  assert.deepEqual(result.alerts.map(alert => alert.textContent), [
    'title: use at least 8 characters', 'funds_target: <b>must be positive</b>',
  ]);
  assert.ok(result.alerts.every(alert => alert.role === 'alert' && !('innerHTML' in alert)));
  assert.equal(result.href, '/proposals/new');
});

test('unexpected failure responses show a fallback without navigating', async () => {
  for (const [body, type] of [['{}', 'application/json'], ['unavailable', 'text/html']]) {
    const result = await submit(body, 500, type);
    assert.deepEqual(result.alerts.map(alert => alert.textContent), [
      'Could not submit the proposal. Please try again.',
    ]);
    assert.equal(result.href, '/proposals/new');
  }
});

test('successful submission clears old errors and still navigates', async () => {
  assert.deepEqual(await submit('{"url":"/proposals/new-idea"}', 200), {
    alerts: [], href: '/proposals/new-idea',
  });
});
