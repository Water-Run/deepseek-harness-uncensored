"""Pin the Fedora Project Minimal OCI archive and its offline, signed tool packages."""

from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

from sources import ABIS, GENERATED, digest, fetch

# Fedora-Container-45-1.4-<arch>-CHECKSUM and RPMs signed by Fedora 45
# 4F50 A611 4CD5 C697 6A7F 1179 655A 4B02 F577 861E.
VERSION = "45-1.4"
SUMS = {
    "aarch64": "d0f15f18bd42d94f50a5fcde3bf3acbae70e872453df3c391b28ae6bfbbfef75",
    "x86_64": "6cb5046c15bb3cada2a5ed76f86d8ee273b42bc99dbcd74d88c837788788a95d",
}
ASSET = "fedora.oci.tar.xz"
NIM_VERSION = "2.4.4"
NIM_ASSET = "nim.tar.xz"
NIM_ARCH = {"aarch64": "arm64", "x86_64": "x64"}
NIM_SUMS = {
    "aarch64": "b951de829180147c75f53cc253b0e10129a538d986de26d11096412612df879b",
    "x86_64": "8b6b8f7c633d2dd90051dbf22ab3b7cbac24a59d33dcf9a6426dceac2ac4ecd2",
}


def packages(arch):
    """Resolve only this CPU and architecture-independent RPMs."""
    for row in Path(__file__).with_suffix(".lock").read_text(encoding="utf-8").splitlines():
        checksum, name, source = row.split()
        if not re.fullmatch(r"[a-zA-Z0-9_.+~^-]+", name) or not re.fullmatch(r"[a-zA-Z0-9_.+~^-]+", source):
            raise ValueError("Invalid Fedora package filename")
        if name.endswith((f".{arch}.rpm", ".noarch.rpm")):
            yield name, checksum, source


def download(arch, row):
    name, checksum, source = row
    pkg, version, release = source.rsplit("-", 2)
    cpu = name.split(".")[-2]
    path = f"Packages/{name[0].lower()}/{name}"
    urls = [
        f"https://dl.fedoraproject.org/pub/fedora/linux/releases/45/Everything/{arch}/os/{path}",
        f"https://dl.fedoraproject.org/pub/fedora/linux/updates/45/Everything/{arch}/{path}",
        f"https://kojipkgs.fedoraproject.org/packages/{pkg}/{version}/{release}/data/signed/f577861e/{cpu}/{name}",
    ]
    for index, url in enumerate(urls):
        try:
            return fetch(url, "fedora45/rpm/" + name, checksum)
        except subprocess.CalledProcessError:
            if index == len(urls) - 1:
                raise


def stage(abi: str) -> None:
    """Include exactly one base, pinned Nim toolchain, and a deterministic offline DNF transaction."""
    arch = ABIS[abi][0]
    name = f"Fedora-Container-Base-Generic-Minimal-{VERSION}.{arch}.oci.tar.xz"
    url = f"https://dl.fedoraproject.org/pub/fedora/linux/releases/45/Container/{arch}/images/{name}"
    download_path = fetch(url, f"fedora45/{name}", SUMS[arch])
    dest = GENERATED / abi / "assets"
    shutil.copyfile(download_path, dest / ASSET)
    (dest / "fedora.sha256").write_text(SUMS[arch] + "\n", encoding="ascii", newline="\n")
    nim_name = f"nim-{NIM_VERSION}-linux_{NIM_ARCH[arch]}.tar.xz"
    nim_url = f"https://nim-lang.org/download/{nim_name}"
    nim_path = fetch(nim_url, f"fedora45/{nim_name}", NIM_SUMS[arch])
    shutil.copyfile(nim_path, dest / NIM_ASSET)
    (dest / "nim.sha256").write_text(NIM_SUMS[arch] + "\n", encoding="ascii", newline="\n")
    (dest / "system.target").write_text(f"fedora-45-{arch}\n", encoding="ascii", newline="\n")
    archive = dest / "packages.zip"
    with ThreadPoolExecutor(6) as pool, zipfile.ZipFile(archive, "w") as output:
        for path in pool.map(lambda row: download(arch, row), packages(arch)):
            output.writestr(zipfile.ZipInfo(path.name), path.read_bytes())
    (dest / "packages.sha256").write_text(digest(archive) + "\n", encoding="ascii", newline="\n")
    (dest / "fedora-packages.txt").write_text(
        "\n".join(f"{checksum}  {filename}" for filename, checksum, _ in packages(arch))
        + f"\n{NIM_SUMS[arch]}  {nim_name}\n",
        encoding="utf-8", newline="\n")
