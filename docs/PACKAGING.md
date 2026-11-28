# Packaging and publishing

The project ships as a single `Architecture: all` Debian package and is published from a signed
APT repository that GitHub Pages serves over HTTPS.

## What the package contains

```text
/usr/share/cinnamon/applets/colcal@patrickbuhagiar24/
    applet.js
    calendar.js
    palettes.js
    metadata.json
    settings-schema.json
    stylesheet.css
/usr/share/doc/cinnamon-applet-colcal/
    README.md
    changelog.Debian.gz
    copyright
```

`packaging/control` declares `Depends: cinnamon (>= 6.0)`, which is the Cinnamon release line of
Linux Mint 22.x and 27. No other runtime dependency is needed: the applet is plain Cinnamon
JavaScript and its settings are JSON.

## Build

```bash
bash scripts/build-deb.sh
```

The script:

1. reads the version from the first line of `packaging/changelog`;
2. stages the applet below `build/root/usr/share/cinnamon/applets/`;
3. adds the documentation and a `changelog.Debian.gz` with a fixed timestamp;
4. substitutes `@VERSION@` and `@INSTALLED_SIZE@` in `packaging/control`;
5. builds `build/cinnamon-applet-colcal_<version>_all.deb` with
   `dpkg-deb --root-owner-group` and writes `build/package.env` and `build/sha256sums.txt`.

Only `dpkg` and `python3` are required, so the same command works on a Mint laptop and on the CI
runner.

## Repository layout

`scripts/make-apt-repo.sh` (with help from `scripts/apt_repo.py`) produces the same kind of
repository the `paste` and `youtube` archives use: one keyring and one deb822 source file at the
root of the site, and a single architecture-independent package index.

```text
site/
  .nojekyll
  index.html                                landing page
  archive-keyring.gpg                       public signing key (binary)
  archive-keyring.asc                       public signing key (armored)
  archive-keyring.fingerprint.txt           full 40-character fingerprint
  colcal.sources                   deb822 source installed by users
  pool/main/c/cinnamon-applet-colcal/*.deb
  dists/stable/Release
  dists/stable/Release.gpg
  dists/stable/InRelease
  dists/stable/main/binary-all/Packages(.gz)
```

The package is `Architecture: all`, so the index lives in `binary-all` and the source file asks
for `Architectures: all`; apt skips the index only for architectures that are not listed, and
`all` covers every machine. There is no `keys/` directory any more: the keyring sits next to
`colcal.sources` at the root, exactly like `https://<owner>.github.io/paste/`.

`apt_repo.py` reads each `.deb` with `dpkg-deb --field`, so the package metadata in `Packages` is
exactly the metadata inside the package, and it writes the `Release` file with MD5, SHA1, SHA256
and SHA512 checksums. `Release` is then signed twice: `InRelease` (clearsigned) and `Release.gpg`
(detached), the fingerprint of the signing key is published next to the key, and the signature is
verified with `gpgv` before the script returns.

Old versions stay in the pool; the three newest versions of every package are kept, so pinning an
older version still works for a while without the site growing forever.

The applet was published as `cinnamon-applet-colour-calendar` until 2.0.0. `publish-apt-repo.sh`
deletes that package from the restored pool and the old root level `colour-calendar.sources` file
before it regenerates the metadata, and `packaging/control` declares `Conflicts`, `Replaces` and
`Provides` on the old name, so apt replaces the old package instead of offering both.

## Installation instructions

`README.md` is the single source of truth for the commands users run. They live between
`<!--install:start-->` and `<!--install:end-->`, and `scripts/publish-apt-repo.sh` copies that
block verbatim (HTML-escaped) into the landing page, so the website cannot advertise commands that
differ from the README. The block:

1. creates a temporary directory and downloads `archive-keyring.gpg` with `curl` limited to HTTPS;
2. derives the 40-character fingerprint with `gpg --with-colons` and rejects a keyring that does not
   contain exactly one primary key;
3. prints the downloaded fingerprint, asks the user for the fingerprint they verified
   independently, and stops before touching the system if the two differ;
4. downloads `colcal.sources` and installs the keyring and the source file with `install(1)` as
   `/etc/apt/keyrings/colcal.gpg` and
   `/etc/apt/sources.list.d/colcal.sources`;
5. runs `apt update` and `apt install cinnamon-applet-colcal`.

`packaging/colcal.sources` is the checked-in copy of the source file. The publishing
script publishes it verbatim apart from the `URIs:` line, and `ci.yml` diffs the checked-in file
against the generated one, so the template and the published file cannot drift apart.

The fingerprint is also written to `archive-keyring.fingerprint.txt` and printed by
`scripts/publish-apt-repo.sh`; the script warns when `README.md` no longer mentions the fingerprint
of the key that actually signed the archive, which catches a key rotation that forgot the docs.

