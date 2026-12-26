"""Compile the Termux PTY and Node-API bindings with the Android NDK."""

import os
from pathlib import Path
import platform
import struct
import subprocess

from sources import ROOT, GENERATED, ABIS


def check_elf(abi, name, data):
    """Reject foreign or 4 KiB-only binaries before they enter an APK."""
    if data[:4] != b"\x7fELF":
        return
    if data[4:6] != b"\x02\x01" or struct.unpack_from("<H", data, 18)[0] != ABIS[abi][2]:
        raise ValueError(f"Unexpected CPU or ELF class for {name}")
    offset = struct.unpack_from("<Q", data, 32)[0]
    step, count = struct.unpack_from("<HH", data, 54)
    for index in range(count):
        kind, _, file_offset, address, _, _, _, alignment = struct.unpack_from("<IIQQQQQQ", data, offset + index * step)
        if kind == 1 and (alignment < 16384 or (address - file_offset) % 16384):
            raise ValueError(f"16 KiB page compatibility failed for {name}")


def build(abi, headers):
    target = GENERATED / abi
    native = target / "native"
    jni = target / "jni" / abi
    for directory in [native, jni]:
        directory.mkdir(exist_ok=True, parents=True)
    ndk = Path(os.environ.get("ANDROID_NDK_HOME") or Path(os.environ["ANDROID_HOME"]) / "ndk/28.2.13676358")
    host = {"Windows": "windows", "Linux": "linux", "Darwin": "darwin"}[platform.system()]
    tools = ndk / "toolchains/llvm/prebuilt" / (host + "-x86_64") / "bin"
    include = headers / "include"
    command = [f"--target={ABIS[abi][0]}-linux-android28", "-fPIC", "-O2", "-shared", "-fstack-protector-strong",
               "-Wl,-z,max-page-size=16384", "-Wl,-z,relro,-z,now", "-Wl,--strip-all"]

    def compile_library(output, flags, cpp=False):
        compiler = tools / ("clang++" if cpp else "clang")
        subprocess.run([str(compiler), *command, *map(str, flags), "-o", str(output)], check=True)
        check_elf(abi, output.name, output.read_bytes())

    compile_library(jni / "libtermux.so",
                    ["-std=c11", "-D_GNU_SOURCE", "-Wl,--no-undefined",
                     GENERATED / "termux/terminal-emulator/src/main/jni/termux.c"])
    node = ["-I", include / "node"]
    compile_library(native / "system.node", [*node, "-DNAPI_VERSION=8", ROOT / "native/system/packages/entry/src/flock.c"])
    compile_library(native / "publish.node", [*node, "-DNAPI_VERSION=8", "-std=c++17",
                    "-I", GENERATED / "common", Path(__file__).with_name("publish.cc")], True)
    cpp = [*node, "-DNAPI_VERSION=9", "-std=c++17", "-I", GENERATED / "common", "-fexceptions", "-DNAPI_CPP_EXCEPTIONS"]
    pty = ROOT / "packages/subprocess/subprocess-local/node_modules/node-pty"
    compile_library(native / "pty.node", [*cpp, pty / "src/unix/pty.cc"], True)
    sharp = ROOT / "packages/attachment/attachment-local/node_modules/sharp"
    libs = [next((headers / "lib").glob(f"lib{lib}.so.*")) for lib in
            ["vips-cpp", "vips", "gobject-2.0", "glib-2.0", "gio-2.0"]]
    flags = ["-DG_DISABLE_ASSERT", "-DG_DISABLE_CAST_CHECKS", "-DG_DISABLE_CHECKS",
             "-DNODE_ADDON_API_DISABLE_DEPRECATED", "-DNODE_API_SWALLOW_UNTHROWABLE_EXCEPTIONS"]
    compile_library(native / "sharp.node",
                    [*cpp, *flags, "-I", include / "glib-2.0", "-I", headers / "lib/glib-2.0/include",
                     "-idirafter", include, *sorted((sharp / "src").glob("*.cc")), *libs], True)
