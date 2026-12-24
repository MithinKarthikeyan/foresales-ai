import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from io import BytesIO

from fastapi import HTTPException
from pydantic import ValidationError

import ai_agent
import main


def http_error(code):
    return HTTPError("http://x", code, "err", {}, BytesIO(b"{}"))


class ChatTests(unittest.TestCase):
    def test_empty_body_is_rejected(self):
        with self.assertRaises(ValidationError):
            main.ChatRequest()

    def test_gemini_down_gives_friendly_answer_not_error(self):
        with patch.object(ai_agent, "generate_answer", side_effect=RuntimeError("boom")):
            result = ai_agent.answer_sales_question("tell me a joke")
        self.assertEqual(result["sections"][0]["source"], "error")
        self.assertIn("unavailable", result["answer"])

    def test_gemini_answer_is_used_for_open_questions(self):
        with patch.object(ai_agent, "generate_answer", return_value="Hello"):
            result = ai_agent.answer_sales_question("tell me a joke")
        self.assertEqual(result["sections"][0]["source"], "ai")

    def test_chat_endpoint_returns_success(self):
        with patch.object(ai_agent, "generate_answer", return_value="Hi"):
            out = main.chat(main.ChatRequest(question="tell me a joke"))
        self.assertEqual(out["status"], "success")


class FallbackModelTests(unittest.TestCase):
    def test_retired_model_falls_back_to_next(self):
        calls = []

        class Resp:
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self):
                return b'{"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}'

        def fake_urlopen(request, timeout=0):
            calls.append(request.full_url)
            if len(calls) == 1:
                raise http_error(404)
            return Resp()

        with patch.object(ai_agent, "GOOGLE_API_KEY", "k"), \
             patch.object(ai_agent, "GOOGLE_MODEL", "old-model"), \
             patch.object(ai_agent, "GOOGLE_FALLBACK_MODELS", ["new-model"]), \
             patch.object(ai_agent, "build_data_context", return_value=""), \
             patch.object(ai_agent, "urlopen", fake_urlopen):
            self.assertEqual(ai_agent.generate_answer("q"), "ok")

        self.assertIn("old-model", calls[0])
        self.assertIn("new-model", calls[1])


class ToolCallingTests(unittest.TestCase):
    def test_gemini_function_call_executes_tool_and_returns_answer(self):
        payloads = []
        responses = [
            b'{"candidates":[{"content":{"parts":[{"functionCall":{"name":"forecast_sales","args":{"days":5}}}]}}]}',
            b'{"candidates":[{"content":{"parts":[{"text":"Next 5 days total is 100."}]}}]}',
        ]

        class Resp:
            def __init__(self, body): self.body = body
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def read(self): return self.body

        def fake_urlopen(request, timeout=0):
            payloads.append(json.loads(request.data.decode("utf-8")))
            return Resp(responses[len(payloads) - 1])

        import json
        with patch.object(ai_agent, "GOOGLE_API_KEY", "k"), \
             patch.object(ai_agent, "build_data_context", return_value=""), \
             patch.object(ai_agent, "run_tool", return_value={"total_predicted_sales": 100}) as mock_tool, \
             patch.object(ai_agent, "urlopen", fake_urlopen):
            answer = ai_agent.generate_answer("Compare categories with 5-day forecast")

        self.assertEqual(answer, "Next 5 days total is 100.")
        mock_tool.assert_called_once_with("forecast_sales", days=5)
        self.assertEqual(len(payloads), 2)
        self.assertIn("functionResponse", payloads[1]["contents"][-1]["parts"][0])

    def test_unknown_tool_call_returns_error_payload_safely(self):
        out = ai_agent._execute_tool_call({"name": "drop_table", "args": {}})
        self.assertIn("error", out)


class ForecastEdgeCaseTests(unittest.TestCase):
    def test_days_limits_are_enforced_by_the_route(self):
        from fastapi.testclient import TestClient
        client = TestClient(main.app)
        self.assertEqual(client.get("/forecast?days=0").status_code, 422)
        self.assertEqual(client.get("/forecast?days=31").status_code, 422)
        self.assertEqual(client.get("/forecast?days=abc").status_code, 422)

    def test_health_reports_checks(self):
        out = main.health_check()
        self.assertIn(out["status"], ("healthy", "degraded"))
        self.assertIn("forecast_model", out["checks"])


if __name__ == "__main__":
    unittest.main()
