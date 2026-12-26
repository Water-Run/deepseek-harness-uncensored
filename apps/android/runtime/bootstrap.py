"""Assemble the ABI-specific Termux prefix from pinned, digest-checked Debian packages."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from posixpath import dirname, relpath
import tarfile

from sources import ABIS, ANDROID, GENERATED, PACKAGE, PREFIX, fetch
from archive import Archive

UPSTREAM = "/data/data/com.termux/files/usr"
TOOLS = """node npm pnpm bash python3 pip git ssh rg fd jq sqlite3 proot proot-distro
    curl wget find sed grep gawk file tree less nano tmux vim htop zip unzip tar gzip xz""".split()


def relocate(data):
    """Keep ELF offsets, shebangs and generated script lengths unchanged."""
    updated = data.replace(b"/data/data/com.termux/", f"/data/data/{PACKAGE}/".encode())
    updated = updated.replace(b"/data/user/0/com.termux/", f"/data/user/0/{PACKAGE}/".encode())
    if len(updated) != len(data):
        raise ValueError("Termux prefix length changed")
    return updated


def download(row):
    sha256, name = row.split()
    return fetch("https://packages.termux.dev/apt/termux-main/" + name,
                 "deb/" + Path(name).name.replace(":", "_"), sha256)


def deb_members(path):
    source = path.read_bytes()
    if not source.startswith(b"!<arch>\n"):
        raise ValueError(f"Invalid .deb archive {path.name}")
    start = 8
    while start < len(source):
        header = source[start:start + 60]
        length = int(header[48:58])
        start += 60
        if header.startswith(b"data.tar.xz"):
            with tarfile.open(fileobj=BytesIO(source[start:start + length]), mode="r:xz") as tar:
                for member in tar:
                    if member.isdir():
                        continue
                    name = member.name.removeprefix("." + UPSTREAM + "/")
                    if name == member.name:
                        raise ValueError(f"Non-prefix package path {member.name}")
                    if member.issym():
                        target = member.linkname
                        if target.startswith(UPSTREAM + "/"):
                            target = relpath(target[len(UPSTREAM) + 1:], dirname(name))
                        yield name, "l", target
                    elif member.isfile():
                        yield name, "x" if member.mode & 0o111 else "f", tar.extractfile(member).read()
                    else:
                        raise ValueError(f"Special file in package: {name}")
            return
        start += length + length % 2
    raise ValueError(f"Missing data.tar.xz in {path.name}")


def build(abi):
    arch = ABIS[abi][0]
    lock = (ANDROID / "runtime/termux.lock").read_text().splitlines()
    rows = [row for row in lock if row.endswith((f"_{arch}.deb", "_all.deb"))]
    headers = GENERATED / abi / "headers"
    with Archive(abi, "usr") as archive, ThreadPoolExecutor(6) as pool:
        for package in pool.map(download, rows):
            for name, kind, data in deb_members(package):
                if name == "libexec/proot/loader32" or name.startswith("libexec/installed-tests/"):
                    continue
                # Public Termux mirrors target a different app ID. Do not offer incompatible upgrades.
                if name.startswith("etc/apt/sources.list"):
                    continue
                if kind == "l":
                    archive.link(name, data)
                    continue
                data = relocate(data)
                if name.startswith(("include/", "lib/glib-2.0/include/")) or (
                        name.startswith("lib/lib") and ".so." in name):
                    target = headers / name
                    if not target.resolve().is_relative_to(headers.resolve()):
                        raise ValueError(name)
                    target.parent.mkdir(exist_ok=True, parents=True)
                    target.write_bytes(data)
                archive.write(kind, name, data)
        # Debian post-install scripts normally register these commands via update-alternatives.
        for name, target in {"vim": "../libexec/vim/vim", "vi": "vim", "editor": "vim",
                             "vimtutor": "../libexec/vim/vimtutor", "sh": "dash", "awk": "gawk"}.items():
            if "bin/" + name not in archive.entries and "bin/" + name not in archive.links:
                archive.link("bin/" + name, target)
        missing = {f"bin/{tool}" for tool in TOOLS} - archive.entries - archive.links.keys()
        if missing:
            raise ValueError(f"Incomplete Termux prefix: {sorted(missing)}")
        archive.write("f", "share/dshu/packages.txt", ("\n".join(rows) + "\n").encode())
        archive.write("f", "share/dshu/prefix", (PREFIX + "\n").encode())
    return headers
