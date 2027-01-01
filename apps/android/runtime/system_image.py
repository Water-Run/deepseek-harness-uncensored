"""Prepare and exchange one persistent Fedora system. Projects and DSHU state stay outside its archive."""

from contextlib import contextmanager
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import struct
import subprocess
import sys
import tarfile
import uuid
import zipfile

CONTAINER = "dshu-fedora-45"
MAGIC = b"DSHU-FEDORA-1\n"
GENERATION = re.compile(r"system-[0-9a-f]{32}")
RESERVE = 96 * 1024 * 1024
CHUNK = 1024 * 1024


def selected(systems):
    """Fail visibly on a corrupt selector. Never guess which generation was active."""
    marker = systems / "current"
    if not marker.exists() and not marker.is_symlink():
        return None
    if marker.is_symlink() or not marker.is_file() or marker.stat().st_size > 64:
        raise ValueError("Invalid system selector")
    return generation(systems, marker.read_text(encoding="ascii").strip())


def generation(systems, name):
    path = systems / name
    if not GENERATION.fullmatch(name) or path.is_symlink() or not path.is_dir():
        raise ValueError("Invalid system directory")
    return path


def publish_marker(path, value):
    pending = path.with_name("." + path.name + "-" + uuid.uuid4().hex)
    output = pending.open("x", encoding="ascii")
    try:
        with output:
            output.write(value + "\n")
            output.flush()
            os.fsync(output.fileno())
        os.replace(pending, path)
    finally:
        pending.unlink(missing_ok=True)
    if os.name == "posix":
        descriptor = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(descriptor)
        finally:
            os.close(descriptor)


def commit(systems, directory):
    """Publish only a fully checked system. Other generations remain available for recovery."""
    generation(systems, directory.name)
    if directory.parent != systems:
        raise ValueError("Unexpected parent")
    publish_marker(systems / "current", directory.name)


def copy_payload(source, dest, limit):
    total = 0
    sha = hashlib.sha256()
    while block := source.read(CHUNK):
        total += len(block)
        if total > limit:
            raise ValueError("Image exceeds its declared size")
        dest.write(block)
        sha.update(block)
    return total, sha.hexdigest()


def write_image(archive, output, target):
    """The outer envelope records the exact ABI, Fedora series, compressed length and SHA-256."""
    with archive.open("rb") as source:
        sha = hashlib.file_digest(source, "sha256").hexdigest()
        header = json.dumps({"target": target, "size": archive.stat().st_size, "sha256": sha},
                            separators=(",", ":")).encode("utf-8")
        with output.open("xb") as result:
            result.write(MAGIC)
            result.write(struct.pack(">I", len(header)))
            result.write(header)
            source.seek(0)
            size, copied = copy_payload(source, result, archive.stat().st_size)
            if copied != sha or size != archive.stat().st_size:
                raise ValueError("Backup changed during export")
            result.flush()
            os.fsync(result.fileno())


def read_image(image, archive, target):
    with image.open("rb") as source:
        if source.read(len(MAGIC)) != MAGIC:
            raise ValueError("Unsupported image format")
        length = int.from_bytes(source.read(4), "big")
        if not 0 < length <= 4096:
            raise ValueError("Invalid image header")
        header = json.loads(source.read(length))
        if not isinstance(header, dict) or header.get("target") != target:
            raise ValueError("Image architecture or Fedora release mismatch")
        size = header.get("size")
        if type(size) is not int or size <= 0 or image.stat().st_size - source.tell() != size:
            raise ValueError("Invalid image size")
        if size + RESERVE > shutil.disk_usage(archive.parent).free:
            raise OSError("Insufficient space for restore")
        with archive.open("xb") as dest:
            if copy_payload(source, dest, size) != (size, header.get("sha256")):
                raise ValueError("Damaged image")


def validate_archive(archive, available):
    """The distribution's extractor owns symlink handling. Reject other container names and oversized trees first."""
    supplied = False
    with tarfile.open(archive, "r|*") as tar:
        for entry in tar:
            name = PurePosixPath(entry.name)
            prefix = (CONTAINER, "rootfs")
            if (name.is_absolute() or ".." in name.parts or not (entry.isfile() or entry.isdir() or
                    entry.issym() or entry.islnk()) or (name.parts[:2] != prefix and
                    not (name.parts == (CONTAINER, "manifest.json") and entry.isfile()))):
                raise ValueError("Unexpected backup entry")
            if entry.islnk():
                link = PurePosixPath(entry.linkname)
                if link.parts[:2] != prefix or ".." in link.parts:
                    raise ValueError("Unexpected backup hard link")
            if entry.size < 0:
                raise ValueError("Invalid entry size")
            available -= entry.size + 4096
            if available < RESERVE:
                raise OSError("Insufficient space for the restored system")
            if name.parts == prefix and entry.isdir():
                supplied = True
    if not supplied:
        raise ValueError("Missing root filesystem")


