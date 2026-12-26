"""Copy an offline home between installations without mixing it with a Fedora image."""

import ctypes
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import sys
import tarfile
import uuid

BACKUP = re.compile(r"\.home-backup-[0-9a-f]{32}")
RESERVE = 96 * 1024 * 1024
ARCHIVE = "DSHU-home-v1.tar.gz"


def check_home(directory):
    for item in (directory, directory / "work"):
        if item.is_symlink() or not item.is_dir():
            raise ValueError("Incomplete home")
    state = directory / ".dsh-uncensored"
    if state.is_symlink() or (state.exists() and not state.is_dir()):
        raise ValueError("Invalid application data")


def save(directory, archive):
    check_home(directory)

    def persistent(info):
        if info.isdir() or info.isfile() or info.islnk() or info.issym():
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            return info
        return None

    with tarfile.open(archive, "x:gz", compresslevel=2) as tar:
        tar.add(directory, arcname="home", filter=persistent)


def unpack(archive, directory, available):
    """Require parent directories before children. Install symbolic links after all file writes."""
    files = set()
    links = []
    modes = []
    seen = set()
    with tarfile.open(archive, "r|gz") as tar:
        for entry in tar:
            name = PurePosixPath(entry.name)
            if (not name.parts or name.parts[0] != "home" or ".." in name.parts or
                    (os.name == "nt" and "\\" in entry.name) or "\0" in entry.name or name in seen or entry.size < 0):
                raise ValueError("Invalid home entry")
            seen.add(name)
            path = directory.joinpath(*name.parts[1:])
            if name.parts == ("home",):
                if not entry.isdir():
                    raise ValueError("Invalid home directory")
                continue
            if name.parent not in seen or not path.parent.is_dir():
                raise ValueError("Invalid parent")
            available -= 4096 + entry.size
            if available < RESERVE:
                raise OSError("Insufficient space to restore personal files")
            if entry.isdir():
                path.mkdir(mode=0o700)
                modes.append((path, entry.mode | 0o700, entry.mtime))
            elif entry.issym():
                if name.parts in (("home", "work"), ("home", ".dsh-uncensored")):
                    raise ValueError("Invalid home link")
                links.append((path, entry.linkname))
            elif entry.isfile() or entry.islnk():
                if entry.islnk():
                    link = PurePosixPath(entry.linkname)
                    if link not in files:
                        raise ValueError("Invalid file link")
                    source = directory.joinpath(*link.parts[1:])
                    available -= source.stat().st_size
                    if available < RESERVE:
                        raise OSError("Insufficient space to restore personal files")
                    data = source.open("rb")
                else:
                    data = tar.extractfile(entry)
                with data, path.open("xb") as output:
                    shutil.copyfileobj(data, output, length=256 * 1024)
                files.add(name)
                modes.append((path, entry.mode, entry.mtime))
            else:
                raise ValueError("Unexpected home entry")
    for path, target in links:
        os.symlink(target, path)
    for path, mode, modified in reversed(modes):
        os.chmod(path, mode & 0o777)
        os.utime(path, (modified, modified))
    check_home(directory)


def exchange(directory, other):
    """Exchange two complete home directories in one filesystem call. Unsupported filesystems fail closed."""
    if directory.name != "home" or directory.parent != other.parent or not BACKUP.fullmatch(other.name):
        raise ValueError("Unexpected home backup")
    check_home(directory)
    check_home(other)
    libc = ctypes.CDLL(None, use_errno=True)
    fd = os.open(directory.parent, os.O_DIRECTORY | os.O_RDONLY)
    try:
        args = (fd, os.fsencode(directory.name), fd, os.fsencode(other.name), 2)  # RENAME_EXCHANGE
        if hasattr(libc, "renameat2"):
            result = libc.renameat2(*args)
        else:
            # Bionic did not export renameat2 until API 30. Both supported Linux ABIs have the syscall.
            number = {"aarch64": 276, "x86_64": 316}[os.uname().machine]
            result = libc.syscall(number, *args)
        if result != 0:
            code = ctypes.get_errno()
            raise OSError(code, os.strerror(code))
        os.fsync(fd)
    finally:
        os.close(fd)


def restore(directory, archive):
    root = directory.parent
    check_home(directory)
    nonce = uuid.uuid4().hex
    partial = root / (".home-incoming-" + nonce)
    backup = root / (".home-backup-" + nonce)
    partial.mkdir(mode=0o700)
    try:
        unpack(archive, partial, shutil.disk_usage(root).free)
        partial.rename(backup)
    finally:
        if partial.exists():
            shutil.rmtree(partial)
    # Neither tree is disposable once activation starts, including after a failed directory sync.
    exchange(directory, backup)


def main(root, scratch, action, requested=None):
    directory = root / "home"
    archive = scratch / ARCHIVE
    if action == "home-export":
        save(directory, archive)
    elif action == "home-import":
        restore(directory, archive)
    elif action == "home-recover" and requested and BACKUP.fullmatch(requested):
        exchange(directory, root / requested)
    else:
        raise ValueError("Unexpected personal data operation")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), *sys.argv[3:])
