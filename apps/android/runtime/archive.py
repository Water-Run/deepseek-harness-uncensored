"""Deterministic Android payloads. Files precede links so extraction never writes through a link."""

from pathlib import PurePosixPath
import posixpath
import zipfile

from native import check_elf
from sources import GENERATED, digest


class Archive:
    def __init__(self, abi, name):
        self.abi = abi
        self.guest = name == "host"
        self.assets = GENERATED / abi / "assets"
        self.assets.mkdir(parents=True, exist_ok=True)
        self.path = self.assets / (name + ".zip")
        self.pending = self.path.with_suffix(".pending")
        self.zip = zipfile.ZipFile(self.pending, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=4)
        self.entries = set()
        self.links = {}
        self.size = 0

    def __enter__(self):
        return self

    def __exit__(self, failure, *_):
        try:
            if not failure:
                for path, link in sorted(self.links.items()):
                    self.write("l", path, link.encode())
        finally:
            self.zip.close()
        if not failure:
            self.pending.replace(self.path)
            checksum = digest(self.path)
            self.path.with_suffix(".sha256").write_text(f"{checksum} {self.size}\n", encoding="ascii", newline="\n")
            print(self.path, len(self.entries), self.size, checksum)

    def write(self, kind, path, data):
        parts = path.split("/")
        if not path or any(part in {"", ".", ".."} for part in parts) or "\\" in path or "\0" in path:
            raise ValueError(f"Invalid archive path {path!r}")
        if path in self.entries:
            raise ValueError(f"Duplicate archive path {path}")
        self.entries.add(path)
        check_elf(self.abi, path, data, guest=self.guest)
        entry = zipfile.ZipInfo(f"{kind}/{path}")
        self.zip.writestr(entry, data, compress_type=zipfile.ZIP_DEFLATED, compresslevel=4)
        self.size += len(data)

    def link(self, path, target):
        resolved = posixpath.normpath(str(PurePosixPath(path).parent / target))
        if resolved.startswith(("/", "../")) or resolved == ".." or path in self.links:
            raise ValueError(f"Invalid link {path} -> {target}")
        self.links[path] = target
