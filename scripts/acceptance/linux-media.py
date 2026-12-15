"""Check desktop icons, title bar, clipboard paste and read_image in a final Debian package."""

import argparse
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import select
import signal
import subprocess
import tempfile
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from PIL import Image
from playwright.sync_api import sync_playwright


def model_endpoint(image, received):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            tools = {tool["function"]["name"] for tool in body.get("tools", [])}
            messages = body["messages"]
            after_tool = any(message["role"] == "tool" for message in messages)
            for message in messages:
                blocks = message.get("content")
                for block in blocks if isinstance(blocks, list) else []:
                    if block.get("type") == "image_url" and after_tool:
                        data_url = block["image_url"]["url"]
                        if data_url.startswith("data:image/") and ";base64," in data_url:
                            data = base64.b64decode(data_url.split(",", 1)[1], validate=True)
                            with Image.open(io.BytesIO(data)) as result:
                                received.append(result.size)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()

            def emit(delta, reason=None):
                chunk = {"id": "qa", "object": "chat.completion.chunk", "created": 1, "model": "qa-vision",
                         "choices": [{"index": 0, "delta": delta, "finish_reason": reason}]}
                self.wfile.write(("data: " + json.dumps(chunk) + "\n\n").encode())

            emit({"role": "assistant"})
            if "read_image" in tools and not after_tool:
                call = {"name": "read_image", "arguments": json.dumps({"file_path": str(image)})}
                emit({"tool_calls": [{"index": 0, "id": "qa-image", "type": "function", "function": call}]})
                emit({}, "tool_calls")
            else:
                emit({"content": "QA_IMAGE_DONE"})
                emit({}, "stop")
            self.wfile.write(b"data: [DONE]\n\n")

    return ThreadingHTTPServer(("127.0.0.1", 0), Handler)


def read_image(cli, image, env):
    sizes = []
    with model_endpoint(image, sizes) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            overlay = image.parent / "fixture.yml"
            overlay.write_text(f"""- id: llm-pi-ai
  config:
    providers:
      media-fixture:
        api: openai-completions
        baseURL: http://127.0.0.1:{server.server_port}/v1
        apiKeyEnv: QA_MEDIA_KEY
        models:
          - id: qa-vision
            input: [text, image]
- id: agent-default-model
  config:
    provider: media-fixture
    model: qa-vision
""", encoding="utf-8")
            run = subprocess.run([cli, "--profile", "headless", "--patch", overlay, "--json",
                                  "Read the supplied local image using read_image and reply QA_IMAGE_DONE."],
                                 cwd=image.parent, env=env, capture_output=True, text=True, timeout=120, check=True)
        finally:
            server.shutdown()
            worker.join()
    events = [json.loads(line) for line in run.stdout.splitlines()]
    calls = [e for e in events if e["type"] == "tool_call"]
    results = [e for e in events if e["type"] == "tool_result"]
    if ([e["tool"] for e in calls] != ["read_image"] or [e.get("status") for e in results] != ["completed"]
            or (96, 64) not in sizes or events[-1].get("text") != "QA_IMAGE_DONE"
            or events[-1].get("reason", {}).get("kind") != "completed"):
        raise RuntimeError("the packaged CLI did not return the fixture image to the model")
    return {"tool": "read_image", "receivedImage": [96, 64]}


def check_icons(root, app):
    name = "deepseek-harness-uncensored"
    desktop = root / "usr/share/applications" / (name + ".desktop")
    if f"Icon={name}" not in desktop.read_text(encoding="utf-8").splitlines():
        raise RuntimeError("the desktop entry does not reference the installed icon name")
    sizes = [16, 24, 32, 48, 64, 128, 256, 512]
    icons = [(root / "usr/share/icons/hicolor" / f"{size}x{size}/apps" / (name + ".png"), size) for size in sizes]
    for path, size in [*icons, (app / "resources/tray.png", 64)]:
        with Image.open(path) as image:
            image.load()
            if image.format != "PNG" or image.size != (size, size) or not image.getbbox():
                raise RuntimeError(f"invalid {size}px bitmap at {path}")
    return {"hicolor": sizes, "tray": 64}


def composer_page(context):
    for _ in range(120):
        for page in context.pages:
            welcome = page.get_by_role("dialog", name="DeepSeek Harness Uncensored", exact=True)
            enter = ("Start", "开始", "Enter DSHU", "直接进入")
            for label in (*enter, "Continue", "Skip", "Skip for now", "继续", "跳过"):
                scope = welcome if label in enter else page
                button = scope.get_by_role("button", name=label, exact=True).first
                if button.is_visible() and button.is_enabled():
                    button.click(timeout=10000)
                    if label in enter:
                        button.wait_for(state="hidden", timeout=15000)
                    break
            composer = page.locator('[data-composer-input][contenteditable="true"]').first
            if composer.is_visible() and not page.get_by_role("dialog").count():
                return page, composer
        time.sleep(0.5)
    raise RuntimeError("the packaged desktop did not open a composer")


