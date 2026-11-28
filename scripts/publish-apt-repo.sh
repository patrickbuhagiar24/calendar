#!/usr/bin/env bash
#
# Publish the Colcal APT repository into $SITE.
#
# This is what the "APT repository" GitHub workflow runs.  It expects:
#
#   GPG_PRIVATE_KEY   ASCII armoured (or base64 encoded) private signing key
#   GPG_PASSPHRASE    passphrase of that key
#   SITE              directory that becomes the GitHub Pages site (default: site)
#   GITHUB_REPOSITORY owner/repo, used for the download URLs on the landing page
#
# The package is built first, then added to the pool, the metadata is
# regenerated and signed, and finally the landing page is written.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SITE="${SITE:-$ROOT/site}"
REPOSITORY="${GITHUB_REPOSITORY:-patrickbuhagiar24/calendar}"
OWNER="${REPOSITORY%%/*}"
REPO="${REPOSITORY##*/}"
PAGES_URL="https://${OWNER}.github.io/${REPO}"
PACKAGE="cinnamon-applet-colcal"
SOURCES_NAME="colcal"

if [ -z "${GPG_PRIVATE_KEY:-}" ]; then
    echo "error: GPG_PRIVATE_KEY is empty. Add the signing key as a repository secret." >&2
    exit 1
fi

if [ -z "${GPG_PASSPHRASE:-}" ]; then
    echo "error: GPG_PASSPHRASE is empty. Add the key passphrase as a repository secret." >&2
    exit 1
fi

export GNUPGHOME
GNUPGHOME="$(mktemp -d)"
chmod 0700 "$GNUPGHOME"
trap 'rm -rf "$GNUPGHOME"' EXIT

# ------------------------------------------------------------- import the key

import_key() {
    if printf '%s' "$GPG_PRIVATE_KEY" | grep -q "BEGIN PGP PRIVATE KEY"; then
        printf '%s\n' "$GPG_PRIVATE_KEY" | gpg --batch --import
    else
        printf '%s' "$GPG_PRIVATE_KEY" | base64 -d | gpg --batch --import
    fi
}

if ! import_key; then
    echo "error: could not import GPG_PRIVATE_KEY" >&2
    exit 1
fi

KEY_ID="$(gpg --batch --list-secret-keys --with-colons | awk -F: '/^fpr:/{print $10; exit}')"
if [ -z "$KEY_ID" ]; then
    echo "error: no secret key found after import" >&2
    exit 1
fi

echo "Signing with key $KEY_ID"

# ------------------------------------------------------------- build package

bash "$ROOT/scripts/build-deb.sh"

# shellcheck disable=SC1090
. "$ROOT/build/package.env"
DEB="$DEB"
VERSION="$VERSION"

if [ ! -f "$DEB" ]; then
    echo "error: expected package $DEB was not built" >&2
    exit 1
fi

# ------------------------------------------------------- generate repository

mkdir -p "$SITE"

# Colcal was published as cinnamon-applet-colour-calendar until 2.0.0. The new
# package replaces the old one, so keep a single package in the pool and drop
# the old root level source file from the restored site.
rm -rf "$SITE/pool/main/c/cinnamon-applet-colour-calendar"
rm -f "$SITE/colour-calendar.sources"

bash "$ROOT/scripts/make-apt-repo.sh" \
    --site "$SITE" \
    --deb "$DEB" \
    --key-id "$KEY_ID" \
    --passphrase "$GPG_PASSPHRASE" \
    --sources-name "$SOURCES_NAME" \
    --base-url "$PAGES_URL" \
    --origin "Colcal" \
    --label "Colcal" \
    --description "Signed APT repository for the Colcal Cinnamon applet"

FINGERPRINT="$(cat "$SITE/archive-keyring.fingerprint.txt" 2>/dev/null || echo "")"

# The README tells users which fingerprint to compare against, so keep it in
# step with the key that actually signs the archive.
if [ -n "$FINGERPRINT" ] && ! grep -q "$FINGERPRINT" "$ROOT/README.md"; then
    echo "warning: README.md does not mention the signing key fingerprint $FINGERPRINT" >&2
fi

# ------------------------------------------------------------ landing page

if [ -f "$ROOT/pages/index.html" ]; then
    OWNER="$OWNER" REPO="$REPO" PAGES_URL="$PAGES_URL" VERSION="$VERSION" \
    PACKAGE="$PACKAGE" SOURCES_NAME="$SOURCES_NAME" FINGERPRINT="$FINGERPRINT" \
    ROOT="$ROOT" SITE="$SITE" \
    TEMPLATE="$ROOT/pages/index.html" \
    python3 - <<'PYCODE'
import datetime
import html
import os
import pathlib
import re

site = pathlib.Path(os.environ["SITE"])
template = pathlib.Path(os.environ["TEMPLATE"]).read_text(encoding="utf-8")
readme = pathlib.Path(os.environ["ROOT"], "README.md").read_text(encoding="utf-8")

values = {
    "%%OWNER%%": os.environ["OWNER"],
    "%%REPO%%": os.environ["REPO"],
    "%%PAGES_URL%%": os.environ["PAGES_URL"],
    "%%VERSION%%": os.environ["VERSION"],
    "%%PACKAGE%%": os.environ["PACKAGE"],
    "%%SOURCES_NAME%%": os.environ["SOURCES_NAME"],
    "%%FINGERPRINT%%": os.environ["FINGERPRINT"] or "not published yet",
    "%%DATE%%": datetime.datetime.now(datetime.timezone.utc).strftime("%d %B %Y"),
}

# The installation block in README.md is the canonical text, so the landing
# page always shows exactly the commands the README documents.
block = re.search(
    r"<!--install:start-->\n```bash\n(.*?)\n```\n<!--install:end-->", readme, re.S
)
if block is None:
    raise SystemExit("README.md has no <!--install:start--> installation block")

rendered = html.escape(block.group(1))
template, count = re.subn(
    r"<!--install:start-->.*?<!--install:end-->",
    lambda _match: '<!--install:start-->\n<pre id="install-script"><code>'
    + rendered
    + "</code></pre>\n<!--install:end-->",
    template,
    flags=re.S,
)
if count != 1:
    raise SystemExit("pages/index.html has no <!--install:start--> placeholder")

for key, value in values.items():
    template = template.replace(key, value)

(site / "index.html").write_text(template, encoding="utf-8")
print("Landing page written to " + str(site / "index.html"))
PYCODE
fi

# ------------------------------------------------------------------- summary

cat <<EOF

Published $PACKAGE $VERSION

  Repository : $PAGES_URL
  Keyring    : $PAGES_URL/archive-keyring.gpg
  Sources    : $PAGES_URL/$SOURCES_NAME.sources
  Fingerprint: ${FINGERPRINT:-not published}
  Package    : $PAGES_URL/pool/main/c/$PACKAGE/$(basename "$DEB")

Users install with the block in README.md (mirrored on $PAGES_URL). In short,
after downloading archive-keyring.gpg and $SOURCES_NAME.sources:

  sudo install -d -m 0755 /etc/apt/keyrings
  sudo install -m 0644 archive-keyring.gpg /etc/apt/keyrings/$SOURCES_NAME.gpg
  sudo install -m 0644 $SOURCES_NAME.sources /etc/apt/sources.list.d/$SOURCES_NAME.sources
  sudo apt update
  sudo apt install $PACKAGE

EOF
