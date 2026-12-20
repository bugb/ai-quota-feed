import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import claude


def payload(used, resets):
    return {"rate_limits": {"five_hour": {"used_percentage": used, "resets_at": resets}}}


class Claude(unittest.TestCase):
    def test_old_values_do_not_replace_new_values(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "claude.json"
            claude.save(payload(40, 1000), path)
            claude.save(payload(10, 1000), path)  # an idle session
            claude.save(payload(90, 500), path)  # an old window
            claude.save({}, path)
            self.assertEqual(claude.parse(claude._load(path), 0), [
                {"tool": "claude", "group": "", "window": "5h", "left": 60, "resets": 1000000},
            ])
            claude.save(payload(2, 2000), path)
            self.assertEqual(claude.parse(claude._load(path), 0)[0]["left"], 98)

    def test_closed_window_gives_no_row(self):
        with self.assertRaises(RuntimeError):
            claude.parse({"five_hour": {"used_percentage": 1, "resets_at": 10}}, 11)


if __name__ == "__main__":
    unittest.main()
