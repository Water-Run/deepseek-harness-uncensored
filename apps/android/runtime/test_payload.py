"""Keyless checks for Android extraction, prefix relocation and the offline archive worker."""

import hashlib
from io import BytesIO
import os
from pathlib import Path
import re
import struct
import tarfile
import tempfile
import unittest
import zipfile

from archive import Archive
import bootstrap
import documents
import fedora
import host
from native import check_elf
from prepare import verify_archive, verify_fedora, verify_nim
from sources import ANDROID, ABIS, MATERIAL_ICONS, PREFIX


class PackagingTests(unittest.TestCase):
    def test_only_live_sessions_put_emulated_links_beside_the_source(self):
        sample = (b"def setup():\n"
                  b'    if IS_TERMUX and distro_type != "termux":\n'
                  b'        l2s_dir = dirfd.makedirs_at(root)\n'
                  b'        child_env["PROOT_L2S_DIR"] = l2s_dir\n')
        patched = bootstrap.local_backing(sample)
        compile(patched, "session_prepare.py", "exec")
        self.assertIn(b'child_env.pop("PROOT_L2S_DIR", None)', patched)
        self.assertIn(b'elif IS_TERMUX and distro_type != "termux":', patched)
        self.assertIn("export DSHU_LOCAL_LINKS=1", (ANDROID / "runtime/fedora.sh").read_text())
        with self.assertRaises(ValueError):
            bootstrap.local_backing(sample.replace(b"dirfd.", b"changed."))

    def test_every_referenced_drawable_is_committed_or_generated(self):
        main = ANDROID / "app/src/main"
        code = "\n".join(path.read_text(encoding="utf-8") for path in (main / "java").rglob("*.kt"))
        referenced = set(re.findall(r"\bR\.drawable\.(\w+)", code))
        committed = {path.stem for path in (main / "res").glob("drawable*/*")}
        generated = {f"ic_{name}" for name in MATERIAL_ICONS} | {"dshu"}
        self.assertIn("ic_information", referenced)
        self.assertEqual(set(), referenced - committed - generated)

    def test_fedora_launcher_shadows_unreadable_sysfs_and_host_ships_cli_wrappers(self):
        launcher = (ANDROID / "runtime/fedora.sh").read_text(encoding="utf-8")
        self.assertIn("dshu-sys-empty", launcher)
        self.assertIn("/sys/class/hwmon", launcher)
        self.assertIn("/sys/class/thermal", launcher)
        self.assertIn("/sys/devices/system/cpu:/sys/devices/system/cpu", launcher)
        self.assertIn('set -- "TZ=$TZ" "$@"', launcher)
        self.assertEqual(set(host.CLI_WRAPPERS), {"bin/fastfetch", "bin/btop", "bin/python", "bin/vim"})
        self.assertIn("--logo-type small --logo-position top", host.CLI_WRAPPERS["bin/fastfetch"])
        self.assertIn("check_temp = False", host.CLI_WRAPPERS["bin/btop"])
        self.assertIn("-p 1", host.CLI_WRAPPERS["bin/btop"])
        self.assertIn("/usr/bin/python3", host.CLI_WRAPPERS["bin/python"])
        self.assertIn("/usr/bin/nvim", host.CLI_WRAPPERS["bin/vim"])

    def test_ripgrep_linux_package_preserves_executable_bit_and_host_gate_requires_it(self):
        import archive
        from unittest.mock import patch
        self.assertEqual(set(host.RIPGREP), {"arm64", "x64"})
        for digest in host.RIPGREP.values():
            self.assertRegex(digest, r"^[0-9a-f]{64}$")

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            tgz = root / "ripgrep-linux-arm64.tgz"
            with tarfile.open(tgz, "w:gz") as tar:
                def add(name, payload, mode):
                    info = tarfile.TarInfo(name)
                    info.size = len(payload)
                    info.mode = mode
                    tar.addfile(info, BytesIO(payload))
                add("package/package.json", b'{"name":"@vscode/ripgrep-linux-arm64","version":"1.18.0","license":"MIT"}', 0o644)
                add("package/bin/rg", b"ELF-placeholder", 0o755)
                add("package/lib/addon.node", b"node-placeholder", 0o755)
            with patch.object(archive, "GENERATED", root), patch.object(host, "fetch", return_value=tgz):
                packages = []
                with Archive("arm64-v8a", "host") as out:
                    host.linux_package(out, packages, "store/1/node_modules/@vscode/ripgrep/node_modules",
                                       "@vscode/ripgrep-linux-arm64", "1.18.0", "0" * 64)
                    for required in ("node_modules/@deepseek-ai/dsh/lib/bin.js", "packages.json", "documents.py",
                                     "system_image.py", "home_backup.py", "supervise.py", "android.overlay.yml",
                                     "bin/dsh", "bin/dsh-uncensored", "bin/pnpm"):
                        out.write("f", required, b"ok")
                with zipfile.ZipFile(out.path) as payload:
                    names = set(payload.namelist())
                    self.assertIn("x/store/1/node_modules/@vscode/ripgrep/node_modules/@vscode/ripgrep-linux-arm64/bin/rg", names)
                    self.assertIn("f/store/1/node_modules/@vscode/ripgrep/node_modules/@vscode/ripgrep-linux-arm64/lib/addon.node", names)
                verify_archive(out.path, "arm64-v8a")

                with Archive("arm64-v8a", "host") as missing_rg:
                    for required in ("node_modules/@deepseek-ai/dsh/lib/bin.js", "packages.json", "documents.py",
                                     "system_image.py", "home_backup.py", "supervise.py", "android.overlay.yml",
                                     "bin/dsh", "bin/dsh-uncensored", "bin/pnpm"):
                        missing_rg.write("f", required, b"ok")
                    missing_rg.write("f", "store/1/node_modules/@vscode/ripgrep/node_modules/@vscode/ripgrep-linux-arm64/bin/rg", b"non-exec")
                with self.assertRaisesRegex(ValueError, "Incomplete Host: executable"):
                    verify_archive(missing_rg.path, "arm64-v8a")

    def test_prefix_relocation_never_changes_elf_size(self):
        old = b"#!/data/data/com.termux/files/usr/bin/bash\n\x00/data/user/0/com.termux/files/home"
        output = bootstrap.relocate(old)
        self.assertEqual(len(old), len(output))
        self.assertIn(PREFIX.encode(), output)
        self.assertNotIn(b"com.termux", output)

    def test_elf_both_abis_reject_foreign_and_unaligned_loads(self):
        for abi, (arch, _, machine) in ABIS.items():
            binary = bytearray(120)
            binary[:6] = b"\x7fELF\x02\x01"
            struct.pack_into("<H", binary, 18, machine)
            struct.pack_into("<Q", binary, 32, 64)
            struct.pack_into("<HH", binary, 54, 56, 1)
            struct.pack_into("<IIQQQQQQ", binary, 64, 1, 5, 0, 0, 0, 120, 120, 16384)
            check_elf(abi, arch, binary)
            with self.assertRaisesRegex(ValueError, "CPU"):
                check_elf(next(other for other in ABIS if other != abi), arch, binary)
            struct.pack_into("<Q", binary, 112, 4096)
            with self.assertRaisesRegex(ValueError, "16 KiB"):
                check_elf(abi, arch, binary)

    def test_android_protection_must_not_round_up_over_writable_data(self):
        for abi, (arch, _, machine) in ABIS.items():
            binary = bytearray(176)
            binary[:6] = b"\x7fELF\x02\x01"
            struct.pack_into("<H", binary, 18, machine)
            struct.pack_into("<Q", binary, 32, 64)
            struct.pack_into("<HH", binary, 54, 56, 2)
            struct.pack_into("<IIQQQQQQ", binary, 64, 1, 6, 0, 0, 0, 176, 24576, 16384)
            for protected in (16384, 24576, 4096):
                struct.pack_into("<IIQQQQQQ", binary, 120, 0x6474E552, 4, 0, 0, 0, 128, protected, 1)
                if protected == 4096:
                    with self.assertRaisesRegex(ValueError, "GNU_RELRO"):
                        check_elf(abi, arch, binary)
                else:
                    check_elf(abi, arch, binary)

    def test_android_overlay_disables_browser_network_pause_for_loopback_host(self):
        overlay = (ANDROID / "runtime/android.overlay.yml").read_text(encoding="utf-8")
        self.assertIn("id: connection", overlay)
        self.assertIn("trustedHosts: !!js ctx.webStartup.trustedHosts", overlay)
        self.assertIn("followBrowserNetwork: false", overlay)
        self.assertIn("id: workspace-controller", overlay)
        self.assertIn('documentsDirectory: !!js "process.env.HOME ? `${process.env.HOME}/work` : undefined"', overlay)

    def test_runtime_scripts_compile_and_keep_unix_line_endings(self):
        runtime = ANDROID / "runtime"
        for name in ("supervise.py", "documents.py", "system_image.py", "home_backup.py"):
            source = (runtime / name).read_bytes()
            self.assertNotIn(b"\r\n", source, f"{name} must use LF line endings")
            compile(source, name, "exec")
        for name in ("fedora.sh", "dsh.sh", "fish_prompt.fish", "android.overlay.yml"):
            self.assertNotIn(b"\r\n", (runtime / name).read_bytes(), f"{name} must use LF line endings")
        for wrapper, script in host.CLI_WRAPPERS.items():
            self.assertNotIn("\r\n", script, f"{wrapper} must use LF line endings")
            self.assertTrue(script.startswith("#!/bin/sh\n"), f"{wrapper} must start with #!/bin/sh")

    def test_lock_contains_both_toolchains_without_external_paths(self):
        rows = (ANDROID / "runtime/termux.lock").read_text().splitlines()
        self.assertEqual(rows, sorted(set(rows), key=lambda row: row.split()[1]))
        for line in rows:
            digest, filename = line.split()
            self.assertRegex(digest, r"^[0-9a-f]{64}$")
            self.assertTrue(filename.startswith("pool/main/") and ".." not in filename)
        for arch, _, _ in ABIS.values():
            selected = [row for row in rows if row.endswith((f"_{arch}.deb", "_all.deb"))]
            names = {row.split("/")[-2] for row in selected}
            self.assertTrue({"python", "proot", "proot-distro", "termux-exec"} <= names)
            self.assertFalse({"nodejs-lts", "libvips", "fish", "git", "openssh"} & names)
            packages = list(fedora.packages(arch))
            self.assertEqual(len(packages), len(set(name for name, _, _ in packages)))
            for filename, checksum, _ in packages:
                self.assertRegex(checksum, r"^[0-9a-f]{64}$")
                self.assertTrue(filename.endswith((f".{arch}.rpm", ".noarch.rpm")))
            names = {name.rsplit("-", 2)[0] for name, _, _ in packages}
            self.assertTrue({"fish", "nodejs24", "nodejs24-full-i18n", "nodejs24-npm", "git-core", "python3-pip", "python3-devel",
                             "openssh-clients", "ripgrep", "jq", "fd-find", "tmux", "sqlite", "sqlite-devel",
                             "valkey", "postgresql", "mariadb", "fastfetch", "btop", "neovim", "bat", "fzf",
                             "zoxide", "eza", "git-delta", "lazygit", "just", "yq", "uv", "ruff", "ruby",
                             "lua", "luajit", "gcc", "gcc-c++", "make", "cmake", "ninja-build", "ccache",
                             "patch", "gdb-minimal", "zig", "zig-libs", "rust", "cargo", "golang"} <= names)

    def test_fedora_checks_the_pinned_architecture_and_payload(self):
        from unittest.mock import patch
        image = b"Test OCI image"
        checksum = hashlib.sha256(image).hexdigest()
        with patch.dict(fedora.SUMS, {"aarch64": checksum}):
            verify_fedora("arm64-v8a", BytesIO(image), checksum.encode())
            for abi, data, claimed in [("x86_64", image, checksum), ("arm64-v8a", b"modified", checksum),
                                       ("arm64-v8a", image, "0" * 64)]:
                with self.assertRaisesRegex(ValueError, "Fedora image checksum"):
                    verify_fedora(abi, BytesIO(data), claimed.encode())
        with patch.dict(fedora.NIM_SUMS, {"aarch64": checksum}):
            verify_nim("arm64-v8a", BytesIO(image), checksum.encode())
            for abi, data, claimed in [("x86_64", image, checksum), ("arm64-v8a", b"modified", checksum),
                                       ("arm64-v8a", image, "0" * 64)]:
                with self.assertRaisesRegex(ValueError, "Nim archive checksum"):
                    verify_nim(abi, BytesIO(data), claimed.encode())

    def test_archive_rejects_link_escape_duplicate_and_absolute_paths(self):
        import archive
        from unittest.mock import patch
        with tempfile.TemporaryDirectory() as tmp, patch.object(archive, "GENERATED", Path(tmp)):
            with Archive("arm64-v8a", "sample") as output:
                for path in ["../bad", "/absolute", "a//b", ".", "a/../name"]:
                    with self.assertRaises(ValueError):
                        output.write("f", path, b"")
                with self.assertRaises(ValueError):
                    output.link("bin/other", "../../outside")
                output.write("x", "bin/editor", b"test")
                with self.assertRaises(ValueError):
                    output.write("f", "bin/editor", b"bad")
                output.link("bin/vi", "editor")
            self.assertEqual(output.path.with_suffix(".sha256").read_text().split(),
                             [hashlib.sha256(output.path.read_bytes()).hexdigest(), "10"])


