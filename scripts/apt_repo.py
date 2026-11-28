#!/usr/bin/env python3
"""Generate the APT metadata for the Colour Calendar repository.

Only dpkg-deb (from dpkg) and the Python standard library are used, so this
works on a stock Linux Mint installation without apt-utils or dpkg-dev.

It writes, below --site:

    pool/...                                   the .deb files (already placed)
    dists/<suite>/main/binary-<arch>/Packages
    dists/<suite>/main/binary-<arch>/Packages.gz
    dists/<suite>/Release

GPG signing is done by scripts/make-apt-repo.sh afterwards, because the
Release file has to exist before it can be signed.
"""

import argparse
import email.utils
import gzip
import hashlib
import os
import subprocess
import sys


def die(message):
    print("error: " + message, file=sys.stderr)
    sys.exit(1)


def hash_file(path):
    digests = {
        "MD5sum": hashlib.md5(),
        "SHA1": hashlib.sha1(),
        "SHA256": hashlib.sha256(),
        "SHA512": hashlib.sha512(),
    }
    size = 0
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 256)
            if not chunk:
                break
            size += len(chunk)
            for digest in digests.values():
                digest.update(chunk)
    return size, {name: digest.hexdigest() for name, digest in digests.items()}


def deb_control(path):
    result = subprocess.run(["dpkg-deb", "--field", path], capture_output=True, text=True)
    if result.returncode != 0:
        die("dpkg-deb could not read %s: %s" % (path, result.stderr.strip()))
    control = result.stdout.rstrip("\n")
    if not control:
        die("no control data in %s" % path)
    return control


def find_debs(site):
    debs = []
    for base, _dirs, files in os.walk(os.path.join(site, "pool")):
        for name in sorted(files):
            if name.endswith(".deb"):
                debs.append(os.path.join(base, name))
    return sorted(debs)


def build_packages(site, debs):
    stanzas = []
    for deb in debs:
        control = deb_control(deb)
        relative = os.path.relpath(deb, site)
        size, digests = hash_file(deb)
        stanza = control
        stanza += "\nFilename: " + relative
        stanza += "\nSize: " + str(size)
        stanza += "\nMD5sum: " + digests["MD5sum"]
        stanza += "\nSHA1: " + digests["SHA1"]
        stanza += "\nSHA256: " + digests["SHA256"]
        stanzas.append(stanza)
    return "\n\n".join(stanzas) + ("\n" if stanzas else "")


def write_packages(site, suite, arches, content):
    paths = []
    for arch in arches:
        directory = os.path.join(site, "dists", suite, "main", "binary-" + arch)
        os.makedirs(directory, exist_ok=True)

        plain = os.path.join(directory, "Packages")
        with open(plain, "w", encoding="utf-8") as handle:
            handle.write(content)

        compressed = plain + ".gz"
        with open(plain, "rb") as source, gzip.GzipFile(compressed, "wb", 9, mtime=0) as target:
            target.write(source.read())

        paths.extend([plain, compressed])
    return paths


def release_checksums(site, suite):
    dist_dir = os.path.join(site, "dists", suite)
    entries = []
    for base, _dirs, files in os.walk(dist_dir):
        for name in files:
            if name in ("Release", "InRelease", "Release.gpg"):
                continue
            path = os.path.join(base, name)
            relative = os.path.relpath(path, dist_dir)
            size, digests = hash_file(path)
            entries.append((relative, size, digests))
    return sorted(entries, key=lambda entry: entry[0])


def write_release(site, suite, codename, origin, label, arches, description, date):
    lines = [
        "Origin: " + origin,
        "Label: " + label,
        "Suite: " + suite,
        "Codename: " + codename,
        "Date: " + date,
        "Architectures: " + " ".join(arches),
        "Components: main",
        "Description: " + description,
        "Acquire-By-Hash: no",
    ]

    entries = release_checksums(site, suite)
    for field, digest in (("MD5Sum", "MD5sum"), ("SHA1", "SHA1"),
                          ("SHA256", "SHA256"), ("SHA512", "SHA512")):
        lines.append(field + ":")
        for relative, size, digests in entries:
            lines.append(" %s %16d %s" % (digests[digest], size, relative))

    path = os.path.join(site, "dists", suite, "Release")
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    return path


def main():
    parser = argparse.ArgumentParser(description="Generate APT repository metadata")
    parser.add_argument("--site", required=True, help="repository root directory")
    parser.add_argument("--suite", default="stable")
    parser.add_argument("--codename", default=None)
    parser.add_argument("--origin", default="Colour Calendar")
    parser.add_argument("--label", default="Colour Calendar")
    parser.add_argument("--arches", default="amd64 arm64")
    parser.add_argument("--description", default="Colour Calendar APT repository")
    parser.add_argument("--date", default=None, help="override the Release date (RFC 2822)")
    parser.add_argument("--expect-deb", action="append", default=[],
                        help="fail unless this .deb is part of the repository")
    args = parser.parse_args()

    site = os.path.abspath(args.site)
    if not os.path.isdir(os.path.join(site, "pool")):
        die("no pool/ directory in " + site)

    arches = [arch for arch in args.arches.replace(",", " ").split() if arch]
    if not arches:
        die("no architectures given")

    codename = args.codename or args.suite

    debs = find_debs(site)
    if not debs:
        die("no .deb files in " + os.path.join(site, "pool"))

    content = build_packages(site, debs)
    paths = write_packages(site, args.suite, arches, content)

    date = args.date or email.utils.formatdate(usegmt=True)
    release = write_release(site, args.suite, codename, args.origin, args.label,
                            arches, args.description, date)

    included = {os.path.relpath(deb, site) for deb in debs}
    for expected in args.expect_deb:
        relative = os.path.relpath(os.path.abspath(expected), site)
        if relative not in included:
            die("%s is not part of the generated repository" % expected)

    print("Repository metadata written for %d package(s)" % len(debs))
    for path in paths + [release]:
        print("  " + os.path.relpath(path, site))


if __name__ == "__main__":
    main()
