"""Copy an offline home between installations without mixing it with a Fedora image."""

from contextlib import contextmanager
import ctypes
import gzip
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tarfile
import uuid

BACKUP = re.compile(r"\.home-backup-[0-9a-f]{32}")
RESERVE = 96 * 1024 * 1024
ARCHIVE = "DSHU-home-v1.tar.gz"


# PRoot represents a hard link as file -> .l2s.<name>0001 -> .l2s.<name>0001.0002.
# Older launches placed the last two entries in the active Fedora generation.
STORE = re.compile(r"system-[0-9a-f]{32}")
INTERMEDIATE = re.compile(r"\.(?:proot\.)?l2s\..+[0-9]{4,}", re.DOTALL)


class MissingContent(ValueError):
    """An emulated link cannot be read independently of an unavailable or unsafe generation."""


class DamagedFiles(MissingContent):
    """Files whose contents are gone. The app shows their number and the first name."""

    def __init__(self, names):
        super().__init__(f"{len(names)} " + str(names[0]).replace("\n", "?"))


def homes(root):
    yield root / "home"
    for folder in root.iterdir():
        if BACKUP.fullmatch(folder.name) and not folder.is_symlink() and folder.is_dir():
            yield folder


def symlinks(folder):
    pending = [folder]
    while pending:
        with os.scandir(pending.pop()) as entries:
            for item in entries:
                if item.is_symlink():
                    yield Path(item.path), Path(os.readlink(item.path))
                elif item.is_dir(follow_symlinks=False):
                    pending.append(item.path)


def simulated(path):
    return path.is_absolute() and INTERMEDIATE.fullmatch(path.name) is not None


def legacy_target(root, target):
    """Whether a link still depends on a Fedora system. Saved homes also name their own store by its live path."""
    if not simulated(target) or target.parent.name != ".l2s" or target.parent.parent == root / "home":
        return False
    try:
        parts = target.relative_to(root / "systems").parts
    except ValueError:
        raise MissingContent("Foreign system link") from None
    if len(parts) != 6 or not STORE.fullmatch(parts[0]) or parts[1:5] != (
            "containers", "dshu-fedora-45", "rootfs", ".l2s"):
        raise MissingContent("Unexpected system link")
    return True


def backing(root, target):
    """Resolve exactly two PRoot entries. Never open an arbitrary symlink supplied by a project."""
    if not simulated(target) or ".." in target.parts or not target.is_relative_to(root):
        raise MissingContent("Unexpected link path")
    parent = root
    for part in target.parent.relative_to(root).parts:
        parent /= part
        if parent.is_symlink() or not parent.is_dir():
            raise MissingContent("Missing backing directory")
    if not target.is_symlink():
        raise MissingContent("Missing link record")
    data = Path(os.readlink(target))
    if not counted_file(target, data):
        raise MissingContent("Invalid backing file name")
    if data.is_symlink() or not data.is_file():
        raise MissingContent("Missing link content")
    return data


def counted_file(record, data):
    return (data.parent == record.parent and
            re.fullmatch(re.escape(record.name) + r"\.[0-9]{4,}", data.name) is not None)


def open_data(path):
    fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_NONBLOCK", 0))
    if not stat.S_ISREG(os.fstat(fd).st_mode):
        os.close(fd)
        raise MissingContent("Not a regular backing file")
    return os.fdopen(fd, "rb")


def materialize(entry, target, source):
    """Replace one old link only after its full contents and metadata have reached stable storage."""
    temporary = entry.with_name(".dshu-unlink-" + uuid.uuid4().hex)
    with open_data(source) as data:
        original = os.fstat(data.fileno())
        output = temporary.open("xb")
        try:
            with output:
                if original.st_size + RESERVE > shutil.disk_usage(temporary.parent).free:
                    raise OSError("Insufficient space for project files")
                shutil.copyfileobj(data, output, length=256 * 1024)
                if output.tell() != original.st_size or Path(os.readlink(entry)) != target:
                    raise MissingContent("Source changed during migration")
                output.flush()
                os.chmod(temporary, original.st_mode & 0o777)
                os.utime(temporary, ns=(original.st_atime_ns, original.st_mtime_ns))
                os.fsync(output.fileno())
            os.replace(temporary, entry)
        finally:
            temporary.unlink(missing_ok=True)
    if os.name == "posix":
        fd = os.open(entry.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)


def migrate(folder):
    check_home(folder)
    for entry, target in symlinks(folder):
        if legacy_target(folder.parent, target):
            source = backing(folder.parent / "systems", target)
            materialize(entry, target, source)


