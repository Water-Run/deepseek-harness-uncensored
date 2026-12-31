"""Assemble the ABI-specific Termux prefix from pinned, digest-checked Debian packages."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from posixpath import dirname, relpath
import tarfile

import proot
from sources import ABIS, ANDROID, PACKAGE, PREFIX, fetch
from archive import Archive

UPSTREAM = "/data/data/com.termux/files/usr"
TOOLS = "bash dash python3 proot proot-distro".split()
# Lines added to PRoot Distro, by file and by the one line each addition follows.
ADDITIONS = {
    # The shared home has its own hard-link store, next to the one of the Fedora system.
    "/proot_distro/operations/session_prepare.py": {
        b'            child_env["PROOT_L2S_DIR"] = l2s_dir\n':
            b'            if os.environ.get("DSHU_HOME_LINKS"):\n'
            b'                child_env["PROOT_L2S_DIR"] = os.environ["DSHU_HOME_LINKS"] + ":" + l2s_dir\n',
    },
    # App updates and system images go through a restore. Without the original times
    # Python recompiles every module it loads and `rpm -V` lists every file.
    "/proot_distro/operations/restore.py": {
        b"            os.fchmod(fd, stat.S_IMODE(member.mode))\n":
            b"            os.utime(fd, (member.mtime, member.mtime))\n",
        b"            os.fchmod(fd, mode)\n":
            b"            os.utime(fd, (member.mtime, member.mtime))\n",
    },
}


def additions(name):
    """The changes for one packaged file, or none."""
    return next((lines for suffix, lines in ADDITIONS.items() if name.endswith(suffix)), {})


def adapt(name, data):
    """Apply the additions and reject a PRoot Distro release whose code no longer matches."""
    for line, addition in additions(name).items():
        if data.count(line) != 1:
            raise ValueError(f"Unexpected PRoot Distro code: {name}")
        data = data.replace(line, line + addition)
    return data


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
    libraries = {}
    with Archive(abi, "usr") as archive, ThreadPoolExecutor(6) as pool:
        for row, package in zip(rows, pool.map(download, rows)):
            linked = row.split("/")[-2] in proot.LIBRARIES
            for name, kind, data in deb_members(package):
                if name.startswith("libexec/installed-tests/"):
                    continue
                # Public Termux mirrors target a different app ID. Do not offer incompatible upgrades.
                if name.startswith("etc/apt/sources.list"):
                    continue
                if kind == "l":
                    archive.link(name, data)
                    continue
                data = adapt(name, relocate(data))
                archive.write(kind, name, data)
                if linked and name.startswith(("include/", "lib/")):
                    libraries[name] = data
        for name, data in proot.build(abi, libraries).items():
            archive.write("f" if name.startswith("share/") else "x", name, relocate(data))
        if "bin/sh" not in archive.entries and "bin/sh" not in archive.links:
            archive.link("bin/sh", "dash")
        missing = {f"bin/{tool}" for tool in TOOLS} - archive.entries - archive.links.keys()
        if missing:
            raise ValueError(f"Incomplete Termux prefix: {sorted(missing)}")
        archive.write("f", "share/dshu/packages.txt", ("\n".join(rows) + "\n").encode())
        archive.write("f", "share/dshu/prefix", (PREFIX + "\n").encode())
