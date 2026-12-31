"""Bring the pinned Fedora and Termux packages up to date and prove that they still install together offline.

Without arguments this prints what would change. `--write` rewrites `fedora.lock` and `termux.lock`.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor
from functools import cmp_to_key
import gzip
from io import BytesIO
from itertools import zip_longest
import json
from pathlib import Path
import re
import sqlite3
import subprocess
import tarfile
import tempfile
from xml.etree import ElementTree

import fedora
from sources import ABIS, fetch

HERE = Path(__file__).parent
FEDORA = "https://dl.fedoraproject.org/pub/fedora/linux/"
TERMUX = "https://packages.termux.dev/apt/termux-main/dists/stable/main/binary-{}/Packages.gz"
SPACE = {"": "http://linux.duke.edu/metadata/common", "rpm": "http://linux.duke.edu/metadata/rpm"}
REPO = "{http://linux.duke.edu/metadata/repo}"
# The base image already merged these directories, while packages still name the old ones.
MERGED = re.compile(r"^(?:/usr)?/s?bin/|^/lib64/|^/lib/")


def get(url):
    return subprocess.run(["curl", "--proto", "=https", "-fLsS", "--retry", "3", "--max-time", "300", url],
                          check=True, stdout=subprocess.PIPE).stdout


def compare(left, right):
    """RPM's version order for one version or release string."""
    parts = [re.findall(r"[0-9]+|[a-zA-Z]+|~|\^", text) for text in (left, right)]
    for a, b in zip_longest(*parts):
        if a == b:
            continue
        for mark, order in (("~", -1), ("^", 1)):
            if mark in (a, b):
                # A tilde sorts before the end of the string. A caret sorts after it and before anything else.
                other = b if a == mark else a
                order = order if other is None or mark == "~" else -order
                return order if a == mark else -order
        if a is None or b is None:
            return -1 if a is None else 1
        if a.isdigit() != b.isdigit():
            return 1 if a.isdigit() else -1
        if a.isdigit():
            a, b = int(a), int(b)
        if a != b:
            return 1 if a > b else -1
    return 0


def order(left, right):
    """Compare (epoch, version, release). A missing release matches every release."""
    if int(left[0]) != int(right[0]):
        return 1 if int(left[0]) > int(right[0]) else -1
    return compare(left[1], right[1]) or (compare(left[2], right[2]) if left[2] and right[2] else 0)


newest = cmp_to_key(lambda left, right: order(left.version, right.version))


class Package:
    """One RPM from the repository index."""

    def __init__(self, data):
        item = ElementTree.fromstring(
            b'<metadata xmlns="%s" xmlns:rpm="%s">' % (SPACE[""].encode(), SPACE["rpm"].encode()) + data
            + b"</metadata>")[0]
        self.name = item.findtext("name", None, SPACE)
        self.checksum = item.findtext("checksum", None, SPACE)
        self.version = self.evr(item.find("version", SPACE))
        self.file = item.find("location", SPACE).get("href").rsplit("/", 1)[-1]
        form = item.find("format", SPACE)
        self.source = form.findtext("rpm:sourcerpm", None, SPACE).removesuffix(".src.rpm")
        self.provides = [self.entry(e) for e in form.iterfind("rpm:provides/rpm:entry", SPACE)]
        self.requires = [self.entry(e) for e in form.iterfind("rpm:requires/rpm:entry", SPACE)]
        self.files = {merged(e.text) for e in form.iterfind("file", SPACE)}

    @staticmethod
    def evr(node):
        return node.get("epoch") or "0", node.get("ver") or "", node.get("rel") or ""

    @classmethod
    def entry(cls, node):
        return node.get("name"), node.get("flags"), cls.evr(node)


def merged(path):
    return MERGED.sub(lambda match: "/usr/bin/" if "bin" in match[0] else "/usr" + match[0], path)


