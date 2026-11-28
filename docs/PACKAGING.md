# Packaging and publishing

The project ships as a single `Architecture: all` Debian package and is published from a signed
APT repository that GitHub Pages serves over HTTPS.

## What the package contains

```text
/usr/share/cinnamon/applets/colour-calendar@patrickbuhagiar24/
    applet.js
    calendar.js
    palettes.js
    metadata.json
    settings-schema.json
    stylesheet.css
/usr/share/doc/cinnamon-applet-colour-calendar/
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
5. builds `build/cinnamon-applet-colour-calendar_<version>_all.deb` with
   `dpkg-deb --root-owner-group` and writes `build/package.env` and `build/sha256sums.txt`.

Only `dpkg` and `python3` are required, so the same command works on a Mint laptop and on the CI
runner.

## Repository layout

`scripts/make-apt-repo.sh` (with help from `scripts/apt_repo.py`) produces a classic APT
repository:

```text
site/
  .nojekyll
  index.html                                     landing page
  keys/colour-calendar-archive-keyring.gpg       public signing key (binary)
  keys/colour-calendar-archive-keyring.asc       public signing key (armored)
  keys/colour-calendar-archive-keyring.fingerprint
                                                 fingerprint of the signing key
  pool/main/c/cinnamon-applet-colour-calendar/*.deb
  dists/stable/Release
  dists/stable/Release.gpg
  dists/stable/InRelease
  dists/stable/main/binary-amd64/Packages(.gz)
  dists/stable/main/binary-arm64/Packages(.gz)
```

`apt_repo.py` reads each `.deb` with `dpkg-deb --field`, so the package metadata in `Packages` is
exactly the metadata inside the package, and it writes the `Release` file with MD5, SHA1, SHA256
and SHA512 checksums. `Release` is then signed twice: `InRelease` (clearsigned) and `Release.gpg`
(detached), the fingerprint of the signing key is published next to the key, and the signature is
verified with `gpgv` before the script returns.

Old versions stay in the pool; the three newest versions of every package are kept, so pinning an
older version still works for a while without the site growing forever.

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
Name-Real: Colour Calendar Archive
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
| `ci.yml` | every push, pull request, manual | runs the tests and the validator, builds the package, lints it, generates an unsigned repository and checks that `apt` can read and download from it |
| `apt-repository.yml` | push to `main`, manual | runs the tests, restores the previous repository from `gh-pages`, builds and signs the repository, verifies it with `apt` against the published keyring, updates `gh-pages`, and deploys the site with GitHub Pages |

The published site is `https://<owner>.github.io/<repo>/`, and the repository line users add is:

```text
deb [signed-by=/etc/apt/keyrings/colour-calendar-archive-keyring.gpg] https://<owner>.github.io/<repo> stable main
```

### Why the workflow can verify itself

After signing, the workflow writes the repository to `site/`, then adds a local `file://` source
that uses `signed-by=site/keys/colour-calendar-archive-keyring.gpg`. Only a correctly signed
`InRelease` makes `apt update` pass, and `apt download` proves that apt can fetch the package from
the pool. The job fails before publishing if any of that breaks.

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
