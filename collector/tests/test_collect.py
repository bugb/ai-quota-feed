import os
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import collect


def fail(error):
    def read():
        raise error
    return read


class Build(unittest.TestCase):
    def test_failed_tool_keeps_last_good_rows(self):
        state = {"codex": [{"tool": "codex", "left": 5}]}
        readers = {"agy": lambda: [{"tool": "agy"}], "codex": fail(RuntimeError("no quota rows"))}
        self.assertEqual(collect.build(readers, state, 7), {
            "updated": 7,
            "meters": [{"tool": "agy"}, {"tool": "codex", "left": 5}],
            "errors": {"codex": "no quota rows"},
        })

    def test_reason_holds_no_detail(self):
        self.assertEqual(collect.reason(ValueError("secret")), "unexpected answer")
        self.assertEqual(collect.reason(TimeoutError("x")), "timed out")


class Put(unittest.TestCase):
    def test_failed_put_exits_1_and_prints_no_address(self):
        env = {"READ_URL": "https://bad host/secret-path", "WRITE_TOKEN": "secret-token",
               "STATE_DIRECTORY": "/tmp/quota-test-state-unused"}
        with mock.patch.dict(os.environ, env), \
                mock.patch.object(collect, "READERS", {}), \
                mock.patch.object(collect.Path, "write_text"), \
                mock.patch.object(collect.Path, "replace"), \
                mock.patch.object(collect.Path, "mkdir"), \
                mock.patch("sys.stderr") as err:
            self.assertEqual(collect.main(), 1)
        self.assertNotIn("secret", str(err.mock_calls))


if __name__ == "__main__":
    unittest.main()
