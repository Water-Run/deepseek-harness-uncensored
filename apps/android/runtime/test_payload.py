"""Keyless checks for Android extraction, prefix relocation and the offline archive worker."""

import contextlib
import hashlib
from io import BytesIO
import os
from pathlib import Path
import re
import stat
import struct
import tarfile
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch
import zipfile

from archive import Archive
import bootstrap
import documents
import fedora
import host
from native import check_elf
import proot
from prepare import verify_archive, verify_fedora, verify_nim
from sources import ANDROID, ABIS, MATERIAL_ICONS, PREFIX

SESSION_PREPARE = "/proot_distro/operations/session_prepare.py"


class PackagingTests(unittest.TestCase):
    def test_live_sessions_keep_hard_links_of_the_home_and_the_system_apart(self):
        sample = (b"def setup():\n"
                  b'    if IS_TERMUX and distro_type != "termux":\n'
                  b'        l2s_dir = dirfd.makedirs_at(root)\n'
                  b'        if l2s_dir is not None:\n'
                  b'            child_env["PROOT_L2S_DIR"] = l2s_dir\n')
        patched = compile(bootstrap.adapt("lib" + SESSION_PREPARE, sample), "session_prepare.py", "exec")
        launcher = (ANDROID / "runtime/fedora.sh").read_text()
        self.assertIn('export DSHU_HOME_LINKS="$HOME/.l2s"\nmkdir -p "$DSHU_HOME_LINKS"', launcher)
        for home_links, expected in (("/home/.l2s", "/home/.l2s:/system/.l2s"), ("", "/system/.l2s")):
            child_env = {}
            scope = {"IS_TERMUX": True, "distro_type": "fedora", "root": 3, "child_env": child_env, "os": os,
                     "dirfd": SimpleNamespace(makedirs_at=lambda root: "/system/.l2s")}
            exec(patched, scope)
            with patch.dict(os.environ, {"DSHU_HOME_LINKS": home_links}):
                scope["setup"]()
            self.assertEqual(expected, child_env["PROOT_L2S_DIR"])
        with self.assertRaises(ValueError):
            bootstrap.adapt("lib" + SESSION_PREPARE, sample.replace(b"= l2s_dir", b"= changed"))
        self.assertEqual(sample, bootstrap.adapt("lib/other.py", sample))

    def test_restored_systems_keep_file_times(self):
        sample = (b"def regular(fd, member):\n"
                  b"    if True:\n"
                  b"        try:\n"
                  b"            os.fchmod(fd, stat.S_IMODE(member.mode))\n"
                  b"        except OSError:\n"
                  b"            pass\n"
                  b"def link(fd, member, mode):\n"
                  b"    if True:\n"
                  b"        try:\n"
                  b"            os.fchmod(fd, mode)\n"
                  b"        except OSError:\n"
                  b"            pass\n")
        scope = {"os": os, "stat": stat}
        exec(bootstrap.adapt("lib/proot_distro/operations/restore.py", sample), scope)
        member = SimpleNamespace(mode=0o644, mtime=1_700_000_000)
        for restore in (lambda fd: scope["regular"](fd, member), lambda fd: scope["link"](fd, member, 0o644)):
            with tempfile.TemporaryFile() as output:
                restore(output.fileno())
                self.assertEqual(member.mtime, os.fstat(output.fileno()).st_mtime)

    def test_archives_keep_modes_links_and_hard_linked_contents(self):
        with tempfile.TemporaryDirectory() as scratch, contextlib.chdir(scratch):
            store = Path(scratch).resolve() / ".l2s"
            store.mkdir()
            record = store / ".l2s.build-1a2b0001"
            data = store / (record.name + ".0002")
            project = Path("项目")
            (project / "bin").mkdir(parents=True)
            script = project / "run.sh"
            script.write_bytes(b"#!/bin/sh\n")
            script.chmod(0o755)
            data.write_bytes(b"compiled")
            try:
                record.symlink_to(data)
                (project / "app").symlink_to(record)
                (project / "bin/run").symlink_to("../run.sh")
            except OSError as error:
                if getattr(error, "winerror", None) == 1314:
                    self.skipTest("Windows does not allow creating symlinks on this account")
                raise
            for suffix in ("zip", "tar", "tar.gz", "tar.xz"):
                documents.main("pack", "out." + suffix, project.name)
                documents.main("unpack", "out." + suffix, suffix)
                copy = Path(suffix) / project
                self.assertFalse((copy / "app").is_symlink())
                self.assertEqual(b"compiled", (copy / "app").read_bytes())
                self.assertEqual("../run.sh", os.readlink(copy / "bin/run"))
                if os.name == "posix":
                    self.assertEqual(0o755, (copy / "run.sh").stat().st_mode & 0o777)

    def test_archive_links_cannot_leave_the_destination(self):
        def pack(*links):
            data = BytesIO()
            with tarfile.open(fileobj=data, mode="w") as tar:
                for name, target in links:
                    entry = tarfile.TarInfo(name)
                    entry.type = tarfile.SYMTYPE
                    entry.linkname = target
                    tar.addfile(entry)
            return data.getvalue()

        with tempfile.TemporaryDirectory() as scratch, contextlib.chdir(scratch):
            try:
                Path("probe").symlink_to("target")
            except OSError:
                self.skipTest("Windows does not allow creating symlinks on this account")
            for index, links in enumerate(([("a", "/etc/passwd")], [("a", "../outside")],
                                           [("x/up", ".."), ("y", "x/up/../outside")])):
                Path("bad.tar").write_bytes(pack(*links))
                with self.assertRaisesRegex(ValueError, "Unsafe link"):
                    documents.main("unpack", "bad.tar", str(index))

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
        self.assertIn("id: session-search-sqlite", overlay)
        self.assertIn("warmup: false", overlay)

    def test_runtime_scripts_compile_and_keep_unix_line_endings(self):
        runtime = ANDROID / "runtime"
        for name in ("supervise.py", "documents.py", "system_image.py", "home_backup.py"):
            source = (runtime / name).read_bytes()
            self.assertNotIn(b"\r\n", source, f"{name} must use LF line endings")
            compile(source, name, "exec")
        for name in ("fedora.sh", "dsh.sh", "fish_prompt.fish", "fish_directory.fish", "android.overlay.yml",
                     "proot-volumes.patch"):
            self.assertNotIn(b"\r\n", (runtime / name).read_bytes(), f"{name} must use LF line endings")
        launcher = (runtime / "dsh.sh").read_text(encoding="utf-8")
        self.assertIn("--max-old-space-size=1024", launcher)
        self.assertIn("--max-old-space-size=2048", launcher)
        self.assertIn("MemTotal:", launcher)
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
            self.assertTrue({"python", "proot-distro", "termux-exec", *proot.LIBRARIES} <= names)
            # Termux deletes superseded packages. PRoot is built from its tagged source instead.
            self.assertNotIn("proot", names)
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
