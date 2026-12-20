import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import claude

NOW = datetime(2026, 12, 20, 13, 0, tzinfo=timezone.utc)


def ms(*parts):
    return int(datetime(*parts, tzinfo=timezone.utc).timestamp() * 1000)


class Claude(unittest.TestCase):
    def test_rows(self):
        text = (
            "You are currently using your subscription\n\n"
            "Current session: 12.5% used · resets 3:30am (UTC)\n"
            "Current week (all models): 4% used · day 7 of 7 · resets Dec 20, 9pm (UTC)\n"
            "Current week (Fable): 6% used · resets Jan 2, 12am (UTC)\n"
            "Current week (Other): 0% used\n"
            "  86%  Start fresh when you switch tasks\n"
        )
        rows = claude.parse({"num_turns": 0, "result": text}, NOW)
        self.assertEqual([(r["group"], r["window"], r["left"], r["resets"]) for r in rows], [
            ("", "5h", 88, ms(2026, 12, 21, 3, 30)),
            ("", "week", 96, ms(2026, 12, 20, 21)),
            ("Fable", "week", 94, ms(2027, 1, 2, 0)),
            ("Other", "week", 100, None),
        ])

    def test_a_model_answer_is_not_accepted(self):
        with self.assertRaises(RuntimeError):
            claude.parse({"num_turns": 1, "result": "Current session: 1% used"}, NOW)


if __name__ == "__main__":
    unittest.main()