## Signing secrets

The publishing workflow reads two repository secrets:

| Secret | Contents |
| --- | --- |
| `GPG_PRIVATE_KEY` | ASCII armoured private signing key, or the same text base64 encoded |
| `GPG_PASSPHRASE` | passphrase of that key |

Creating a dedicated signing key:

```bash
gpg --batch --full-generate-key <<'EOF'
%no-protection
Key-Type: RSA
Key-Length: 4096
Name-Real: Colcal Archive
Name-Email: archive@example.org
Expire-Date: 0
%commit
EOF

gpg --armor --export-secret-keys archive@example.org > private.asc
gpg --armor --export archive@example.org > public.asc
gh secret set GPG_PRIVATE_KEY --repo <owner>/<repo> < private.asc
gh secret set GPG_PASSPHRASE --repo <owner>/<repo> --body '<passphrase>'
rm private.asc
```

If the key has no passphrase, set `GPG_PASSPHRASE` to any value: the workflow only uses it when
signing with `--pinentry-mode loopback`.

## Workflows

| Workflow | Trigger | What it does |
| --- | --- | --- |
| `ci.yml` | every push, pull request, manual | runs the tests and the validator, builds the package, lints it, generates an unsigned repository and checks that `apt` reads the deb822 source and downloads the package |
| `apt-repository.yml` | push to `main`, manual | runs the tests, restores the previous repository from `gh-pages`, builds and signs the repository, verifies it with `apt` through the published `.sources` file and keyring, updates `gh-pages`, and deploys the site with GitHub Pages |

The published site is `https://<owner>.github.io/<repo>/`, and the source file users install reads:

```text
Types: deb
URIs: https://<owner>.github.io/<repo>
Suites: stable
Components: main
Architectures: all
Signed-By: /etc/apt/keyrings/colcal.gpg
```

### Why the workflow can verify itself

After signing, the workflow writes the repository to `site/`, installs `site/archive-keyring.gpg`
as `/etc/apt/keyrings/colcal.gpg`, and writes the published `site/colcal.sources`
into `/etc/apt/sources.list.d/` with only the `URIs:` line rewritten to a local `file://` path.
Only a correctly signed `InRelease` makes `apt update` pass, and `apt download` proves that apt can
fetch the package from the pool. The job fails before publishing if any of that breaks, and `ci.yml`
runs the same check with the signature disabled (`Trusted: yes`) on every pull request.

## Releasing a new version

1. Add a new entry to the top of `packaging/changelog` with the new version number.
2. Commit and push to `main`. The APT repository workflow republishes `stable` automatically.

GitHub Actions is the only delivery channel: there are no tags and no GitHub releases, the signed
APT repository (plus its `gh-pages` pool) is what users install from.

`apt-repository.yml` declares the token permissions it needs (`contents: write`, `pages: write`,
`id-token: write`). The token is read-only by default, so without that block updating `gh-pages`
fails with exit code 128 and the Pages deployment is skipped. `ci.yml` reads only and needs no
block.

If *Settings -> Actions -> General -> Workflow permissions* is set to **Read and write
permissions**, the block can be removed again; with the default read-only setting it has to stay.

Users get the update with:

```bash
sudo apt update && sudo apt upgrade
```

## Manual publishing

```bash
export GPG_PRIVATE_KEY="$(cat private.asc)"
export GPG_PASSPHRASE='...'
export SITE="$PWD/site"
export GITHUB_REPOSITORY=patrickbuhagiar24/calendar
bash scripts/publish-apt-repo.sh
```

The script imports the key into a temporary `GNUPGHOME`, builds the package, adds it to the pool,
regenerates and signs the metadata, renders `pages/index.html` into the site and prints the install
commands for the new version.

## Troubleshooting

**The workflow fails with "GPG_PRIVATE_KEY is empty".**
The secrets are not visible to the workflow. Repository secrets are available to branches of the
repository itself, not to forks, and are hidden from pull requests from forks.

**`git push origin HEAD:gh-pages` is rejected.**
The workflow needs `contents: write`. If the repository or organisation limits the default
workflow permission, set *Settings -> Actions -> General -> Workflow permissions* to
*Read and write permissions*.

**Pages deployment is rejected.**
The workflow targets the `github-pages` environment. Make sure *Settings -> Pages -> Build and
deployment -> Source* is **GitHub Actions** and that no environment protection rule blocks the
`main` branch.

**Signature verification fails in the apt check step.**
The `Release` file was regenerated after signing, or `gpgv` accepted a different key. Re-run the
workflow: the script signs and verifies in one pass, so a mismatch is always a stale file.
