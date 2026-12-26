"""Personal data round trips and failed restores never modify the live home."""

from io import BytesIO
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
        self.root = Path(scratch.name)
        self.live = self.root / "home"
        (self.live / "work").mkdir(parents=True)
        self.note = self.live / "work" / "项目 notes.md"
        self.note.write_bytes(b"saved")
        self.archive = self.root / home.ARCHIVE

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
