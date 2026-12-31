"""Download and verify the immutable inputs for the Android APK."""

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile

ANDROID = Path(__file__).resolve().parents[1]
ROOT = ANDROID.parents[1]
GENERATED = ANDROID / "generated"
CACHE = Path(os.environ.get("DSHU_ANDROID_CACHE", GENERATED / "cache")).resolve()
TERMUX = "e61a5bec9cb0a4b69476c35d08381a3ab94c6c4d"
MATERIAL = "93c333960aa897836ba3f215a19d0cb0de494db1"
ABIS = {"arm64-v8a": ("aarch64", "arm64", 183), "x86_64": ("x86_64", "x64", 62)}
PACKAGE = "com.dshuai"
PREFIX = f"/data/data/{PACKAGE}/files/usr"


def digest(path):
    with path.open("rb") as source:
        return hashlib.file_digest(source, "sha256").hexdigest()


def fetch(url, name, sha256):
    path = CACHE / name
    if not path.is_file():
        path.parent.mkdir(exist_ok=True, parents=True)
        temp = path.with_suffix(path.suffix + ".part")
        subprocess.run(["curl", "--proto", "=https", "-fLsS", "--retry", "3", "--max-time", "300",
                        "-o", str(temp), url], check=True)
        if digest(temp) != sha256:
            raise ValueError(f"Download checksum mismatch for {name}")
        temp.replace(path)
    elif digest(path) != sha256:
        raise ValueError(f"Cached checksum mismatch for {name}")
    return path


# MaterialFiles icons the app references as `R.drawable.ic_<name>`.
MATERIAL_ICONS = (
    "file_directory", "file_generic", "file_text", "file_image", "file_video", "file_audio", "file_pdf",
    "file_archive", "file_code", "more_vertical", "add", "close", "search", "save", "copy", "paste", "delete",
    "menu", "information", "check", "directory", "filter", "sort", "settings",
)


def common_sources():
    # Only the view needs to be subclassable for composition and cursor anchors.
    archive = fetch(f"https://codeload.github.com/termux/termux-app/zip/{TERMUX}", "termux.zip",
                    "185b54850c5302c790f269248384d0c4ae8aceafe1ae76571649f8de37485dc9")
    shared = GENERATED / "common"
    notices = shared / "assets" / "notices"
    notices.mkdir(exist_ok=True, parents=True)
    with zipfile.ZipFile(archive) as sources:
        for item in sources.infolist():
            relative = item.filename.removeprefix(f"termux-app-{TERMUX}/")
            if relative == "LICENSE.md":
                (notices / "Termux.txt").write_bytes(sources.read(item))
            if relative.startswith(("terminal-view/src/main/", "terminal-emulator/src/main/")) and not item.is_dir():
                target = GENERATED / "termux" / relative
                target.parent.mkdir(exist_ok=True, parents=True)
                data = sources.read(item)
                if relative.endswith("/com/termux/view/TerminalView.java"):
                    declaration = b"public final class TerminalView extends View"
                    if data.count(declaration) != 1:
                        raise ValueError("Unexpected Termux terminal view declaration")
                    data = data.replace(declaration, b"public class TerminalView extends View")
                if relative.endswith("/com/termux/terminal/TerminalSession.java"):
                    # The panel reports the end of a session in the app's language, with its own actions.
                    notice = b"mEmulator.append(bytesToWrite, bytesToWrite.length);"
                    if data.count(notice) != 1:
                        raise ValueError("Unexpected Termux session exit notice")
                    data = data.replace(notice, b"")
                target.write_bytes(data)
    shutil.copyfile(ROOT / "LICENSE", notices / "DSHU.txt")
    archive = fetch(f"https://codeload.github.com/zhanghai/MaterialFiles/zip/{MATERIAL}", "material.zip",
                    "6950278f257fd79fb693609ff5027fa612c0b12296bec674d7556adb1fdc02c6")
    with zipfile.ZipFile(archive) as sources:
        (notices / "MaterialFiles.txt").write_bytes(sources.read(f"MaterialFiles-{MATERIAL}/LICENSE"))
        icons = shared / "res" / "drawable"
        icons.mkdir(parents=True, exist_ok=True)
        for icon in MATERIAL_ICONS:
            candidates = [p for p in sources.namelist() if "/res/drawable/" in p and
                          re.fullmatch(icon + r"_icon(?:_white_24dp|_control_normal_24dp)?\.xml", Path(p).name)]
            data = sources.read(sorted(candidates)[0]).decode()
            data = re.sub(r'android:tint="[^"]+"', '', data)
            data = re.sub(r'android:fillColor="[^"]+"', 'android:fillColor="@android:color/white"', data)
            (icons / f"ic_{icon}.xml").write_text(data, encoding="utf-8", newline="\n")
    icons = shared / "res" / "drawable-nodpi"
    icons.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "apps/desktop/resources/icon-windows.png", icons / "dshu.png")
    grammars = ROOT / "packages/client/ui-primitives/node_modules/@shikijs/langs"
    shutil.copyfile(grammars / "LICENSE", notices / "Shiki.txt")
    syntax = shared / "assets" / "syntax"
    syntax.mkdir(exist_ok=True)
    for lang in ("typescript", "tsx", "javascript", "java", "python", "kotlin", "yaml", "html", "css",
                 "shellscript", "fish", "c", "cpp", "markdown", "json", "toml", "go", "rust", "lua",
                 "zig", "nim", "sql", "ruby", "php", "xml"):
        module = (grammars / "dist" / (lang + ".mjs")).read_text(encoding="utf-8")
        grammar = json.JSONDecoder().raw_decode(module.split("Object.freeze(JSON.parse(", 1)[1])[0]
        if not json.loads(grammar)["scopeName"]:
            raise ValueError(lang)
        (syntax / (lang + ".json")).write_text(grammar, encoding="utf-8", newline="\n")