class ArchiveTests(unittest.TestCase):
    def setUp(self):
        scope = tempfile.TemporaryDirectory()
        self.addCleanup(scope.cleanup)
        old = os.getcwd()
        self.addCleanup(os.chdir, old)
        os.chdir(scope.name)

    def test_round_trip_all_archive_formats(self):
        Path("test dir").mkdir()
        Path("test dir/示例.txt").write_bytes(b"payload")
        for suffix in ["zip", "tar", "tar.gz", "tar.xz"]:
            name = "sample." + suffix
            documents.main("pack", name, "test dir")
            documents.main("unpack", name, suffix)
            self.assertEqual(Path(suffix, "test dir/示例.txt").read_bytes(), b"payload")
            with self.assertRaises(FileExistsError):
                documents.main("unpack", name, suffix)

    def test_malformed_zip_and_tar_do_not_escape(self):
        with zipfile.ZipFile("bad.zip", "w") as item:
            item.writestr("../unexpected", b"content")
        with self.assertRaises(ValueError):
            documents.main("unpack", "bad.zip", "zip")
        with tarfile.open("bad.tar", "w") as item:
            link = tarfile.TarInfo("link")
            link.type = tarfile.SYMTYPE
            link.linkname = "../"
            item.addfile(link)
            file = tarfile.TarInfo("link/unexpected")
            file.size = 1
            item.addfile(file, BytesIO(b"x"))
        with self.assertRaises(ValueError):
            documents.main("unpack", "bad.tar", "tar")
        self.assertFalse(Path("unexpected").exists())
