"""Checks for the package list updates, with small hand-written repository indexes."""

import unittest

import locks


def rpm(name, version, requires=(), provides=(), files=(), arch="aarch64"):
    """One index entry. Requirements and provides are `name`, or `name flags version-release`."""
    def entries(kind, items):
        rows = ""
        for item in items:
            word, *rest = [item] if item.startswith("(") else item.split()
            if rest:
                number, release = rest[1].split("-")
                word += f'" flags="{rest[0]}" epoch="0" ver="{number}" rel="{release}'
            rows += f'<rpm:entry name="{word}"/>'
        return f"<rpm:{kind}>{rows}</rpm:{kind}>"
    number, release = version.split("-")
    return (f'<package type="rpm"><name>{name}</name><arch>{arch}</arch>'
            f'<version epoch="0" ver="{number}" rel="{release}"/><checksum type="sha256">{name}{version}</checksum>'
            f'<location href="Packages/x/{name}-{version}.{arch}.rpm"/><format>'
            f"<rpm:sourcerpm>{name}-{version}.src.rpm</rpm:sourcerpm>"
            + entries("provides", (f"{name} EQ {version}", *provides)) + entries("requires", requires)
            + "".join(f"<file>{path}</file>" for path in files) + "</format></package>").encode()


class LockTests(unittest.TestCase):
    def test_versions_follow_rpm(self):
        for newer, older in (("1.10", "1.9"), ("1.0", "1.0~rc1"), ("1.0^git1", "1.0"), ("1.0.1", "1.0^git1"),
                             ("3.fc45", "2.fc45.1"), ("1.a", "1"), ("1.1", "1.a"), ("010.1", "9")):
            self.assertEqual((1, -1), (locks.compare(newer, older), locks.compare(older, newer)), (newer, older))
        self.assertEqual(0, locks.compare("1.02", "1.2"))
        self.assertLess(locks.order(("0", "9", "1"), ("1", "1", "1")), 0)

    def test_updates_bring_what_they_need(self):
        release = b"".join((
            rpm("libc", "1-1"),
            rpm("libc-common", "1-1", ["libc EQ 1-1"]),
            rpm("shell", "1-1", ["libc"], files=["/usr/bin/sh"]),
            rpm("gcc", "1-1", ["libc GE 1-1", "/bin/sh"]),
        ))
        updates = b"".join((
            rpm("libc", "1-2"),
            rpm("libc-common", "1-2", ["libc EQ 1-2"]),
            rpm("shell", "1-2", ["libc"], files=["/usr/bin/sh"]),
            rpm("gcc", "1-2", ["libc EQ 1-2", "libnew.so()(64bit)", "(docs if shell)", "/usr/share/unlisted"]),
            rpm("libnew", "1-1", provides=["libnew.so()(64bit)"]),
            rpm("gcc", "9-9", arch="i686"),
        ))
        repository = locks.Repository("aarch64", [release, updates])
        chosen = locks.resolve(repository, {"libc", "libc-common", "shell"}, {"gcc"})
        self.assertEqual({"gcc": "gcc-1-2.aarch64.rpm", "libc": "libc-1-2.aarch64.rpm",
                          "libc-common": "libc-common-1-2.aarch64.rpm", "libnew": "libnew-1-1.aarch64.rpm"},
                         {name: package.file for name, package in chosen.items()})

    def test_unresolved_choices_stop_the_update(self):
        choice = [rpm("tool", "1-1", ["editor"]), rpm("vi", "1-1", provides=["editor"]),
                  rpm("nano", "1-1", provides=["editor"])]
        with self.assertRaisesRegex(ValueError, "nano, vi"):
            locks.resolve(locks.Repository("aarch64", [b"".join(choice)]), set(), {"tool"})
        with self.assertRaisesRegex(ValueError, "Nothing provides"):
            locks.resolve(locks.Repository("aarch64", choice[:1]), set(), {"tool"})
        with self.assertRaisesRegex(ValueError, "No longer in Fedora: gone"):
            locks.resolve(locks.Repository("aarch64", choice), set(), {"gone"})

    def test_termux_rows_move_to_the_files_still_on_the_server(self):
        index = ("Package: bash\nArchitecture: aarch64\nFilename: pool/main/b/bash/bash_2_aarch64.deb\nSHA256: b2\n\n"
                 "Package: pip\nArchitecture: all\nFilename: pool/main/p/pip/pip_2_all.deb\nSHA256: p2\n")
        lock = ["b1  pool/main/b/bash/bash_1_aarch64.deb", "x1  pool/main/b/bash/bash_1_x86_64.deb",
                "p1  pool/main/p/pip/pip_1_all.deb"]
        self.assertEqual({"b2  pool/main/b/bash/bash_2_aarch64.deb", "p2  pool/main/p/pip/pip_2_all.deb"},
                         locks.termux_rows(lock, index))
        with self.assertRaisesRegex(ValueError, "zsh"):
            locks.termux_rows(lock + ["z1  pool/main/z/zsh/zsh_1_aarch64.deb"], index)


if __name__ == "__main__":
    unittest.main()
