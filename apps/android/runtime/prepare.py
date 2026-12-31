"""Prepare one offline Android runtime after pnpm run build:artifacts."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import subprocess
import zipfile

import bootstrap
import fedora
import host
import native
import proot
from sources import ABIS, ANDROID, GENERATED, ROOT, common_sources, digest


def verify_archive(path, abi):
    with zipfile.ZipFile(path) as payload:
        size = 0
        names = set()
        executables = set()
        links = False
        adapted = set()
        for entry in payload.infolist():
            kind, name = entry.filename.split("/", 1)
            if kind not in ("x", "f", "l") or name in names or (links and kind != "l"):
                raise ValueError(entry.filename)
            names.add(name)
            if kind == "x":
                executables.add(name)
            links = kind == "l"
            size += entry.file_size
            data = payload.read(entry)
            native.check_elf(abi, name, data, guest=path.stem == "host")
            if path.stem == "usr" and b"/data/data/com.termux/" in data:
                raise ValueError("Unrelocated prefix: " + name)
            changes = bootstrap.additions(name).items()
            if (name == "bin/proot" and proot.MARKER in data) or (
                    changes and all(line + addition in data for line, addition in changes)):
                adapted.add(name)
        if path.stem == "usr":
            if len(adapted) != 1 + len(bootstrap.ADDITIONS):
                raise ValueError("Rebuild the Android bootstrap with DSHU's PRoot and PRoot Distro changes")
            if any(name.startswith("var/lib/proot-distro/") for name in names):
                raise ValueError("The APK must not install a distribution")
            for license_name in ("GPL-3.0", "LGPL-2.1", "Apache-2.0"):
                license_file = f"share/LICENSES/{license_name}.txt"
                text = payload.read("f/" + license_file)
                (GENERATED / "common/assets/notices" / (license_name + ".txt")).write_bytes(text)
        else:
            for entry in ("node_modules/@deepseek-ai/dsh/lib/bin.js", "packages.json", "documents.py",
                          "system_image.py", "home_backup.py", "supervise.py", "android.overlay.yml",
                          "bin/dsh", "bin/dsh-uncensored", "bin/pnpm"):
                if entry not in names:
                    raise ValueError(f"Incomplete Host: {entry}")
            rg_suffix = f"/node_modules/@vscode/ripgrep-linux-{ABIS[abi][1]}/bin/rg"
            if not any(name.endswith(rg_suffix) for name in executables):
                raise ValueError(f"Incomplete Host: executable {rg_suffix}")
        if path.with_suffix(".sha256").read_text().split() != [digest(path), str(size)]:
            raise ValueError("Payload metadata mismatch: " + path.name)
        return len(names)


def verify_apk(path, abi):
    """Check the actual nested payload bytes and the uncompressed JNI mapping offsets."""
    with zipfile.ZipFile(path) as apk:
        if "META-INF/MANIFEST.MF" not in apk.namelist() and "AndroidManifest.xml" not in apk.namelist():
            raise ValueError("Expected an APK")
        for name in ("usr", "host"):
            expected = (GENERATED / abi / "assets" / f"{name}.sha256").read_bytes()
            if apk.read(f"assets/{name}.sha256") != expected:
                raise ValueError("Stale APK metadata for " + name)
            with apk.open(f"assets/{name}.zip") as payload:
                actual = hashlib.file_digest(payload, "sha256").hexdigest()
            if actual != expected.decode().split()[0]:
                raise ValueError("Stale APK asset: " + name)
        with apk.open("assets/" + fedora.ASSET) as image:
            verify_fedora(abi, image, apk.read("assets/fedora.sha256"))
        with apk.open("assets/" + fedora.NIM_ASSET) as nim_image:
            verify_nim(abi, nim_image, apk.read("assets/nim.sha256"))
        with apk.open("assets/packages.zip") as packages:
            expected = (GENERATED / abi / "assets/packages.sha256").read_bytes()
            if apk.read("assets/packages.sha256") != expected or hashlib.file_digest(
                    packages, "sha256").hexdigest() != expected.decode().strip():
                raise ValueError("Offline RPMs do not match the APK checksum")
        libraries = [entry for entry in apk.infolist() if entry.filename.startswith("lib/")]
        if not any(e.filename == f"lib/{abi}/libtermux.so" for e in libraries):
            raise ValueError("Missing terminal library")
        with path.open("rb") as source:
            for entry in libraries:
                if not entry.filename.startswith(f"lib/{abi}/"):
                    raise ValueError(entry.filename)
                native.check_elf(abi, entry.filename, apk.read(entry))
                source.seek(entry.header_offset + 26)
                length = int.from_bytes(source.read(2), "little") + int.from_bytes(source.read(2), "little")
                if entry.compress_type != zipfile.ZIP_STORED or (source.tell() + length) % 16384:
                    raise ValueError("Native library is not aligned: " + entry.filename)
    print(path.name, path.stat().st_size, digest(path))


def verify_fedora(abi, image, checksum):
    """Reject a stale, modified or wrong-architecture archive even if its bundled hash was replaced."""
    expected = fedora.SUMS[ABIS[abi][0]]
    if checksum.decode("ascii").strip() != expected or hashlib.file_digest(image, "sha256").hexdigest() != expected:
        raise ValueError("Fedora image checksum mismatch")


def verify_nim(abi, image, checksum):
    """Reject a stale, modified or wrong-architecture Nim archive even if its bundled hash was replaced."""
    expected = fedora.NIM_SUMS[ABIS[abi][0]]
    if checksum.decode("ascii").strip() != expected or hashlib.file_digest(image, "sha256").hexdigest() != expected:
        raise ValueError("Nim archive checksum mismatch")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--abi", choices=ABIS, default="arm64-v8a")
    parser.add_argument("--host-only", action="store_true", help="Reuse a verified prefix after TypeScript-only changes")
    parser.add_argument("--build", action="store_true", help="Assemble and verify a locally signed candidate APK")
    parser.add_argument("--release", action="store_true", help="Assemble and verify a release-signed APK (requires DSHU_ANDROID_KEYSTORE env vars)")
    parser.add_argument("--verify-apk", type=Path, help="Inspect an assembled APK without rebuilding")
    options = parser.parse_args()
    abi = options.abi
    if options.verify_apk:
        verify_apk(options.verify_apk, abi)
        return
    if not (ROOT / "apps/web/dist/index.html").is_file() or not (ROOT / "apps/cli/lib/bin.js").is_file():
        raise FileNotFoundError("Run pnpm run build:artifacts first")
    common_sources()
    if not options.host_only:
        bootstrap.build(abi)
        native.build(abi)
    host.build(abi)
    fedora.stage(abi)
    assets = GENERATED / abi / "assets"
    for name in ("usr", "host"):
        print(name, verify_archive(assets / f"{name}.zip", abi), "verified files")
    notices = GENERATED / "common/assets/notices"
    (notices / "Android.txt").write_bytes((ANDROID / "NOTICES.md").read_bytes())
    (notices / "Upstream.txt").write_bytes((ROOT / "LICENSES/deepseek-harness-MIT.txt").read_bytes())
    (notices / "Community.txt").write_bytes((ROOT / "LICENSES/dsh-purge-MIT.txt").read_bytes())
    with zipfile.ZipFile(assets / "host.zip") as payload:
        packages = json.loads(payload.read("f/packages.json"))
        lines = [f"{p['name']}@{p['version']}   {p['license'] or 'See package'}   {p['path']}" for p in packages]
        (assets / "node-packages.txt").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    (assets / "payload.version").write_text(json.loads((ROOT / "product.json").read_bytes())["version"] + "\n",
                                           encoding="utf-8", newline="\n")
    if options.release:
        required_env = ("DSHU_ANDROID_KEYSTORE", "DSHU_ANDROID_KEYSTORE_PASSWORD",
                        "DSHU_ANDROID_KEY_ALIAS", "DSHU_ANDROID_KEY_PASSWORD")
        missing_env = [key for key in required_env if not os.environ.get(key)]
        if missing_env:
            raise ValueError("Missing release signing environment variables: " + ", ".join(missing_env))
        wrapper = ANDROID / ("gradlew.bat" if os.name == "nt" else "gradlew")
        subprocess.run([str(wrapper), "app:assembleRelease", f"-Pabi={abi}"], cwd=ANDROID, check=True)
        verify_apk(ANDROID / "app/build/outputs/apk/release/app-release.apk", abi)
    elif options.build:
        wrapper = ANDROID / ("gradlew.bat" if os.name == "nt" else "gradlew")
        subprocess.run([str(wrapper), "app:assembleCandidate", f"-Pabi={abi}"], cwd=ANDROID, check=True)
        verify_apk(ANDROID / "app/build/outputs/apk/candidate/app-candidate.apk", abi)


if __name__ == "__main__":
    main()
