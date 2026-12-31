"""Build the Android PTY and the Fedora Host file lock for the selected ABI."""

import os
from pathlib import Path
import platform
import struct
import subprocess

from sources import ROOT, GENERATED, ABIS, fetch
import tarfile


def check_elf(abi, name, data, *, guest=False):
    """Check Android libraries and arm64 Linux payloads for 16 KiB pages. The x86_64 guest uses 4 KiB pages."""
    if data[:4] != b"\x7fELF":
        return
    if data[4:6] != b"\x02\x01" or struct.unpack_from("<H", data, 18)[0] != ABIS[abi][2]:
        raise ValueError(f"Unexpected CPU or ELF class for {name}")
    page = 4096 if guest and abi == "x86_64" else 16384
    offset = struct.unpack_from("<Q", data, 32)[0]
    step, count = struct.unpack_from("<HH", data, 54)
    writable = []
    protections = []
    for index in range(count):
        kind, flags, file_offset, address, _, _, size, alignment = struct.unpack_from("<IIQQQQQQ", data, offset + index * step)
        if kind == 1 and (alignment < page or (address - file_offset) % page):
            raise ValueError(f"16 KiB page compatibility failed for {name}")
        if kind == 1 and flags & 2:
            writable.append((address, address + size))
        if kind == 0x6474E552 and size:
            protections.append((address, address + size))
    # Android's linker rounds GNU_RELRO up to a page. Fedora loads its own ELF objects with glibc.
    if not guest:
        for start, end in protections:
            if end % page and any(low <= start and end < high for low, high in writable):
                raise ValueError(f"16 KiB GNU_RELRO would cover writable data in {name}")


def android_tools(abi):
    """Return the NDK compiler command for this ABI and the directory of its other tools."""
    ndk = Path(os.environ.get("ANDROID_NDK_HOME") or Path(os.environ["ANDROID_HOME"]) / "ndk/28.2.13676358")
    host = {"Windows": "windows", "Linux": "linux", "Darwin": "darwin"}[platform.system()]
    tools = ndk / "toolchains/llvm/prebuilt" / (host + "-x86_64") / "bin"
    return [str(tools / "clang"), f"--target={ABIS[abi][0]}-linux-android28"], tools


def build(abi):
    target = GENERATED / abi
    native = target / "native"
    jni = target / "jni" / abi
    for directory in [native, jni]:
        directory.mkdir(exist_ok=True, parents=True)
    clang, _ = android_tools(abi)
    command = [*clang, "-fPIC", "-O2", "-shared", "-fstack-protector-strong",
               "-Wl,-z,max-page-size=16384", "-Wl,-z,relro,-z,now", "-Wl,--strip-all"]

    pty = jni / "libtermux.so"
    source = GENERATED / "termux/terminal-emulator/src/main/jni/termux.c"
    subprocess.run([*command, "-std=c11", "-D_GNU_SOURCE", "-Wl,--no-undefined",
                    str(source), "-o", str(pty)], check=True)
    check_elf(abi, pty.name, pty.read_bytes())
    headers = fetch("https://nodejs.org/dist/v24.22.3/node-v24.22.3-headers.tar.gz",
                    "fedora45/node-headers.tgz", "bc93bde109befc916a62348caae708a48f9550150d786398fea2d773607c18da")
    with tarfile.open(headers, "r:gz") as tar:
        for name in ["node_api.h", "node_api_types.h", "js_native_api.h", "js_native_api_types.h"]:
            src = tar.extractfile(f"node-v24.22.3/include/node/{name}")
            (native / name).write_bytes(src.read())
    output = native / "system.node"
    subprocess.run(["zig", "cc", "-target", ABIS[abi][0] + "-linux-gnu", "-std=c11", "-O2", "-shared",
                    "-fPIC", "-fstack-protector-strong", "-Wl,-z,max-page-size=16384", "-Wl,-z,relro,-z,now",
                    "-DNAPI_VERSION=8", "-I", str(native),
                    str(ROOT / "native/system/packages/entry/src/flock.c"), "-o", str(output)], check=True)
    check_elf(abi, output.name, output.read_bytes(), guest=True)
    if abi == "x86_64":
        links = native / "legacy-links.so"
        subprocess.run(["zig", "cc", "-target", "x86_64-linux-gnu", "-std=c11", "-O2", "-shared",
                        "-fPIC", "-fstack-protector-strong", "-Wl,-z,relro,-z,now", "-Wl,--no-undefined",
                        str(Path(__file__).with_name("legacy_links.c")), "-o", str(links)], check=True)
        check_elf(abi, links.name, links.read_bytes(), guest=True)
