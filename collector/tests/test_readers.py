import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import agy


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


if __name__ == "__main__":
    unittest.main()
