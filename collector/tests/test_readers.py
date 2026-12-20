import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import agy
import codex


class Agy(unittest.TestCase):
    def test_rows(self):
        doc = {"status": "SUCCESS", "command": {"data": {"groups": [{
            "name": "Gemini Models",
            "buckets": [
                {"window": "weekly", "remaining_fraction": 0.759, "reset_time": "2026-12-24T02:24:06Z"},
                {"window": "5h", "remaining_fraction": 1},
                {"window": "daily", "remaining_fraction": 1},
            ]}]}}}
        self.assertEqual(agy.parse(doc), [
            {"tool": "agy", "group": "Gemini", "window": "week", "left": 76, "resets": 1798079046000},
            {"tool": "agy", "group": "Gemini", "window": "5h", "left": 100, "resets": None},
        ])

    def test_failed_command(self):
        with self.assertRaises(RuntimeError):
            agy.parse({"status": "ERROR"})


class Codex(unittest.TestCase):
    def test_rows(self):
        result = {"rateLimits": {
            "primary": {"usedPercent": 3, "windowDurationMins": 300, "resetsAt": 1797783130},
            "secondary": {"usedPercent": 100, "windowDurationMins": 10080, "resetsAt": None},
        }}
        self.assertEqual(codex.parse(result), [
            {"tool": "codex", "group": "", "window": "5h", "left": 97, "resets": 1797783130000},
            {"tool": "codex", "group": "", "window": "week", "left": 0, "resets": None},
        ])

    def test_no_windows(self):
        with self.assertRaises(RuntimeError):
            codex.parse({"rateLimits": {"primary": None, "secondary": None}})


if __name__ == "__main__":
    unittest.main()
