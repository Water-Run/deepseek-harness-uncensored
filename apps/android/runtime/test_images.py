"""Interrupted activation, invalid archives and data preservation for Android Fedora images."""

from io import BytesIO
from pathlib import Path
import tarfile
import tempfile
import unittest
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
            (b"broken", self.target), (data[:-1], self.target),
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
            with patch.object(images.os, "replace", side_effect=OSError("interrupted")):
                images.commit(systems, stage)
        self.assertFalse(stage.exists())
        self.assertEqual(images.selected(systems), current)
        self.assertEqual((projects / "notes").read_text(), "unchanged")
        with self.assertRaises(ValueError):
            images.generation(systems, "../home")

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