def discard_stage(stage):
    """Remove an unpublished root including sealed mount points, without following guest links."""
    if not GENERATION.fullmatch(stage.name) or stage.is_symlink():
        raise ValueError("Invalid installation directory")
    if os.environ.get("TERMUX__APP_PACKAGE_NAME") == "com.dshuai":
        from proot_distro.dirfd import remove_tree
        if not remove_tree(str(stage)):
            if stage.is_dir() and not stage.is_symlink() and not (stage / "revision").exists():
                publish_marker(stage / ".dshu-installing", stage.name)
            raise OSError("Could not remove the incomplete system")
    else:
        shutil.rmtree(stage)


@contextmanager
def new_generation(systems):
    """Only an incomplete, unpublished staging tree may be removed automatically."""
    stage = systems / ("system-" + uuid.uuid4().hex)
    stage.mkdir(mode=0o700)
    try:
        # PRoot stores absolute paths, so the final directory name is assigned before installation.
        publish_marker(stage / ".dshu-installing", stage.name)
        yield stage
    finally:
        # If fsync fails after replacement the new selector is already visible.
        # A published generation must never be removed during error handling.
        marker = systems / "current"
        if not marker.exists() or (marker.is_file() and not marker.is_symlink() and marker.stat().st_size <= 64 and
                                   marker.read_bytes().strip() != stage.name.encode("ascii")):
            discard_stage(stage)


def distro(directory, scratch, *args):
    env = dict(os.environ, _PROOT_DISTRO_API_RUNTIME_DIR=str(directory),
               _PROOT_DISTRO_API_CACHE_DIR=str(scratch / "cache"))
    subprocess.run([str(Path(env["PREFIX"]) / "bin/proot-distro"), *args],
                   env=env, stdin=subprocess.DEVNULL, check=True)


def archive_to(directory, scratch, path):
    distro(directory, scratch, "backup", CONTAINER, "--compress", "zstd", "--output", str(path))


def install_nim(base, archive):
    """Atomically unpack the pinned Nim binary release into /usr/local/nim and symlink its tools."""
    local_dir = base / "usr/local"
    dest = local_dir / "nim"
    bin_dir = local_dir / "bin"
    if dest.is_symlink():
        raise ValueError("Unexpected Nim directory symlink")
    local_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
    bin_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
    staging = local_dir / (".nim-staging-" + uuid.uuid4().hex)
    previous = local_dir / (".nim-previous-" + uuid.uuid4().hex)
    staging.mkdir(mode=0o755)
    try:
        root_prefix = None
        with tarfile.open(archive, "r:xz") as tar:
            for entry in tar:
                name = PurePosixPath(entry.name)
                if name.is_absolute() or ".." in name.parts or not name.parts:
                    raise ValueError("Invalid Nim archive path")
                if root_prefix is None:
                    root_prefix = name.parts[0]
                    if not re.fullmatch(r"nim-[0-9]+(?:\.[0-9]+)+", root_prefix):
                        raise ValueError("Unexpected Nim archive root")
                elif name.parts[0] != root_prefix:
                    raise ValueError("Unexpected Nim archive prefix")
                rel = name.parts[1:]
                if not rel:
                    continue
                target = staging.joinpath(*rel)
                if entry.isdir():
                    target.mkdir(parents=True, exist_ok=True, mode=(entry.mode & 0o777) or 0o755)
                elif entry.isfile():
                    target.parent.mkdir(parents=True, exist_ok=True)
                    data = tar.extractfile(entry)
                    if data is None:
                        raise ValueError("Missing Nim archive content")
                    with data, target.open("wb") as output:
                        shutil.copyfileobj(data, output, CHUNK)
                    os.chmod(target, entry.mode & 0o777)
                elif entry.issym():
                    link = PurePosixPath(entry.linkname)
                    if link.is_absolute() or ".." in link.parts:
                        raise ValueError("Unexpected Nim symlink")
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if target.exists() or target.is_symlink():
                        target.unlink()
                    os.symlink(entry.linkname, target)
                else:
                    raise ValueError("Unsupported Nim archive entry")
        if not (staging / "bin/nim").is_file():
            raise ValueError("Incomplete Nim archive")
        if dest.exists():
            os.replace(dest, previous)
        try:
            os.replace(staging, dest)
        except Exception:
            if previous.exists() and not dest.exists():
                os.replace(previous, dest)
            raise
        if previous.exists():
            shutil.rmtree(previous, ignore_errors=True)
        for tool in ("nim", "nimble", "nimgrep", "nimpretty", "nimsuggest", "testament"):
            if (dest / "bin" / tool).is_file():
                link = bin_dir / tool
                if link.exists() or link.is_symlink():
                    link.unlink()
                os.symlink(f"../nim/bin/{tool}", link)
    finally:
        if staging.exists():
            shutil.rmtree(staging, ignore_errors=True)


