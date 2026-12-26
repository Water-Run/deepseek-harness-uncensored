"""Own one Fedora Web process until the Android service closes its control pipe."""

import os
from pathlib import Path
import select
import signal
import subprocess
import sys


def supervise(command):
    # Never forward the Android control pipe to a guest command.
    child = subprocess.Popen(command, stdin=subprocess.DEVNULL)
    try:
        while child.poll() is None:
            readable, _, _ = select.select([0], [], [], 0.25)
            if readable and not os.read(0, 1):
                break
    finally:
        if child.poll() is None:
            manager = Path(os.environ["PREFIX"], "bin/proot-distro")
            try:
                subprocess.run([manager, "kill", str(child.pid)], stdin=subprocess.DEVNULL,
                               timeout=10, check=False)
                child.wait(timeout=2)
            except subprocess.TimeoutExpired:
                # PRoot handles QUIT by ending the processes traced in this session.
                child.send_signal(signal.SIGQUIT)
                child.wait(timeout=5)
    return child.returncode


if __name__ == "__main__":
    sys.exit(supervise(sys.argv[1:]))
