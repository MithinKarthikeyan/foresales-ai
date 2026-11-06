import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi import HTTPException

import main


class ModelMetricsEndpointTests(unittest.TestCase):
    def test_returns_the_saved_scores(self):
        scores = {"summary": {"model": {"mae": 1.5}}, "horizon_days": 14}

        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "metrics.json"
            path.write_text(json.dumps(scores), encoding="utf-8")

            with patch.object(main, "METRICS_FILE", path):
                self.assertEqual(main.model_metrics(), scores)

    def test_missing_file_gives_a_helpful_404(self):
        with tempfile.TemporaryDirectory() as folder:
            with patch.object(main, "METRICS_FILE", Path(folder) / "missing.json"):
                with self.assertRaises(HTTPException) as caught:
                    main.model_metrics()

        self.assertEqual(caught.exception.status_code, 404)
        self.assertIn("evaluate_model.py", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
