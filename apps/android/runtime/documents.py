"""Offline archive operations for the Android files panel. All paths are relative to its directory."""

from contextlib import closing
import gzip
import lzma
from pathlib import Path, PurePosixPath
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


def entries(source):
    if zipfile.is_zipfile(source):
        with zipfile.ZipFile(source) as z:
            for item in z.infolist():
                mode = stat.S_IFMT(item.external_attr >> 16)
                if mode not in {0, stat.S_IFREG, stat.S_IFDIR} or item.flag_bits & 1:
                    raise ValueError("Unsupported entry")
                yield member(item.filename), item.is_dir(), lambda: z.open(item)
    elif tarfile.is_tarfile(source):
        with tarfile.open(source, "r:*") as tar:
            for item in tar:
                if not (item.isfile() or item.isdir()):
                    raise ValueError("Links and special files are not extracted")
                yield member(item.name), item.isdir(), lambda: tar.extractfile(item)
    elif source.suffix.lower() in {".gz", ".xz"}:
        opener = gzip.open if source.suffix.lower() == ".gz" else lzma.open
        yield child(source.stem), False, lambda: opener(source, "rb")
    else:
        raise ValueError("Unsupported format")


def read(source, destination=None):
    remaining = min(LIMIT, shutil.disk_usage(".").free - 64 * 1024**2)
    with closing(entries(source)) as stream:
        for index, (name, directory, open_entry) in enumerate(stream):
            if index >= MAX_ITEMS:
                raise ValueError("Too many files")
            if destination is None:
                if index >= 500:
                    print("…")
                    break
                print(str(name)[:512])
                continue
            output = destination / name
            if directory:
                output.mkdir(parents=True, exist_ok=True)
                continue
            output.parent.mkdir(parents=True, exist_ok=True)
            with open_entry() as input_file, output.open("xb") as target:
                while block := input_file.read(CHUNK):
                    remaining -= len(block)
                    if remaining < 0:
                        raise ValueError("Archive exceeds available storage or size limit")
                    target.write(block)


def compress(target, files):
    items = []
    for file in files:
        items.append(file)
        if file.is_dir() and not file.is_symlink():
            for item in file.rglob("*"):
                if len(items) >= MAX_ITEMS:
                    raise ValueError("Too many files")
                items.append(item)
    if any(item.is_symlink() or not (item.is_file() or item.is_dir()) for item in items):
        raise ValueError("Select regular files or directories")
    if target.suffix.lower() == ".zip":
        with zipfile.ZipFile(target, "x", compression=zipfile.ZIP_DEFLATED, strict_timestamps=False) as z:
            for item in items:
                z.write(item)
    else:
        mode = next((mode for suffix, mode in ((".tar.gz", "x:gz"), (".tar.xz", "x:xz"), (".tar", "x:"))
                     if target.name.lower().endswith(suffix)), None)
        if mode is None:
            raise ValueError("Unsupported format")
        with tarfile.open(target, mode) as tar:
            for item in items:
                tar.add(item, recursive=False)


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
