#!/usr/bin/env bash
#
# Publish the Colour Calendar APT repository into $SITE.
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
PACKAGE="cinnamon-applet-colour-calendar"
KEYRING="colour-calendar-archive-keyring"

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

bash "$ROOT/scripts/make-apt-repo.sh" \
    --site "$SITE" \
    --deb "$DEB" \
    --key-id "$KEY_ID" \
    --passphrase "$GPG_PASSPHRASE" \
    --keyring "$KEYRING" \
    --origin "Colour Calendar" \
    --label "Colour Calendar" \
    --description "Signed APT repository for the Colour Calendar Cinnamon applet"

# ------------------------------------------------------------ landing page

if [ -f "$ROOT/pages/index.html" ]; then
    OWNER="$OWNER" REPO="$REPO" PAGES_URL="$PAGES_URL" VERSION="$VERSION" \
    PACKAGE="$PACKAGE" KEYRING="$KEYRING" SITE="$SITE" \
    TEMPLATE="$ROOT/pages/index.html" \
    python3 - <<'PY'
import datetime
import os
import pathlib

site = pathlib.Path(os.environ["SITE"])
template = pathlib.Path(os.environ["TEMPLATE"]).read_text(encoding="utf-8")

values = {
    "%%OWNER%%": os.environ["OWNER"],
    "%%REPO%%": os.environ["REPO"],
    "%%PAGES_URL%%": os.environ["PAGES_URL"],
    "%%VERSION%%": os.environ["VERSION"],
    "%%PACKAGE%%": os.environ["PACKAGE"],
    "%%KEYRING%%": os.environ["KEYRING"],
    "%%DATE%%": datetime.datetime.now(datetime.timezone.utc).strftime("%d %B %Y"),
}

for key, value in values.items():
    template = template.replace(key, value)

(site / "index.html").write_text(template, encoding="utf-8")
print("Landing page written to " + str(site / "index.html"))
PY
fi

# ------------------------------------------------------------------- summary

cat <<EOF

Published $PACKAGE $VERSION

  Repository : $PAGES_URL
  Keyring    : $PAGES_URL/keys/$KEYRING.gpg
  Fingerprint: $(cat "$SITE/keys/$KEYRING.fingerprint" 2>/dev/null || echo "not published")
  Package    : $PAGES_URL/pool/main/c/$PACKAGE/$(basename "$DEB")

Install with:

  sudo install -d -m 0755 /etc/apt/keyrings
  curl -fsSL $PAGES_URL/keys/$KEYRING.gpg | sudo tee /etc/apt/keyrings/$KEYRING.gpg >/dev/null
  echo "deb [signed-by=/etc/apt/keyrings/$KEYRING.gpg] $PAGES_URL stable main" | \\
      sudo tee /etc/apt/sources.list.d/colour-calendar.list
  sudo apt update
  sudo apt install $PACKAGE

EOF
