"""Build PRoot from its tagged source with one hard-link store for each volume and lasting mount points.

Android refuses hard links to apps, so PRoot keeps the contents of a linked file under a private
name and turns every public name into a link to it. Upstream has a single directory for them.
proot-volumes.patch gives the home and the Fedora system a directory each: neither depends on the
other, and a file keeps its contents when the directory of its first name is moved or removed.

PRoot creates the missing mount points of its bindings in the Fedora system. Upstream removes them when
the process that made them ends, which takes the home away from every session started after it. The
patch leaves them in place.
"""

from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

from native import android_tools
from sources import ABIS, PREFIX, fetch

VERSION = "5.1.107.107"
SHA256 = "a5281b98fc3780547bcc41aae3e620cff4be81126e1a11d1dab286b225e01ee0"
PATCH = Path(__file__).with_name("proot-volumes.patch")
# Only the patched executable knows several stores.
MARKER = b"PROOT_L2S_DIR: only the first"
LIBRARIES = ("libtalloc", "libandroid-shmem")
# src/arch.h: the address where PRoot maps the program that loads guest executables.
LOADER_ADDRESS = {"arm64-v8a": "0x5400000000", "x86_64": "0x600000000000"}


def unpack(directory):
    """Extract the tagged source and apply the patch, which must match it exactly."""
    archive = fetch(f"https://codeload.github.com/termux/proot/zip/refs/tags/v{VERSION}",
                    f"proot-{VERSION}.zip", SHA256)
    with zipfile.ZipFile(archive) as sources:
        for item in sources.infolist():
            name = item.filename.split("/", 1)[1]
            if name.startswith(("src/", "COPYING")) and not item.is_dir():
                target = directory / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(sources.read(item))
    # Outside a repository, git apply only edits the files below the current directory.
    env = {**os.environ, "GIT_CEILING_DIRECTORIES": str(directory.parent)}
    subprocess.run(["git", "apply", "--whitespace=nowarn", str(PATCH)], cwd=directory, env=env, check=True)
    return directory / "src"


def symbol(listing, name):
    found = re.findall(rf"^\s*\d+:\s+([0-9a-f]+)\s.*\s{name}$", listing, re.MULTILINE)
    if len(found) != 1:
        raise ValueError(f"Unexpected PRoot loader symbol: {name}")
    return int(found[0], 16)


def build(abi, packages):
    """Return the two executables and the license. packages holds the Termux library files, by their prefix name."""
    clang, tools = android_tools(abi)
    with tempfile.TemporaryDirectory(prefix="dshu-proot-") as temporary:
        root = Path(temporary).resolve()
        source = unpack(root / "proot")
        for name, data in packages.items():
            target = root / "prefix" / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(data)
        (source / "build.h").write_text(
            f'#undef VERSION\n#define VERSION "{VERSION}"\n#define HAVE_PROCESS_VM\n#define HAVE_SECCOMP_FILTER\n',
            encoding="ascii")
        # Termux's own headers point P_tmpdir at the private prefix. Android has no /tmp.
        (source / "prefix.h").write_text(
            f'#include <stdio.h>\n#undef P_tmpdir\n#define P_tmpdir "{PREFIX}/tmp"\n', encoding="ascii")
        common = [*clang, "-O2", "-w", "-D_FILE_OFFSET_BITS=64", "-D_GNU_SOURCE", "-I."]

        def run(*command):
            # Relative paths keep the build directory out of the assertion messages.
            subprocess.run([str(part) for part in command], cwd=source, check=True)

        loader = root / "loader"
        run(*common, "-fPIC", "-ffreestanding", "-static", "-nostdlib", "-Wl,--build-id=none",
            f"-Wl,-Ttext={LOADER_ADDRESS[abi]},--rosegment,-z,noexecstack,-z,max-page-size=16384",
            "loader/loader.c", "loader/assembly.S", "-o", loader)
        if abi == "arm64-v8a":
            listing = subprocess.run([str(tools / "llvm-readelf"), "-s", str(loader)],
                                     check=True, capture_output=True, text=True).stdout
            offset = symbol(listing, "pokedata_workaround") - symbol(listing, "_start")
            (source / "loader/loader-info.c").write_text(
                f"#include <unistd.h>\nconst ssize_t offset_to_pokedata_workaround={offset};\n", encoding="ascii")
        run(tools / "llvm-strip", loader)

        flags = [*common, "-include", "prefix.h", "-fPIE", "-fstack-protector-strong", "-DWITH_LIBANDROID_SHMEM",
                 "-DARG_MAX=131072", f'-DPROOT_UNBUNDLE_LOADER="{PREFIX}/libexec/proot"', "-I", root / "prefix/include"]
        units = [path.relative_to(source).as_posix() for path in sorted(source.rglob("*.c"))
                 if not path.name.startswith(".") and path != source / "loader/loader.c"]
        objects = [root / f"{index}.o" for index in range(len(units))]
        with ThreadPoolExecutor(os.cpu_count()) as pool:
            list(pool.map(lambda unit, output: run(*flags, "-c", "./" + unit, "-o", output), units, objects))
        # Android's linker looks these up by name in the private prefix, so record no build path.
        libraries = ["-l:" + path.name for name in LIBRARIES for path in (root / "prefix/lib").glob(name + ".so*")]
        if len(libraries) != len(LIBRARIES):
            raise ValueError("Unexpected PRoot libraries")
        proot = root / "proot-executable"
        run(*clang, "-pie", *objects, "-L", root / "prefix/lib", *libraries, f"-Wl,-rpath,{PREFIX}/lib",
            "-Wl,-z,max-page-size=16384", "-Wl,-z,relro,-z,now", "-Wl,-z,noexecstack", "-Wl,--strip-all", "-o", proot)
        return {"bin/proot": proot.read_bytes(), "libexec/proot/loader": loader.read_bytes(),
                "share/doc/proot/copyright": (source.parent / "COPYING").read_bytes()}
