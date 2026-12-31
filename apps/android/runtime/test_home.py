"""Personal data round trips and failed restores never modify the live home."""

from io import BytesIO
import gzip
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest.mock import patch

import home_backup as home


class Homes(unittest.TestCase):
    def setUp(self):
        scratch = tempfile.TemporaryDirectory()
        self.addCleanup(scratch.cleanup)
        # Windows readlink returns absolute targets in the extended-length namespace.
        self.root = Path("\\\\?\\" + scratch.name) if os.name == "nt" else Path(scratch.name)
        self.live = self.root / "home"
        (self.live / "work").mkdir(parents=True)
        self.note = self.live / "work" / "项目 notes.md"
        self.note.write_bytes(b"saved")
        self.archive = self.root / home.ARCHIVE

    def emulate(self, directory):
        directory.mkdir(parents=True, exist_ok=True)
        anchor = directory / ".l2s.session2026.120001"
        data = directory / (anchor.name + ".0002")
        data.write_bytes(b"saved session")
        try:
            anchor.symlink_to(data)
        except OSError as error:
            if getattr(error, "winerror", None) == 1314:
                self.skipTest("Windows does not allow creating symlinks on this account")
            raise
        return anchor, data

    def system(self):
        return self.root / "systems" / ("system-" + "a" * 32)

    def legacy(self):
        return self.emulate(self.system() / "containers" / "dshu-fedora-45" / "rootfs" / ".l2s")

    def test_the_store_of_the_home_is_backed_up_as_files_and_survives_swapping_homes(self):
        anchor, data = self.emulate(self.live / ".l2s")
        data.chmod(0o755)
        for name in ("app", "work/app"):
            (self.live / name).symlink_to(anchor)
        home.main(self.root, self.root, "home-migrate")
        self.assertTrue((self.live / "app").is_symlink())
        home.main(self.root, self.root, "home-export")
        with tarfile.open(self.archive) as tar:
            self.assertFalse(any(".l2s." in name for name in tar.getnames()))
            for name in ("home/app", "home/work/app"):
                self.assertEqual(tar.extractfile(name).read(), b"saved session")
                self.assertEqual(tar.getmember(name).mode, 0o755)

        def swap(directory, other):
            # The app exchanges both names in one Linux system call.
            aside = self.root / "aside"
            directory.rename(aside)
            other.rename(directory)
            aside.rename(other)

        with patch.object(home, "exchange", side_effect=swap):
            home.restore(self.live, self.archive)
            self.assertFalse((self.live / "app").is_symlink())
            saved = next(folder for folder in self.root.iterdir() if home.BACKUP.fullmatch(folder.name))
            home.main(self.root, self.root, "home-migrate")
            home.main(self.root, self.root, "home-recover", saved.name)
        self.assertTrue((self.live / "app").is_symlink())
        self.assertEqual((self.live / "app").read_bytes(), b"saved session")

    def test_old_links_are_migrated_for_the_live_home_and_saved_homes(self):
        anchor, data = self.legacy()
        saved = self.root / (".home-backup-" + "b" * 32)
        (saved / "work").mkdir(parents=True)
        names = [self.live / "session.log", saved / "work" / "attachment"]
        for name in names:
            name.symlink_to(anchor)
        with self.assertRaises(home.MissingContent):
            home.check_unused(self.root, self.system().name)
        with patch.object(home.os, "replace", side_effect=OSError("interrupted")):
            with self.assertRaisesRegex(OSError, "interrupted"):
                home.main(self.root, self.root, "home-migrate")
        self.assertTrue(names[0].is_symlink())
        self.assertEqual(list(self.live.glob(".dshu-unlink-*")), [])
        for _ in range(2):
            home.main(self.root, self.root, "home-migrate")
        home.check_unused(self.root, self.system().name)
        self.assertEqual(data.read_bytes(), b"saved session")
        data.write_bytes(b"unrelated")
        for name in names:
            self.assertFalse(name.is_symlink())
            self.assertEqual(name.read_bytes(), b"saved session")

    def test_portable_archive_inlines_legacy_and_adjacent_links_and_retains_normal_symlinks(self):
        central, _ = self.legacy()
        adjacent, _ = self.emulate(self.live / "work" / "tmp")
        (self.live / "old").symlink_to(central)
        for name in ("first", "second"):
            (self.live / name).symlink_to(adjacent)
        (self.live / "alias").symlink_to("first")
        home.save(self.live, self.archive)
        with tarfile.open(self.archive, "r:gz") as tar:
            self.assertFalse(any(".l2s." in n for n in tar.getnames()))
            self.assertTrue(tar.getmember("home/old").isfile())
            self.assertTrue(tar.getmember("home/alias").issym())
        restored = self.root / "restored"
        restored.mkdir()
        home.unpack(self.archive, restored, 2**30)
        for name in ("old", "first", "second", "alias"):
            self.assertEqual((restored / name).read_bytes(), b"saved session")
        self.assertTrue((self.live / "old").is_symlink())
        self.assertFalse((restored / "old").is_symlink())

    def test_missing_backing_and_unsafe_redirects_never_replace_an_existing_home(self):
        anchor, data = self.legacy()
        name = self.live / "state"
        name.symlink_to(anchor)
        data.unlink()
        with self.assertRaises(home.MissingContent):
            home.migrate(self.live)
        data.symlink_to(self.note)
        (self.live / "work/second").symlink_to(anchor)
        with self.assertRaisesRegex(home.DamagedFiles, "^2 state$"):
            home.save(self.live, self.archive)
        anchor.unlink()
        anchor.symlink_to(self.note)
        with self.assertRaises(home.MissingContent):
            home.migrate(self.live)
        self.assertTrue(name.is_symlink())
        self.assertEqual(self.note.read_bytes(), b"saved")

    def test_an_incomplete_saved_home_does_not_block_startup_or_permit_deleting_its_system(self):
        anchor, data = self.legacy()
        saved = self.root / (".home-backup-" + "c" * 32)
        (saved / "work").mkdir(parents=True)
        (saved / "session").symlink_to(anchor)
        data.unlink()
        home.main(self.root, self.root, "home-migrate")
        with self.assertRaises(home.MissingContent):
            home.main(self.root, self.root, "home-check", self.system().name)
        with patch.object(home, "exchange") as swap, self.assertRaises(home.MissingContent):
            home.main(self.root, self.root, "home-recover", saved.name)
        swap.assert_not_called()
        self.assertEqual(self.note.read_bytes(), b"saved")

    def test_a_backup_with_a_foreign_system_link_is_refused_before_switching(self):
        with tarfile.open(self.archive, "w:gz") as archive:
            for folder in ("home", "home/work"):
                entry = tarfile.TarInfo(folder)
                entry.type = tarfile.DIRTYPE
                archive.addfile(entry)
            link = tarfile.TarInfo("home/work/session")
            link.type = tarfile.SYMTYPE
            link.linkname = str(self.system() / "rootfs" / ".l2s" / ".l2s.lost0001")
            archive.addfile(link)
        with patch.object(home, "exchange") as swap:
            with self.assertRaises(home.MissingContent):
                home.restore(self.live, self.archive)
            swap.assert_not_called()
        self.assertEqual(self.note.read_bytes(), b"saved")

    def test_round_trip_preserves_hidden_files_modes_and_an_independent_old_home(self):
        state = self.live / ".dsh-uncensored"
        state.mkdir()
        (state / "session.jsonl").write_bytes(b"session")
        script = self.live / "script"
        script.write_bytes(b"#!/bin/sh")
        script.chmod(0o700)
        if os.name == "posix":
            (self.live / "link").symlink_to("script")
        home.main(self.root, self.root, "home-export")
        self.note.write_bytes(b"current")
        (state / "session.jsonl").write_bytes(b"later")
        with patch.object(home, "exchange", side_effect=OSError("exchange unavailable")):
            with self.assertRaisesRegex(OSError, "exchange unavailable"):
                home.main(self.root, self.root, "home-import")
        prepared, = self.root.glob(".home-backup-*")
        self.assertEqual(self.note.read_bytes(), b"current")
        self.assertEqual((state / "session.jsonl").read_bytes(), b"later")
        self.assertEqual((prepared / "work" / self.note.name).read_bytes(), b"saved")
        self.assertEqual((prepared / ".dsh-uncensored/session.jsonl").read_bytes(), b"session")
        if os.name == "posix":
            self.assertTrue(os.access(prepared / "script", os.X_OK))
            self.assertEqual(os.readlink(prepared / "link"), "script")
        with self.assertRaises(ValueError):
            home.main(self.root, self.root, "home-recover", "../home")
        self.assertEqual(list(self.root.glob(".home-incoming-*")), [])

    def test_incomplete_inner_archive_never_reaches_the_home_exchange(self):
        (self.live / "work" / "tail.txt").write_bytes(b"later member")
        home.save(self.live, self.archive)
        valid = self.archive.read_bytes()
        content = gzip.decompress(valid)
        with tarfile.open(self.archive, "r:gz") as tar:
            last = tar.getmembers()[-1]
            last_end = tar.offset
        broken = {
            "missing gzip trailer": valid[:-8],
            "wrong gzip checksum": valid[:-8] + bytes(8),
            "interrupted between members": gzip.compress(content[:last.offset]),
            "no end blocks": gzip.compress(content[:last_end]),
            "one end block": gzip.compress(content[:last_end + tarfile.BLOCKSIZE]),
            "data after end": gzip.compress(content + b"unexpected"),
        }
        for label, data in broken.items():
            with self.subTest(label=label), patch.object(home, "exchange") as swap:
                self.archive.write_bytes(data)
                with self.assertRaises((ValueError, EOFError, OSError, tarfile.TarError)):
                    home.restore(self.live, self.archive)
                swap.assert_not_called()
                self.assertEqual(self.note.read_bytes(), b"saved")
                self.assertEqual(list(self.root.glob(".home-*")), [])

    def test_refuses_partial_backups_escaping_links_and_oversize(self):
        for name, kind, limit in [
            ("home/../outside", tarfile.REGTYPE, 2**30),
            ("/home/absolute", tarfile.REGTYPE, 2**30),
            ("home/work", tarfile.SYMTYPE, 2**30),
            ("home/.dsh-uncensored", tarfile.SYMTYPE, 2**30),
            ("home/tty", tarfile.CHRTYPE, 2**30),
            ("home/repeat", tarfile.LNKTYPE, 2**30),
            ("home/file", tarfile.REGTYPE, home.RESERVE),
            ("home/work/without-parent", tarfile.REGTYPE, 2**30),
        ]:
            with self.subTest(name=name):
                with tarfile.open(self.archive, "w:gz") as archive:
                    base = tarfile.TarInfo("home")
                    base.type = tarfile.DIRTYPE
                    archive.addfile(base)
                    entry = tarfile.TarInfo(name)
                    entry.type = kind
                    if entry.islnk() or entry.issym():
                        entry.linkname = "../outside"
                    archive.addfile(entry, BytesIO())
                with patch.object(home.shutil, "disk_usage") as usage, patch.object(home, "exchange") as swap:
                    usage.return_value.free = limit
                    with self.assertRaises((ValueError, OSError)):
                        home.restore(self.live, self.archive)
                    swap.assert_not_called()
                self.assertEqual(self.note.read_bytes(), b"saved")
                self.assertFalse((self.root / "outside").exists())
                self.assertEqual(list(self.root.glob(".home-*")), [])

    def test_does_not_write_through_a_symlink_in_an_archive(self):
        with tarfile.open(self.archive, "w:gz") as archive:
            for folder in ("home", "home/work"):
                entry = tarfile.TarInfo(folder)
                entry.type = tarfile.DIRTYPE
                archive.addfile(entry)
            link = tarfile.TarInfo("home/work/link")
            link.type = tarfile.SYMTYPE
            link.linkname = os.fspath(self.root)
            archive.addfile(link)
            archive.addfile(tarfile.TarInfo("home/work/link/outside"), BytesIO())
        with self.assertRaisesRegex(ValueError, "parent"):
            home.restore(self.live, self.archive)
        self.assertFalse((self.root / "outside").exists())
        self.assertEqual(self.note.read_bytes(), b"saved")
