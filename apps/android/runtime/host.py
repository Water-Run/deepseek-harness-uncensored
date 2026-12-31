"""Stage the built dsh Web profile, preserving pnpm resolution and the workspace's runtime patches."""

import json
import os
from pathlib import Path
import posixpath
import re
import tarfile

from archive import Archive
from sources import ABIS, ROOT, GENERATED, fetch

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
            if key in SKIP or key.startswith(("@types/", "@img/sharp-", "@vscode/ripgrep-", FLOCK + "-")) or name == WEB:
                continue
            child = resolve(directory, key)
            if child is None:
                if key in generated or key in required and key not in optional:
                    raise FileNotFoundError(f"Run pnpm install: {name} requires {key}")
                continue
            info = json.loads((child / "package.json").read_bytes())
            if "os" in info and "linux" not in info["os"] and any(not v.startswith("!") for v in info["os"]):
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


# The repository lockfile pins the two npm families. Keep the ELF loader and its matching libvips together.
SHARP = {
    "arm64": ("2ba164e9d4d2f56bfc2a1b8badff07f49d1c98c061dde23efbf97617d23be07d",
              "495e6c63c797c6b080a9dbd827a8cc0790b77f8f7d5d82f1764dadfc5068a845"),
    "x64": ("556787285d3244c07686a355de5b5a4c4d0019a12785bf24764e756a96ea3334",
            "e371cb713fc8822c96a0d3fb60a3d092799d0aefab6d7f1fb3b72d8d75f1d109"),
}

# Pinned @vscode/ripgrep platform tarballs (1.18.0); both arm64 and x64 binaries pass 16 KiB ELF checks.
RIPGREP = {
    "arm64": "2d65504a71ea421d1c457177ebefcbe0d2d3a1f60f9709b6337f1d933553064b",
    "x64": "8cc06e25e29f9c258ee9a09eecd7707c1ea2e99d9e76151e53dbe39f8d6b4a09",
}

# Thin POSIX wrappers in /opt/dshu/bin adapt TUI/fetch tools to mobile portrait terminals and
# supply standard command names (neofetch, python, vim) inside the Fedora Minimal rootfs.
CLI_WRAPPERS = {
    "bin/fastfetch": """#!/bin/sh
if [ -t 1 ]; then
    explicit=0
    for arg in "$@"; do
        case "$arg" in
            -l|--logo*|-c|--config*|--format|--json*|-h|--help|-v|--version|--list-*) explicit=1; break ;;
        esac
    done
    if [ "$explicit" -eq 0 ]; then
        cols="${COLUMNS:-}"
        if [ -z "$cols" ]; then
            cols="$(stty size 2>/dev/null | awk '{print $2}')" || cols=""
        fi
        case "$cols" in
            ''|*[!0-9]*) ;;
            *)
                if [ "$cols" -gt 0 ] && [ "$cols" -lt 68 ]; then
                    exec /usr/bin/fastfetch --logo-type small --logo-position top "$@"
                fi
                ;;
        esac
    fi
fi
exec /usr/bin/fastfetch "$@"
""",
    "bin/btop": """#!/bin/sh
cfg_dir="${XDG_CONFIG_HOME:-$HOME/.config}/btop"
cfg_file="$cfg_dir/btop.conf"
if [ ! -e "$cfg_file" ]; then
    mkdir -p "$cfg_dir" 2>/dev/null || true
    cat >"$cfg_file" 2>/dev/null <<'EOF' || true
# Default Android PRoot configuration (sensors and battery are blocked by SELinux).
check_temp = False
show_battery = False
rounded_corners = True
EOF
fi
if [ -t 1 ]; then
    explicit=0
    for arg in "$@"; do
        case "$arg" in
            -p|--preset*|-c|--config*|-h|--help|-v|--version) explicit=1; break ;;
        esac
    done
    if [ "$explicit" -eq 0 ]; then
        cols="${COLUMNS:-}"
        if [ -z "$cols" ]; then
            cols="$(stty size 2>/dev/null | awk '{print $2}')" || cols=""
        fi
        case "$cols" in
            ''|*[!0-9]*) ;;
            *)
                if [ "$cols" -gt 0 ] && [ "$cols" -lt 80 ]; then
                    set -- -p 1 "$@"
                fi
                ;;
        esac
    fi
fi
exec /usr/bin/btop "$@"
""",
    "bin/python": """#!/bin/sh
if [ -x /usr/bin/python ]; then
    exec /usr/bin/python "$@"
fi
exec /usr/bin/python3 "$@"
""",
    "bin/vim": """#!/bin/sh
if [ -x /usr/bin/vim ]; then
    exec /usr/bin/vim "$@"
fi
exec /usr/bin/nvim "$@"
""",
}


