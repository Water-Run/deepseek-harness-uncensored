"""Run the installed Android suite on an isolated emulator and verify the runner's result."""

import argparse
import re
import subprocess
import sys


def verify_result(output: str) -> int:
    """Require one completed run and one successful result for every announced test."""
    lines = output.splitlines()
    codes = [line.removeprefix("INSTRUMENTATION_STATUS_CODE: ") for line in lines
             if line.startswith("INSTRUMENTATION_STATUS_CODE:")]
    counts = {line.removeprefix("INSTRUMENTATION_STATUS: numtests=") for line in lines
              if line.startswith("INSTRUMENTATION_STATUS: numtests=")}
    results = [line for line in lines if line.startswith("INSTRUMENTATION_CODE:")]
    summary = re.findall(r"^OK \(([1-9][0-9]*) tests?\)$", output.replace("\r", ""), re.MULTILINE)
    if results != ["INSTRUMENTATION_CODE: -1"] or len(summary) != 1:
        raise ValueError("AndroidJUnitRunner did not report one successful, nonempty run")
    count = int(summary[0])
    if counts != {summary[0]} or len(codes) != 2 * count or codes != ["1", "0"] * count:
        raise ValueError("AndroidJUnitRunner reported missing, skipped or unsuccessful tests")
    return count


def main() -> int:
    """Print the raw device log and fail on transport errors or unsuccessful instrumentation."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--serial", required=True, help="Dedicated emulator serial from adb devices")
    serial = parser.parse_args().serial
    adb = ["adb", "-s", serial, "shell"]
    if subprocess.check_output([*adb, "getprop", "ro.kernel.qemu"], text=True).strip() != "1":
        parser.error("Use a dedicated emulator. The tests replace and restore application data.")
    # Layout tests check where animations end. An emulator that was never configured reports null.
    scale = ["settings", "get", "global", "animator_duration_scale"]
    before = subprocess.check_output([*adb, *scale], text=True).strip()
    subprocess.run([*adb, "settings", "put", "global", "animator_duration_scale", "0"], check=True)
    try:
        result = subprocess.run([*adb, "am", "instrument", "-w", "-r",
                                 "com.dshuai.test/androidx.test.runner.AndroidJUnitRunner"],
                                stdout=subprocess.PIPE, encoding="utf-8", errors="replace")
    finally:
        subprocess.run([*adb, "settings", "put", "global", "animator_duration_scale",
                        "1" if before == "null" else before], check=True)
    print(result.stdout, end="")
    if result.returncode:
        return result.returncode
    try:
        verify_result(result.stdout)
    except ValueError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
