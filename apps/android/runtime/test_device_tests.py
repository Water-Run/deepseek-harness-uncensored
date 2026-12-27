"""A zero adb exit status alone does not establish Android instrumentation success."""

import unittest

from device_tests import verify_result


class DeviceResultTests(unittest.TestCase):
    def test_accepts_completed_single_and_multiple_test_runs(self):
        self.assertEqual(verify_result(run(1)), 1)
        self.assertEqual(verify_result(run(27).replace("\n", "\r\n")), 27)

    def test_rejects_incomplete_skipped_and_failed_runs(self):
        complete = run(2)
        for output in ("", run(0), complete + complete, complete.split("INSTRUMENTATION_CODE:")[0],
                       complete.replace("OK (2 tests)", "FAILURES!!!\nTests run: 2,  Failures: 1"),
                       complete.replace("INSTRUMENTATION_CODE: -1", "INSTRUMENTATION_CODE: 0"),
                       complete.replace("numtests=2", "numtests=3", 1),
                       complete.replace("INSTRUMENTATION_STATUS_CODE: 0", "", 1),
                       complete.replace("STATUS_CODE: 0", "STATUS_CODE: -3", 1),
                       complete.replace("STATUS_CODE: 0", "STATUS_CODE: -2", 1)):
            with self.subTest(output=output), self.assertRaises(ValueError):
                verify_result(output)


def run(count: int) -> str:
    """Build a raw AndroidJUnitRunner transcript with a completion marker."""
    pair = (f"INSTRUMENTATION_STATUS: numtests={count}\nINSTRUMENTATION_STATUS_CODE: 1\n"
            f"INSTRUMENTATION_STATUS: numtests={count}\nINSTRUMENTATION_STATUS_CODE: 0\n")
    label = "test" if count == 1 else "tests"
    return pair * count + f"INSTRUMENTATION_RESULT: stream=\n\nOK ({count} {label})\n\nINSTRUMENTATION_CODE: -1\n"