def provision(directory, scratch, target):
    package_dir = scratch / "rpms"
    package_dir.mkdir()
    packages = []
    packages_zip = scratch / "packages.zip"
    with zipfile.ZipFile(packages_zip) as archive:
        for member in archive.infolist():
            if not re.fullmatch(r"[a-zA-Z0-9_.+~^-]+\.rpm", member.filename):
                raise ValueError("Invalid RPM filename")
            with archive.open(member) as data, (package_dir / member.filename).open("xb") as dest:
                shutil.copyfileobj(data, dest, CHUNK)
            packages.append("/tmp/dshu-packages/" + member.filename)
    # Free the compressed archive before dnf5 unpacks RPM payloads to lower peak upgrade disk usage.
    packages_zip.unlink(missing_ok=True)
    print("DSHU packages", flush=True)
    # Fedora 45 Minimal's OpenSSL 4.0.3 can trap on ARM64 when SVE2 is advertised without SVE.
    # Only the offline transaction needs the generic implementation. It installs the fixed library.
    base = directory / "containers" / CONTAINER / "rootfs"
    compat = ("/usr/bin/env", "OPENSSL_armcap=0") if (
        target == "fedora-45-aarch64" and (base / "usr/lib64/libcrypto.so.4.0.3").is_file()
    ) else ()
    # Fedora ships RPM's shell implementation for systems where systemd-sysusers cannot run.
    legacy = os.environ.get("PROOT_NO_SECCOMP") == "1"
    sysusers = ("--bind", str(base / "usr/lib/rpm/sysusers.sh") + ":/usr/bin/systemd-sysusers") if legacy else ()
    try:
        # best=False allows in-place upgrades to keep newer user-updated packages without failing offline.
        distro(directory, scratch, "login", CONTAINER, "--isolated", *sysusers, "--bind", str(package_dir) + ":/tmp/dshu-packages",
               "--", *compat, "/usr/bin/dnf5", "--disablerepo=*", "--setopt=localpkg_gpgcheck=1",
               # `nocaps` skips file capabilities such as mtr-packet's cap_net_raw, which proot cannot set (EPERM).
               "--setopt=install_weak_deps=False", "--setopt=best=False", "--setopt=tsflags=nodocs,nocaps", "-y", "install", *packages)
    finally:
        shutil.rmtree(package_dir, ignore_errors=True)
    for source_name, alias_name in (("fastfetch", "neofetch"), ("gdb.minimal", "gdb")):
        if (base / "usr/bin" / source_name).is_file():
            bin_dir = base / "usr/local/bin"
            bin_dir.mkdir(parents=True, exist_ok=True, mode=0o755)
            alias = bin_dir / alias_name
            if alias.is_symlink() or not alias.exists():
                if alias.is_symlink():
                    alias.unlink()
                os.symlink(f"../../bin/{source_name}", alias)
    nim_archive = scratch / "nim.tar.xz"
    if nim_archive.is_file():
        print("DSHU nim", flush=True)
        install_nim(base, nim_archive)
        nim_archive.unlink(missing_ok=True)