def linux_package(archive, packages, base, name, version, checksum):
    stem = name.split("/")[-1]
    url = f"https://registry.npmjs.org/{name}/-/{stem}-{version}.tgz"
    tarball = fetch(url, f"fedora45/{stem}.tgz", checksum)
    directory = f"{base}/{name}"
    with tarfile.open(tarball, "r:gz") as tar:
        for item in tar:
            if not item.isfile() or item.name.endswith((".exe", ".map")):
                continue
            path = item.name.removeprefix("package/")
            if name == "pnpm" and path.endswith(".node"):
                continue
            data = tar.extractfile(item).read()
            executable = data.startswith(b"#!") or (
                bool(item.mode & 0o111)
                and not path.endswith((".node", ".so"))
                and ".so." not in Path(path).name
            )
            archive.write("x" if executable else "f", f"{directory}/{path}", data)
            if path == "package.json":
                info = json.loads(data)
                if info["name"] != name or info["version"] != version:
                    raise ValueError(f"Unexpected package identity for {name}")
                packages.append({"name": name, "version": version, "license": info.get("license"), "path": directory})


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
                binary = f"{name}-linux-{arch}"
                directory = f"{base}/node_modules/{binary}"
                file(directory + "/package.json", encode({"name": binary, "version": version, "license": "BSD-3-Clause"}))
                file(directory + "/bin/glibc/system.node", (native / "system.node").read_bytes())
            if name == "node-pty":
                prebuild = f"prebuilds/linux-{arch}/pty.node"
                file(f"{base}/{prebuild}", (directory / prebuild).read_bytes())
            if name == "sharp":
                libdir = f"{base}/node_modules"
                linux_package(archive, packages, libdir, f"@img/sharp-linux-{arch}", version, SHARP[arch][0])
                linux_package(archive, packages, libdir, f"@img/sharp-libvips-linux-{arch}", "1.3.4", SHARP[arch][1])
            if name == "@vscode/ripgrep":
                linux_package(archive, packages, f"{base}/node_modules", f"@vscode/ripgrep-linux-{arch}",
                              version, RIPGREP[arch])
        linux_package(archive, packages, "node_modules", "pnpm", "11.28.5",
                      "1ef4e447a68713656064f3f174c0f44719960a043a3fe2299169d08cf1dbf8ee")
        names = {p["name"] for p in packages}
        missing = {CLI, WEB, FLOCK, "node-pty", "sharp", "ws", "@vscode/ripgrep",
                   f"@vscode/ripgrep-linux-{arch}"} - names
        if missing or "node_modules/" + CLI + "/lib/bin.js" not in archive.entries:
            raise ValueError(f"Build the workspace before assembling the Host: {sorted(missing)}")
        file("packages.json", encode(packages))
        if abi == "x86_64":
            file("lib/legacy-links.so", (native / "legacy-links.so").read_bytes())
        file("documents.py", (Path(__file__).parent / "documents.py").read_bytes())
        launcher = (Path(__file__).parent / "dsh.sh").read_text(encoding="utf-8")
        archive.write("x", "bin/dsh-uncensored", launcher.encode())
        archive.link("bin/dsh", "dsh-uncensored")
        archive.link("bin/pnpm", "../node_modules/pnpm/bin/pnpm.mjs")
        archive.link("bin/pnpx", "../node_modules/pnpm/bin/pnpx.mjs")
        for wrapper_path, script in CLI_WRAPPERS.items():
            archive.write("x", wrapper_path, script.encode("utf-8"))
        archive.link("bin/neofetch", "fastfetch")
        file("interactive.fish", (Path(__file__).parent / "fish_directory.fish").read_bytes())
        file("share/fish/vendor_conf.d/dshu.fish", (Path(__file__).parent / "fish_prompt.fish").read_bytes())
        file("system_image.py", (Path(__file__).parent / "system_image.py").read_bytes())
        file("home_backup.py", (Path(__file__).parent / "home_backup.py").read_bytes())
        file("supervise.py", (Path(__file__).parent / "supervise.py").read_bytes())
        file("android.overlay.yml", (Path(__file__).parent / "android.overlay.yml").read_bytes())
        archive.write("x", "launch", (Path(__file__).parent / "fedora.sh").read_text(encoding="utf-8").encode())
    print(f"Packaged {len(packages)} Node dependencies")