class Repository:
    """The release and update indexes of one CPU, parsed only where a package is needed."""

    def __init__(self, arch, indexes):
        self.packages = {}
        self.chunks = []
        for index in indexes:
            for chunk in re.findall(rb'<package type="rpm">.*?</package>', index, re.DOTALL):
                if re.search(rb"<arch>(?:noarch|%s)</arch>" % arch.encode(), chunk):
                    self.chunks.append(chunk)
                    self.packages.setdefault(re.search(rb"<name>(.*?)</name>", chunk)[1].decode(), []).append(chunk)

    def newest(self, name):
        return max(map(Package, self.packages.get(name, ())), key=newest, default=None)

    def released(self, name):
        """The version of the first index, which is the one the base image was built from."""
        return Package(self.packages[name][0]) if name in self.packages else None

    def providers(self, requirement):
        """Names of packages whose newest version satisfies a requirement."""
        word = requirement[0].encode().replace(b"&", b"&amp;")
        names = {re.search(rb"<name>(.*?)</name>", chunk)[1].decode() for chunk in self.chunks
                 if b'name="' + word + b'"' in chunk or b">" + word + b"</file>" in chunk}
        return sorted(name for name in names if unmet([requirement], [self.newest(name)]) == [])


def satisfies(provided, requirement):
    """Whether one versioned provide meets one versioned requirement."""
    _, flags, wanted = requirement
    if not flags or not provided[1]:
        return True
    result = order(provided[2], wanted)
    return {"EQ": result == 0, "LT": result < 0, "GT": result > 0, "LE": result <= 0, "GE": result >= 0}[flags]


def unmet(requirements, packages):
    """Requirements that no package in the set provides. RPM itself evaluates rich dependencies."""
    provides = {}
    files = set()
    for package in packages:
        files |= package.files
        for entry in package.provides:
            provides.setdefault(entry[0], []).append(entry)
    return [entry for entry in dict.fromkeys(requirements)
            if not entry[0].startswith(("rpmlib(", "("))
            and merged(entry[0]) not in files
            and not any(satisfies(provided, entry) for provided in provides.get(entry[0], ()))]


def base_names(image):
    """Read the package names of the base image from the RPM database in its only layer."""
    with tarfile.open(image) as archive, tempfile.TemporaryDirectory() as scratch:
        def blob(descriptor):
            return archive.extractfile("blobs/" + descriptor["digest"].replace(":", "/")).read()
        manifest = json.loads(blob(json.load(archive.extractfile("index.json"))["manifests"][0]))
        database = Path(scratch) / "rpmdb.sqlite"
        for layer in manifest["layers"]:
            with tarfile.open(fileobj=BytesIO(blob(layer))) as files:
                for member in files:
                    if member.name.endswith("sysimage/rpm/rpmdb.sqlite"):
                        database.write_bytes(files.extractfile(member).read())
        connection = sqlite3.connect(database)
        try:
            names = {name for name, in connection.execute("SELECT key FROM Name")}
        finally:
            connection.close()
    return {name.decode() if isinstance(name, bytes) else name for name in names} - {"gpg-pubkey"}


def resolve(repository, base, names):
    """Return the newest locked packages, plus whatever they newly need."""
    names = set(names)
    while True:
        chosen = {name: repository.newest(name) for name in names}
        if missing := sorted(name for name, package in chosen.items() if package is None):
            raise ValueError(f"No longer in Fedora: {', '.join(missing)}")
        kept = [package for name in base - names if (package := repository.released(name))]
        installed = list(chosen.values()) + kept
        # A base package tied to an exact older version has to be updated along with it.
        broken = unmet([entry for package in kept for entry in package.requires], installed)
        added = {package.name for package in kept if set(package.requires) & set(broken)}
        for requirement in unmet([entry for package in chosen.values() for entry in package.requires], installed):
            providers = repository.providers(requirement)
            if not providers:
                # Paths outside the index are checked by the offline transaction itself.
                if requirement[0].startswith("/"):
                    continue
                raise ValueError(f"Nothing provides {requirement}")
            candidates = [name for name in providers if name in base] or providers
            if len(candidates) != 1:
                raise ValueError(f"Add one of these to fedora.lock for {requirement[0]}: {', '.join(candidates)}")
            added.update(candidates)
        if not added:
            return chosen
        names |= added


