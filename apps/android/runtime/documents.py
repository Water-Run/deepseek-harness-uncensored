"""Offline archive operations for the Android files panel. All paths are relative to its directory."""

from contextlib import closing
import gzip
import lzma
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import sys
import tarfile
import zipfile

LIMIT = 2 * 1024**3
MAX_ITEMS = 20000
CHUNK = 128 * 1024


def child(value):
    if not value or value in {".", ".."} or "/" in value or "\\" in value or "\0" in value:
        raise ValueError("Invalid file name")
    return Path(value)


def member(name):
    path = PurePosixPath(name)
    if path.is_absolute() or ".." in path.parts or "\\" in name or "\0" in name:
        raise ValueError("Invalid archive path")
    return Path(*path.parts)


def hard_link(path):
    """Return the contents PRoot keeps for a hard-linked file, or None for any other path."""
    if not path.is_symlink():
        return None
    record = Path(os.readlink(path))
    if not record.is_absolute() or not re.fullmatch(r"\.l2s\..+[0-9]{4}", record.name, re.DOTALL) or not record.is_symlink():
        return None
    data = Path(os.readlink(record))
    if data.parent != record.parent or not re.fullmatch(re.escape(record.name) + r"\.[0-9]{4,9}", data.name):
        return None
    return data if data.is_file() and not data.is_symlink() else None


def entries(source):
    """Yield each name, its file type and permissions, the target of a symbolic link, and a reader."""
    if zipfile.is_zipfile(source):
        with zipfile.ZipFile(source) as z:
            for item in z.infolist():
                mode = item.external_attr >> 16
                kind = stat.S_IFMT(mode) or (stat.S_IFDIR if item.is_dir() else stat.S_IFREG)
                if kind not in {stat.S_IFREG, stat.S_IFDIR, stat.S_IFLNK} or item.flag_bits & 1:
                    raise ValueError("Unsupported entry")
                target = os.fsdecode(z.read(item)) if kind == stat.S_IFLNK and item.file_size < 4096 else None
                yield member(item.filename), kind, mode & 0o777, target, lambda: z.open(item)
    elif tarfile.is_tarfile(source):
        with tarfile.open(source, "r:*") as tar:
            for item in tar:
                if not (item.isfile() or item.isdir() or item.issym()):
                    raise ValueError("Hard links and special files are not extracted")
                kind = stat.S_IFDIR if item.isdir() else stat.S_IFLNK if item.issym() else stat.S_IFREG
                yield (member(item.name), kind, item.mode & 0o777, item.linkname if item.issym() else None,
                       lambda: tar.extractfile(item))
    elif source.suffix.lower() in {".gz", ".xz"}:
        opener = gzip.open if source.suffix.lower() == ".gz" else lzma.open
        yield child(source.stem), stat.S_IFREG, 0, None, lambda: opener(source, "rb")
    else:
        raise ValueError("Unsupported format")


def install_links(destination, links):
    """Create links after every file, then follow each one: a chain of links may leave the destination."""
    for output, target in links:
        if not target or target.startswith("/") or "\0" in target or os.path.lexists(output):
            raise ValueError("Unsafe link in archive")
        output.parent.mkdir(parents=True, exist_ok=True)
        os.symlink(target, output)
    root = os.path.realpath(destination)
    for output, _ in links:
        if os.path.commonpath([root, os.path.realpath(output)]) != root:
            raise ValueError("Unsafe link in archive")


def read(source, destination=None):
    remaining = min(LIMIT, shutil.disk_usage(".").free - 64 * 1024**2)
    links = []
    with closing(entries(source)) as stream:
        for index, (name, kind, mode, link, open_entry) in enumerate(stream):
            if index >= MAX_ITEMS:
                raise ValueError("Too many files")
            if destination is None:
                if index >= 500:
                    print("…")
                    break
                print(str(name)[:512])
                continue
            output = destination / name
            if kind == stat.S_IFDIR:
                output.mkdir(parents=True, exist_ok=True)
                continue
            if kind == stat.S_IFLNK:
                links.append((output, link))
                continue
            output.parent.mkdir(parents=True, exist_ok=True)
            with open_entry() as input_file, output.open("xb") as target:
                while block := input_file.read(CHUNK):
                    remaining -= len(block)
                    if remaining < 0:
                        raise ValueError("Archive exceeds available storage or size limit")
                    target.write(block)
            if mode:
                output.chmod(mode | 0o600)
    if destination is not None:
        install_links(destination, links)


def selection(files):
    """List files and links, following neither symbolic links nor PRoot's private link records."""
    for file in files:
        yield file
        if file.is_dir() and not file.is_symlink():
            yield from (item for item in file.rglob("*") if not item.name.startswith(".l2s."))


def compress(target, files):
    items = []
    for item in selection(files):
        if len(items) >= MAX_ITEMS:
            raise ValueError("Too many files")
        data = hard_link(item) or item
        if not (data.is_symlink() or data.is_file() or data.is_dir()):
            raise ValueError("Select files, links or directories")
        items.append((item, data))
    if target.suffix.lower() == ".zip":
        with zipfile.ZipFile(target, "x", compression=zipfile.ZIP_DEFLATED, strict_timestamps=False) as z:
            for item, data in items:
                if data.is_symlink():
                    entry = zipfile.ZipInfo(item.as_posix())
                    entry.create_system = 3
                    entry.external_attr = (stat.S_IFLNK | 0o777) << 16
                    z.writestr(entry, os.fsencode(os.readlink(data)))
                else:
                    z.write(data, item)
    else:
        mode = next((mode for suffix, mode in ((".tar.gz", "x:gz"), (".tar.xz", "x:xz"), (".tar", "x:"))
                     if target.name.lower().endswith(suffix)), None)
        if mode is None:
            raise ValueError("Unsupported format")
        with tarfile.open(target, mode) as tar:
            for item, data in items:
                tar.add(data, item, recursive=False)


def main(action, name, *args):
    target = child(name)
    if action == "list":
        read(target)
    elif action == "pack":
        compress(target, [child(item) for item in args])
    elif action == "unpack":
        destination = child(args[0])
        destination.mkdir()
        read(target, destination)
    else:
        raise ValueError("Unknown operation")


if __name__ == "__main__":
    main(*sys.argv[1:])