def check_unused(root, generation):
    if not STORE.fullmatch(generation):
        raise ValueError("Invalid generation")
    system = root / "systems" / generation
    for folder in homes(root):
        for entry, target in symlinks(folder):
            if Path(os.path.normpath(entry.parent / target)).is_relative_to(system):
                raise MissingContent("System still holds personal files")


def portable_files(directory):
    """Archive actual bytes under the public names, never PRoot's private link records."""
    sources = {}
    skipped = set()
    damaged = []
    for entry, target in symlinks(directory):
        if not simulated(target):
            continue
        if INTERMEDIATE.fullmatch(entry.name) and counted_file(entry, target):
            skipped.update((entry, target))
            continue
        try:
            if legacy_target(directory.parent, target):
                content = backing(directory.parent / "systems", target)
            else:
                content = backing(directory, target)
                skipped.update((target, content))
        except MissingContent:
            damaged.append(entry.relative_to(directory))
            continue
        sources[entry] = content
    if damaged:
        raise DamagedFiles(sorted(damaged))
    return sources, skipped


def check_home(directory):
    for item in (directory, directory / "work"):
        if item.is_symlink() or not item.is_dir():
            raise ValueError("Incomplete home")
    state = directory / ".dsh-uncensored"
    if state.is_symlink() or (state.exists() and not state.is_dir()):
        raise ValueError("Invalid application data")


def save(directory, archive):
    check_home(directory)
    sources, hidden = portable_files(directory)
    aliases = {}

    def persistent(info):
        path = directory.joinpath(*PurePosixPath(info.name).parts[1:])
        if path in hidden:
            return None
        if path in sources:
            source = sources[path]
            item = tarfile.TarInfo(info.name)
            with open_data(source) as data:
                metadata = os.fstat(data.fileno())
                item.mode = metadata.st_mode & 0o777
                item.mtime = metadata.st_mtime
                if source in aliases:
                    item.type = tarfile.LNKTYPE
                    item.linkname = aliases[source]
                    tar.addfile(item)
                else:
                    item.size = metadata.st_size
                    tar.addfile(item, data)
                    aliases[source] = info.name
            return None
        if info.isdir() or info.isfile() or info.islnk() or info.issym():
            info.uid = info.gid = 0
            info.uname = info.gname = ""
            return info
        return None

    with tarfile.open(archive, "x:gz", compresslevel=2) as tar:
        tar.add(directory, arcname="home", filter=persistent)


class HomeStream:
    """Read the gzip footer and check both tar end blocks even when tarfile stops at the first one."""

    def __init__(self, source):
        self.source = source
        self.size = 0
        self.last_content = 0

    def read(self, size):
        chunk = self.source.read(size)
        used = len(chunk.rstrip(b"\0"))
        if used:
            self.last_content = self.size + used
        self.size += len(chunk)
        return chunk

    def finish(self, end):
        # The v1 writer pads two empty blocks to the next tar record. Do not inflate an unlimited tail.
        padding = 2 * tarfile.BLOCKSIZE
        expected = end + padding + (-(end + padding) % tarfile.RECORDSIZE)
        if self.size <= expected:
            self.read(expected - self.size + 1)
        if self.last_content > end or self.size != expected:
            raise ValueError("Incomplete or unexpected backup trailer")


@contextmanager
def home_contents(archive):
    with gzip.open(archive, "rb") as data:
        stream = HomeStream(data)
        with tarfile.open(fileobj=stream, mode="r|") as tar:
            yield tar
            stream.finish(tar.offset)


def unpack(archive, directory, available):
    """Require parent directories before children. Install symbolic links after all file writes."""
    files = set()
    links = []
    modes = []
    seen = set()
    with home_contents(archive) as tar:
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
                if simulated(Path(entry.linkname)):
                    raise MissingContent("Personal backup contains a non-portable link")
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
    if action == "home-migrate":
        for folder in homes(root):
            try:
                migrate(folder)
            except (OSError, ValueError):
                if folder == directory:
                    raise
                # An incomplete saved home must not block recovery from a working one.
                # Restoring it repeats migration, and system removal checks all homes.
    elif action == "home-check" and requested:
        check_unused(root, requested)
    elif action == "home-export":
        save(directory, archive)
    elif action == "home-import":
        restore(directory, archive)
    elif action == "home-recover" and requested and BACKUP.fullmatch(requested):
        migrate(root / requested)
        exchange(directory, root / requested)
    else:
        raise ValueError("Unexpected personal data operation")


if __name__ == "__main__":
    main(Path(sys.argv[1]), Path(sys.argv[2]), *sys.argv[3:])
