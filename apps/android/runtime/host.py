"""Stage the built dsh Web profile, preserving pnpm resolution and the workspace's runtime patches."""

import json
import os
from pathlib import Path
import posixpath
import re

from archive import Archive
from sources import ABIS, ROOT, GENERATED

CLI = "@deepseek-ai/dsh"
FLOCK = "@deepseek-ai/node-addon-system"
WEB = "@deepseek-ai/dsh-web-frontend"
SKIP = {"frida", "@deepseek-ai/dsh-cua-macos", "@deepseek-ai/dsh-cua-windows",
        "@deepseek-ai/dsh-cua-animations", "@deepseek-ai/dsh-cua", "@deepseek-ai/dsh-cua-mcp"}
OMIT = re.compile(r"\.(?:map|tsbuildinfo|d\.[cm]?ts|pdb|dll|dylib|exe|lib|obj|node|so(?:\.\d+)*)$", re.I)


def resolve(directory, name):
    for parent in (directory, *directory.parents):
        if parent.name == "node_modules":
            continue
        child = parent / "node_modules" / name
        if (child / "package.json").is_file():
            return child.resolve()
        if parent == ROOT:
            break
    return None


def dependencies():
    """Keep distinct package roots for dependencies with different peer resolutions."""
    queue = [ROOT / "apps/cli"]
    known = {queue[0]: "node_modules/" + CLI}
    for directory in queue:
        manifest = json.loads((directory / "package.json").read_bytes())
        name = manifest["name"]
        if name == "@deepseek-ai/dsh-web-app":
            patches = manifest["dsh"]["bundle"]["patch"]
            patches.remove("./cua.patch.yml")
        links = {}
        optional = manifest.get("optionalDependencies", {})
        peers = manifest.get("peerDependencies", {})
        required = manifest.get("dependencies", {})
        # Generated Typert codecs also consume the workspace's root zod installation.
        generated = {"zod"} if (directory / "lib/typert.host.js").is_file() else set()
        for key in sorted(set(required) | set(optional) | set(peers) | generated):
            if key in SKIP or key.startswith(("@types/", "@img/sharp-", FLOCK + "-")) or name == WEB:
                continue
            child = resolve(directory, key)
            if child is None:
                if key in generated or key in required and key not in optional:
                    raise FileNotFoundError(f"Run pnpm install: {name} requires {key}")
                continue
            info = json.loads((child / "package.json").read_bytes())
            if "os" in info and "android" not in info["os"] and any(not v.startswith("!") for v in info["os"]):
                if key in required and key not in optional:
                    raise ValueError(f"{name} requires incompatible {key}")
                continue
            if child not in known:
                known[child] = f"store/{len(queue)}/node_modules/{info['name']}"
                queue.append(child)
            links[key] = known[child]
        for section in ("dependencies", "optionalDependencies", "peerDependencies"):
            if section in manifest:
                manifest[section] = {k: v for k, v in manifest[section].items() if k in links}
        yield directory, known[directory], manifest, links


def runtime_files(directory, manifest):
    workspace = directory.is_relative_to(ROOT) and not directory.is_relative_to(ROOT / "node_modules")
    roots = {item.split("/")[0] for item in manifest.get("files", []) if not item.startswith("!")}
    for base, dirs, files in os.walk(directory):
        current = Path(base)
        relative = current.relative_to(directory)
        dirs[:] = sorted(d for d in dirs if d not in {"node_modules", ".git", "test", "tests", "__tests__", ".github",
                                                       ".cache", "prebuilds", "vendor-bin", "coverage"})
        if workspace and current == directory:
            dirs[:] = [d for d in dirs if d in roots and d != "src"]
        if manifest["name"] == WEB and relative.as_posix() == "dist":
            dirs[:] = [d for d in dirs if d != "preview"]
        for filename in sorted(files):
            path = (relative / filename).as_posix()
            if path == "package.json" or OMIT.search(filename) or path in ("dist/preview.html", "cua.patch.yml"):
                continue
            if current == directory and workspace and filename not in roots and not filename.lower().startswith(("license", "notice")):
                continue
            if filename.startswith(".env") or filename in {".npmrc", ".yarnrc", ".DS_Store"}:
                continue
            yield path


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def build(abi):
    native = GENERATED / abi / "native"
    arch = ABIS[abi][1]
    packages = []
    with Archive(abi, "host") as archive:
        def file(path, data):
            archive.write("f", path, data)

        for directory, base, manifest, links in dependencies():
            name = manifest["name"]
            version = manifest["version"]
            packages.append({"name": name, "version": version, "license": manifest.get("license"), "path": base})
            file(f"{base}/package.json", encode(manifest))
            for key, dest in links.items():
                path = f"{base}/node_modules/{key}"
                archive.link(path, posixpath.relpath(dest, posixpath.dirname(path)))
            for path in runtime_files(directory, manifest):
                data = (directory / path).read_bytes()
                if name == "ws" and version == "8.21.3" and path == "lib/sender.js" and b"list[1].length > 0" not in data:
                    raise ValueError("Unpatched WebSocket sender")
                archive.write("x" if data.startswith(b"#!") else "f", f"{base}/{path}", data)
            if name == FLOCK:
                binary = f"{name}-android-{arch}"
                directory = f"{base}/node_modules/{binary}"
                file(directory + "/package.json", encode({"name": binary, "version": version, "license": "BSD-3-Clause"}))
                file(directory + "/bin/system.node", (native / "system.node").read_bytes())
                file(directory + "/bin/publish.node", (native / "publish.node").read_bytes())
            if name == "node-pty":
                file(f"{base}/build/Release/pty.node", (native / "pty.node").read_bytes())
            if name == "sharp":
                file(f"{base}/src/build/Release/sharp-android-{arch}-{version}.node", (native / "sharp.node").read_bytes())
        names = {p["name"] for p in packages}
        missing = {CLI, WEB, FLOCK, "node-pty", "sharp", "ws"} - names
        if missing or "node_modules/" + CLI + "/lib/bin.js" not in archive.entries:
            raise ValueError(f"Build the workspace before assembling the Host: {sorted(missing)}")
        file("packages.json", encode(packages))
        file("documents.py", (Path(__file__).parent / "documents.py").read_bytes())
        launcher = (Path(__file__).parent / "dsh.sh").read_text(encoding="utf-8")
        archive.write("x", "bin/dsh-uncensored", launcher.encode())
        archive.link("bin/dsh", "dsh-uncensored")
    print(f"Packaged {len(packages)} Node dependencies")
