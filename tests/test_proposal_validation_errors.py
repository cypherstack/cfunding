"""Check the proposal API's schema-error responses without starting services."""
import json
import unittest
from unittest.mock import AsyncMock, patch

from funding import factory
from funding.models.database import Proposal
from funding.proposals.api import bp_proposals_api


class ProposalValidationErrorsTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        app = factory.create_app()
        app.config["TESTING"] = True
        app.before_serving_funcs.clear()
        app.register_blueprint(bp_proposals_api)
        self.client = app.test_client()
        upsert = patch.object(Proposal, "upsert", new_callable=AsyncMock)
        self.upsert = upsert.start()
        self.addCleanup(upsert.stop)

    async def test_reports_each_invalid_field_without_echoing_submitted_values(self):
        response = await self.client.post("/api/proposals/upsert", json={
            "title": "short",
            "markdown": "An otherwise valid proposal description.",
            "funds_target": 0,
            "category": 3,
            "addr_receiving": "example",
        })

        self.assertEqual(response.status_code, 400)
        errors = json.loads((await response.get_json())["errors"])
        messages = {tuple(error["loc"]): error["msg"] for error in errors}
        self.assertIn("8 characters", messages[("title",)])
        self.assertIn("greater than 0", messages[("funds_target",)])
        self.assertIn("8 characters", messages[("addr_receiving",)])
        self.assertEqual(len(messages), 3)
        self.assertNotIn("example", await response.get_data(as_text=True))
        self.upsert.assert_not_awaited()

    async def test_non_object_json_returns_generic_400(self):
        response = await self.client.post("/api/proposals/upsert", json=[])

        self.assertEqual(response.status_code, 400)
        self.assertEqual(await response.get_json(), {"error": "Invalid request data."})
        self.upsert.assert_not_awaited()