def fedora_index(url, release):
    root = ElementTree.fromstring(get(url + "repodata/repomd.xml"))
    entry = next(item for item in root.iter(REPO + "data") if item.get("type") == "primary")
    checksum = entry.findtext(REPO + "checksum")
    path = fetch(url + entry.find(REPO + "location").get("href"), f"fedora{release}/{checksum}.xml.zst", checksum)
    return subprocess.run(["zstd", "-dc", path], check=True, stdout=subprocess.PIPE).stdout


def fedora_rows(arch):
    release = fedora.VERSION.split("-")[0]
    urls = (f"{FEDORA}releases/{release}/Everything/{arch}/os/", f"{FEDORA}updates/{release}/Everything/{arch}/")
    with ThreadPoolExecutor(2) as pool:
        repository = Repository(arch, pool.map(fedora_index, urls, (release, release)))
    image = f"Fedora-Container-Base-Generic-Minimal-{fedora.VERSION}.{arch}.oci.tar.xz"
    base = base_names(fetch(f"{FEDORA}releases/{release}/Container/{arch}/images/{image}",
                            f"fedora{release}/{image}", fedora.SUMS[arch]))
    chosen = resolve(repository, base, {name.rsplit("-", 2)[0] for name, _, _ in fedora.packages(arch)})
    outdated = sorted(name for name in base - chosen.keys() if len(repository.packages.get(name, ())) > 1)
    print(f"{arch} base image packages left to `dnf upgrade`: {', '.join(outdated) or 'none'}")
    return {f"{package.checksum}  {package.file}  {package.source}" for package in chosen.values()}


def termux_rows(lock, index):
    """The current file of every locked package. Termux deletes older files from its server."""
    packages = {}
    for block in index.split("\n\n"):
        fields = dict(re.findall(r"^(Package|Filename|SHA256): (.*)$", block, re.MULTILINE))
        if fields:
            packages[fields["Package"]] = f"{fields['SHA256']}  {fields['Filename']}"
    arch = re.search(r"^Architecture: (?!all$)(.*)$", index, re.MULTILINE)[1]
    names = {row.split("/")[-2] for row in lock if row.endswith((f"_{arch}.deb", "_all.deb"))}
    if missing := sorted(names - packages.keys()):
        raise ValueError(f"No longer in Termux: {', '.join(missing)}")
    return {packages[name] for name in names}


def update(path, rows, write):
    rows = sorted(rows, key=lambda row: row.split()[1])
    before = path.read_text(encoding="utf-8").splitlines()
    print(f"{path.name}: {len(set(rows) - set(before))} new of {len(rows)}")
    for sign, changed in (("-", set(before) - set(rows)), ("+", set(rows) - set(before))):
        for row in sorted(changed, key=lambda row: row.split()[1]):
            print(sign, row.split()[1].rsplit("/", 1)[-1])
    if write:
        path.write_text("\n".join(rows) + "\n", encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("only", nargs="?", choices=("fedora", "termux"), help="Check one list instead of both")
    parser.add_argument("--write", action="store_true", help="Rewrite the lock files")
    options = parser.parse_args()
    arches = [arch for arch, *_ in ABIS.values()]
    with ThreadPoolExecutor(2) as pool:
        if options.only != "fedora":
            path = HERE / "termux.lock"
            lock = path.read_text(encoding="utf-8").splitlines()
            indexes = pool.map(lambda arch: gzip.decompress(get(TERMUX.format(arch))).decode(), arches)
            update(path, set().union(*(termux_rows(lock, index) for index in indexes)), options.write)
        if options.only != "termux":
            update(HERE / "fedora.lock", set().union(*pool.map(fedora_rows, arches)), options.write)


if __name__ == "__main__":
    main()
