"""Interrupted activation, invalid archives and data preservation for Android Fedora images."""

from io import BytesIO
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
import zipfile
from unittest.mock import patch

import system_image as images


class Images(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.archive = self.directory / "backup.tar.zst"
        self.image = self.directory / "test.dshu"
        self.target = "fedora-45-aarch64"

    def test_truncated_wrong_architecture_and_changed_payloads_are_rejected(self):
        self.archive.write_bytes(b"known contents")
        images.write_image(self.archive, self.image, self.target)
        data = self.image.read_bytes()
        restored = self.directory / "restored.zst"
        images.read_image(self.image, restored, self.target)
        self.assertEqual(restored.read_bytes(), self.archive.read_bytes())
        for index, (content, target) in enumerate((
            (b"broken", self.target), (images.MAGIC + b"\0", self.target), (data[:-1], self.target),
            (data[:-1] + b"X", self.target), (data, "fedora-45-x86_64"),
        )):
            self.image.write_bytes(content)
            with self.assertRaises(ValueError):
                images.read_image(self.image, self.directory / str(index), target)

    def test_failure_before_activation_keeps_the_previous_system_and_home(self):
        projects = self.directory / "home"
        projects.mkdir()
        (projects / "notes").write_text("unchanged")
        systems = self.directory / "systems"
        systems.mkdir()
        current = systems / ("system-" + "a" * 32)
        current.mkdir()
        images.commit(systems, current)
        with self.assertRaises(OSError), images.new_generation(systems) as stage:
            self.assertEqual((stage / ".dshu-installing").read_text().strip(), stage.name)
            with patch.object(images.os, "replace", side_effect=OSError("interrupted")):
                images.commit(systems, stage)
        self.assertFalse(stage.exists())
        self.assertEqual(list(systems.glob(".current-*")), [])
        self.assertEqual(images.selected(systems), current)
        self.assertEqual((projects / "notes").read_text(), "unchanged")
        with self.assertRaises(ValueError):
            images.generation(systems, "../home")

    def test_install_marker_is_removed_only_after_verification_and_before_activation(self):
        systems = self.directory / "systems"

        def verify(stage, scratch, check_bundled=False):
            self.assertEqual(scratch, self.directory)
            self.assertTrue(check_bundled)
            self.assertEqual((stage / ".dshu-installing").read_text().strip(), stage.name)
            self.assertFalse((stage / "revision").exists())

        commit = images.commit

        def activate(parent, stage):
            self.assertEqual(images.installed_revision(stage), "fresh")
            self.assertFalse((stage / ".dshu-installing").exists())
            commit(parent, stage)

        with patch.object(images, "distro"), patch.object(images, "provision"), \
                patch.object(images, "verify", side_effect=verify), patch.object(images, "commit", side_effect=activate):
            images.manage(systems, self.directory, "prepare", self.target, "fresh")
        active = images.selected(systems)
        self.assertEqual(images.installed_revision(active), "fresh")

    def test_same_revision_keeps_packages_and_old_system_survives_successful_switch(self):
        systems = self.directory / "systems"
        systems.mkdir()
        active = systems / ("system-" + "1" * 32)
        active.mkdir()
        (active / "revision").write_text("revision")
        shell = active / "containers" / images.CONTAINER / "rootfs/usr/bin/fish"
        shell.parent.mkdir(parents=True)
        shell.touch()
        (active / "package").write_text("keep")
        images.commit(systems, active)
        with patch.object(images, "distro") as distro:
            images.manage(systems, self.directory, "prepare", self.target, "revision")
            distro.assert_not_called()
        with images.new_generation(systems) as next_system:
            images.commit(systems, next_system)
        self.assertEqual(images.selected(systems), next_system)
        self.assertEqual((active / "package").read_text(), "keep")
        images.commit(systems, active)
        self.assertEqual(images.selected(systems), active)

    def test_missing_or_corrupt_selector_needs_explicit_recovery(self):
        systems = self.directory / "systems"
        active = systems / ("system-" + "2" * 32)
        active.mkdir(parents=True)
        (active / "revision").write_text("existing")
        with self.assertRaisesRegex(ValueError, "Select a saved system"):
            images.manage(systems, self.directory, "prepare", self.target, "revision")
        (systems / "current").write_text("../wrong")
        with self.assertRaises(ValueError):
            images.manage(systems, self.directory, "prepare", self.target, "revision")
        with patch.object(images, "verify") as verify:
            images.manage(systems, self.directory, "rollback", self.target, "revision", active.name)
        verify.assert_called_once_with(active, self.directory)
        self.assertEqual(images.selected(systems), active)

    def test_failed_system_update_does_not_replace_an_installed_environment(self):
        systems = self.directory / "systems"
        active = systems / ("system-" + "3" * 32)
        active.mkdir(parents=True)
        (active / "revision").write_text("previous")
        (active / "package").write_text("keep")
        images.commit(systems, active)
        with patch.object(images, "archive_to"), patch.object(images, "validate_archive"), \
                patch.object(images, "distro"), patch.object(images, "provision", side_effect=OSError("failed")):
            with self.assertRaisesRegex(OSError, "failed"):
                images.manage(systems, self.directory, "prepare", self.target, "new")
        self.assertEqual(images.selected(systems), active)
        self.assertEqual((active / "package").read_text(), "keep")
        self.assertEqual(list(systems.glob("system-*")), [active])

    def test_only_the_affected_arm_base_uses_generic_cpu_dispatch_during_offline_install(self):
        for arch, version, needs_compat in (
            ("aarch64", "4.0.3", True), ("x86_64", "4.0.3", False), ("aarch64", "4.0.4", False),
        ):
            with self.subTest(arch=arch, version=version):
                folder = self.directory / (arch + "-" + version)
                library = folder / "containers" / images.CONTAINER / "rootfs/usr/lib64"
                library.mkdir(parents=True)
                (library / ("libcrypto.so." + version)).touch()
                with zipfile.ZipFile(folder / "packages.zip", "w") as rpms:
                    rpms.writestr("test.rpm", b"test")
                with patch.object(images, "distro") as distro:
                    images.provision(folder, folder, "fedora-45-" + arch)
                    images.verify(folder, folder)
                install, verify = [call.args for call in distro.call_args_list]
                self.assertIn("--setopt=localpkg_gpgcheck=1", install)
                self.assertIn("--setopt=tsflags=nodocs,nocaps", install)
                self.assertIn("--disablerepo=*", install)
                self.assertEqual("OPENSSL_armcap=0" in install, needs_compat)
                self.assertNotIn("OPENSSL_armcap=0", verify)
                self.assertIn("import ssl", verify[-1])

    def test_legacy_sysusers_replacement_is_scoped_to_offline_installation(self):
        for legacy in (False, True):
            stage = self.directory / str(legacy)
            stage.mkdir()
            with zipfile.ZipFile(stage / "packages.zip", "w") as archive:
                archive.writestr("sample.rpm", b"signed package")
            with patch.dict(os.environ, PROOT_NO_SECCOMP="1" if legacy else ""), patch.object(images, "distro") as distro:
                images.provision(stage, stage, "fedora-45-x86_64")
                images.verify(stage, stage)
            install, verify = [call.args for call in distro.call_args_list]
            replacement = str(stage / "containers" / images.CONTAINER / "rootfs/usr/lib/rpm/sysusers.sh") + ":/usr/bin/systemd-sysusers"
            self.assertEqual(replacement in install, legacy)
            self.assertIn("--setopt=localpkg_gpgcheck=1", install)
            self.assertNotIn(replacement, verify)

    def test_failed_cleanup_preserves_the_stage_marker_for_the_next_launch(self):
        systems = self.directory / "systems"
        systems.mkdir()
        with patch.dict(os.environ, TERMUX__APP_PACKAGE_NAME="com.dshuai"), \
                patch.dict("sys.modules", {"proot_distro.dirfd": unittest.mock.Mock(remove_tree=lambda path: False)}):
            with self.assertRaisesRegex(OSError, "incomplete system"), images.new_generation(systems) as stage:
                (stage / ".dshu-installing").unlink()
            self.assertEqual((stage / ".dshu-installing").read_text().strip(), stage.name)
        with self.assertRaises(ValueError):
            images.discard_stage(systems)

    def test_recovery_across_package_updates_keeps_the_verified_system_on_restart(self):
        systems = self.directory / "systems"
        active = systems / ("system-" + "1" * 32)
        backup = systems / ("system-" + "2" * 32)
        for folder in (active, backup):
            fish = folder / "containers" / images.CONTAINER / "rootfs/usr/bin/fish"
            fish.parent.mkdir(parents=True)
            fish.touch()
            (folder / "revision").write_text("old")
            (folder / "custom").write_text(folder.name)
        images.commit(systems, active)
        for action, selected in [("resume", active), ("rollback", backup)]:
            with self.subTest(action=action):
                with patch.object(images, "verify", side_effect=OSError("not usable")):
                    with self.assertRaisesRegex(OSError, "not usable"):
                        images.manage(systems, self.directory, action, self.target, "new", selected.name)
                self.assertEqual(images.selected(systems), active)
                self.assertEqual(images.installed_revision(selected), "old")
                with patch.object(images, "verify"), patch.object(images.os, "replace", side_effect=OSError("full")):
                    with self.assertRaisesRegex(OSError, "full"):
                        images.manage(systems, self.directory, action, self.target, "new", selected.name)
                self.assertEqual(images.selected(systems), active)
                self.assertEqual(images.installed_revision(selected), "old")
                self.assertEqual(list(selected.glob(".revision-*")), [])
                with patch.object(images, "verify") as verify, patch.object(images, "archive_to") as archive:
                    images.manage(systems, self.directory, action, self.target, "new", selected.name)
                    images.manage(systems, self.directory, "prepare", self.target, "new")
                    verify.assert_called_once_with(selected, self.directory)
                    archive.assert_not_called()
                self.assertEqual(images.selected(systems), selected)
                self.assertEqual(images.installed_revision(selected), "new")
                self.assertEqual((selected / "custom").read_text(), selected.name)
        with self.assertRaisesRegex(ValueError, "selection changed"):
            images.manage(systems, self.directory, "resume", self.target, "new", active.name)
        with self.assertRaisesRegex(ValueError, "No update pending"):
            images.manage(systems, self.directory, "resume", self.target, "new", backup.name)
        (active / "revision").unlink()
        with self.assertRaisesRegex(ValueError, "Incomplete installation"):
            images.manage(systems, self.directory, "rollback", self.target, "new", active.name)
        self.assertEqual(images.selected(systems), backup)

    def test_restore_rejects_traversal_extra_containers_special_files_and_oversize(self):
        tree = images.CONTAINER + "/rootfs"
        for name, kind, space in [
            ("../home", tarfile.REGTYPE, 2**30),
            ("another/rootfs", tarfile.DIRTYPE, 2**30),
            (tree + "/dev/device", tarfile.CHRTYPE, 2**30),
            (tree + "/escape", tarfile.LNKTYPE, 2**30),
            (tree + "/normal", tarfile.REGTYPE, images.RESERVE),
            (tree + "/normal", tarfile.REGTYPE, 2**30),
        ]:
            with tarfile.open(self.archive, "w") as tar:
                root = tarfile.TarInfo(tree)
                root.type = tarfile.DIRTYPE
                tar.addfile(root)
                entry = tarfile.TarInfo(name)
                entry.type = kind
                if kind == tarfile.LNKTYPE:
                    entry.linkname = "../home"
                tar.addfile(entry, BytesIO())
            if name == tree + "/normal" and space > images.RESERVE:
                images.validate_archive(self.archive, space)
            else:
                with self.assertRaises((ValueError, OSError)):
                    images.validate_archive(self.archive, space)

    def test_install_nim_extracts_clean_archive_and_rejects_traversal(self):
        base = self.directory / "rootfs"
        base.mkdir()
        good = self.directory / "nim-good.tar.xz"
        with tarfile.open(good, "w:xz") as tar:
            info = tarfile.TarInfo("nim-2.4.4/bin/nim")
            data = b"#!/bin/sh\necho 2.4.4\n"
            info.size = len(data)
            info.mode = 0o755
            tar.addfile(info, BytesIO(data))
        images.install_nim(base, good)
        self.assertEqual((base / "usr/local/nim/bin/nim").read_bytes(), data)
        if os.name == "posix":
            self.assertTrue((base / "usr/local/bin/nim").is_symlink())
        bad = self.directory / "nim-bad.tar.xz"
        with tarfile.open(bad, "w:xz") as tar:
            info = tarfile.TarInfo("nim-2.4.4/../../escape")
            info.size = 1
            tar.addfile(info, BytesIO(b"x"))
        with self.assertRaisesRegex(ValueError, "Invalid Nim archive path"):
            images.install_nim(base, bad)
        # Failed replacement must keep the previously installed Nim untouched and leave no staging dir.
        self.assertEqual((base / "usr/local/nim/bin/nim").read_bytes(), data)
        self.assertEqual(list((base / "usr/local").glob(".nim-staging-*")), [])

    def test_provision_frees_scratch_archives_and_uses_non_strict_best_for_upgrades(self):
        stage = self.directory / "upgrade-stage"
        stage.mkdir()
        fastfetch = stage / "containers" / images.CONTAINER / "rootfs/usr/bin/fastfetch"
        fastfetch.parent.mkdir(parents=True)
        fastfetch.write_text("#!/bin/sh\n")
        (fastfetch.parent / "gdb.minimal").write_text("#!/bin/sh\n")
        pkg_zip = stage / "packages.zip"
        with zipfile.ZipFile(pkg_zip, "w") as archive:
            archive.writestr("sample.rpm", b"signed package")
        with patch.object(images, "distro") as distro:
            images.provision(stage, stage, "fedora-45-aarch64")
        install = distro.call_args.args
        self.assertIn("--setopt=best=False", install)
        self.assertIn("--setopt=localpkg_gpgcheck=1", install)
        self.assertFalse(pkg_zip.exists())
        self.assertFalse((stage / "rpms").exists())
        if os.name == "posix":
            self.assertTrue((stage / "containers" / images.CONTAINER / "rootfs/usr/local/bin/neofetch").is_symlink())
            self.assertTrue((stage / "containers" / images.CONTAINER / "rootfs/usr/local/bin/gdb").is_symlink())

    def test_verify_requires_bundled_tools_only_on_prepare_not_legacy_rollback(self):
        stage = self.directory / "verify-stage"
        stage.mkdir()
        with patch.object(images, "distro") as distro:
            images.verify(stage, stage, check_bundled=False)
            images.verify(stage, stage, check_bundled=True)
        core_script = distro.call_args_list[0].args[-1]
        full_script = distro.call_args_list[1].args[-1]
        self.assertNotIn("valkey-server", core_script)
        self.assertIn("valkey-server", full_script)
        self.assertIn("Intl.Segmenter", full_script)
        self.assertIn("fastfetch", full_script)
        self.assertIn("btop", full_script)