def paste_image(executable, image, env, out):
    profile = image.parent.parent / "electron"
    with (out / "desktop.log").open("wb") as log:
        desktop = subprocess.Popen([executable, "--disable-gpu", "--ozone-platform=x11",
                                    "--remote-debugging-address=127.0.0.1", "--remote-debugging-port=0",
                                    "--user-data-dir=" + str(profile)], cwd=image.parent, env=env,
                                   stdout=log, stderr=log, start_new_session=True)
        clipboard = None
        try:
            port_file = profile / "DevToolsActivePort"
            for _ in range(200):
                if desktop.poll() is not None:
                    raise RuntimeError("desktop exited before opening its window")
                if port_file.exists() and port_file.read_text().splitlines():
                    break
                time.sleep(0.2)
            port = int(port_file.read_text().splitlines()[0])
            with sync_playwright() as playwright:
                browser = playwright.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
                page, composer = composer_page(browser.contexts[0])
                menu = page.locator('html[data-platform="linux"][data-windows-titlebar] [data-windows-menu]')
                menu.wait_for(state="visible", timeout=15000)
                if menu.get_by_role("menuitem").count() != 2:
                    raise RuntimeError("missing application or edit menu in the Linux title bar")
                composer.click()
                clipboard = subprocess.Popen(["xclip", "-selection", "clipboard", "-target", "image/png",
                                              "-i", "-quiet", image], env=env, stderr=log, stdout=log)
                for _ in range(50):
                    contents = subprocess.run(["xclip", "-selection", "clipboard", "-t", "image/png", "-o"],
                                              env=env, capture_output=True, timeout=3)
                    if clipboard.poll() is None and contents.returncode == 0 and contents.stdout == image.read_bytes():
                        break
                    time.sleep(0.1)
                else:
                    raise RuntimeError("private X clipboard did not return the fixture bytes")
                before = page.locator("[data-composer-card] img").count()
                page.keyboard.press("Control+v")
                page.wait_for_function("n => document.querySelectorAll('[data-composer-card] img').length === n + 1",
                                       arg=before, timeout=30000)
                if desktop.poll() is not None:
                    raise RuntimeError("desktop exited after paste")
                page.screenshot(path=out / "paste.png")
                return {"before": before, "after": before + 1}
        finally:
            if clipboard and clipboard.poll() is None:
                clipboard.terminate()
                clipboard.wait(timeout=10)
            if desktop.poll() is None:
                os.killpg(desktop.pid, signal.SIGTERM)
                desktop.wait(timeout=20)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("deb", type=Path)
    parser.add_argument("--results", type=Path, required=True)
    args = parser.parse_args()
    args.results.mkdir(parents=True, exist_ok=True)
    out = Path(tempfile.mkdtemp(prefix="media-", dir=args.results.resolve()))
    print(f"Media acceptance evidence: {out}", flush=True)
    with tempfile.TemporaryDirectory(prefix="dshu-media-") as directory:
        work = Path(directory)
        root = work / "debian-root"
        subprocess.run(["dpkg-deb", "-x", args.deb.resolve(), root], check=True)
        (app,) = (root / "opt").iterdir()
        workspace = work / "workspace"
        workspace.mkdir()
        image = workspace / "qa-image.png"
        Image.new("RGB", (96, 64), (10, 130, 220)).save(image)
        env = {k: os.environ[k] for k in ("PATH", "LANG") if k in os.environ}
        for key in ("HOME", "XDG_CONFIG_HOME", "XDG_CACHE_HOME", "XDG_DATA_HOME", "DSH_UNCENSORED_HOME"):
            dest = work / key.lower()
            dest.mkdir()
            env[key] = str(dest)
        env.update(DSH_HOME=env["DSH_UNCENSORED_HOME"], QA_MEDIA_KEY="local-fixture")
        with args.deb.open("rb") as package:
            digest = hashlib.file_digest(package, "sha256").hexdigest()
        result = {"deb": args.deb.name, "sha256": digest, "icons": check_icons(root, app),
                  "readImage": read_image(app / "resources/runtime/cli/bin/dsh-uncensored", image, env)}
        display = subprocess.Popen(["Xvfb", "-displayfd", "1", "-nolisten", "tcp", "-screen", "0", "1280x960x24"],
                                   stdout=subprocess.PIPE, text=True)
        try:
            if not select.select([display.stdout], [], [], 10)[0]:
                raise RuntimeError("private X server did not start")
            env["DISPLAY"] = ":" + str(int(display.stdout.readline()))
            result["clipboard"] = paste_image(app / "deepseek-harness-uncensored", image, env, out)
        finally:
            display.terminate()
            display.wait(timeout=10)
        (out / "result.json").write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
        print(json.dumps(result))


if __name__ == "__main__":
    main()