def verify(directory, scratch, check_bundled=False):
    print("DSHU verify", flush=True)
    script = (
        "grep -q '^Fedora release 45 ' /etc/fedora-release; "
        "for cmd in fish git node python3 dnf; do test -x /usr/bin/$cmd; done; "
        "if test -d /usr/local/nim; then test -x /usr/local/bin/nim && /usr/local/bin/nim --version >/dev/null; fi; "
        "/usr/bin/rpm --version; /usr/bin/python3 -c 'import ssl'; "
        "/usr/bin/fish --no-config -c 'test (math 6 \\* 7) = 42'; "
        "/usr/bin/node -e 'require(\"node:sqlite\")'"
    )
    if check_bundled:
        script += (
            "; for cmd in lua luajit gcc g++ make cmake ninja zig rustc cargo go ruby uv ruff "
            "sqlite3 psql mariadb valkey-server fastfetch btop nvim micro zstd tar xz bzip2 7z rg fd tmux curl ssh; "
            "do test -x /usr/bin/$cmd; done; "
            "/usr/bin/micro --version >/dev/null; "
            "/usr/bin/zstd --version >/dev/null; /usr/bin/tar --version >/dev/null; "
            "/usr/bin/xz --version >/dev/null; /usr/bin/tmux -V >/dev/null; "
            "/usr/bin/node -e 'const s = [...new Intl.Segmenter(\"zh-CN\", {granularity: \"grapheme\"}).segment(\"你好\")]; "
            "if (s.length !== 2) process.exit(1)'; "
            "/usr/bin/lua -e 'assert(6*7==42)'; /usr/bin/zig version >/dev/null; "
            "/usr/bin/rustc --version >/dev/null; /usr/bin/go version >/dev/null"
        )
    distro(directory, scratch, "login", CONTAINER, "--isolated", "--", "/usr/bin/bash", "-ec", script)


def installed_revision(directory):
    marker = directory / "revision"
    if marker.is_symlink() or not marker.is_file() or marker.stat().st_size > 256:
        raise ValueError("Incomplete installation")
    return marker.read_text(encoding="ascii").strip()


def manage(systems, scratch, action, target, revision, requested=None):
    if systems.is_symlink():
        raise ValueError("Unexpected system root")
    systems.mkdir(exist_ok=True, mode=0o700)
    try:
        current = selected(systems)
    except (OSError, ValueError):
        if action not in ("import", "rollback", "rebuild"):
            raise
        current = None
    backup = scratch / "backup.tar.zst"
    image = scratch / "image.dshu"
    if action == "export":
        if current is None:
            raise ValueError("No active system")
        archive_to(current, scratch, backup)
        write_image(backup, image, target)
        return
    if action in ("rollback", "resume"):
        other = generation(systems, requested)
        if (action == "resume") != (other == current):
            raise ValueError("System selection changed")
        previous = installed_revision(other)
        if action == "resume" and previous == revision:
            raise ValueError("No update pending")
        verify(other, scratch)
        # As with an imported image, remember the APK package set accepted by the user.
        # A restart must not immediately provision over the environment just recovered.
        if previous != revision:
            publish_marker(other / "revision", revision)
        if action == "rollback":
            commit(systems, other)
        return
    if action not in ("prepare", "rebuild", "import"):
        raise ValueError("Unexpected operation")
    if action == "prepare" and current is None and any(
            GENERATION.fullmatch(p.name) and not p.is_symlink() and (p / "revision").is_file()
            for p in systems.iterdir()):
        raise ValueError("Select a saved system before continuing")
    if action == "prepare" and current is not None and installed_revision(current) == revision:
        if not (current / "containers" / CONTAINER / "rootfs/usr/bin/fish").is_file():
            raise ValueError("The current system needs repair")
        return
    with new_generation(systems) as stage:
        if action == "import" or (action == "prepare" and current is not None):
            if action == "import":
                read_image(image, backup, target)
            else:
                print("DSHU backup", flush=True)
                archive_to(current, scratch, backup)
            validate_archive(backup, shutil.disk_usage(systems).free)
            print("DSHU restore", flush=True)
            distro(stage, scratch, "restore", str(backup))
            backup.unlink(missing_ok=True)
        else:
            oci = scratch / "fedora.oci.tar.xz"
            distro(stage, scratch, "install", "--name", CONTAINER, str(oci))
            oci.unlink(missing_ok=True)
        if action != "import":
            provision(stage, scratch, target)
        verify(stage, scratch, check_bundled=(action != "import"))
        publish_marker(stage / "revision", revision)
        (stage / ".dshu-installing").unlink()
        commit(systems, stage)


if __name__ == "__main__":
    manage(Path(sys.argv[1]), Path(sys.argv[2]), *sys.argv[3:])
