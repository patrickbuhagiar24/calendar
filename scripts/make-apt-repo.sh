#!/usr/bin/env bash
#
# Add one or more .deb files to the APT repository in --site and regenerate
# (and, when a key is given, sign) the repository metadata.
#
#   scripts/make-apt-repo.sh --site public --deb build/cinnamon-applet-colour-calendar_1.0.0_all.deb
#
# Signing:
#   --key-id KEYID --passphrase PASSPHRASE
#
# Without --key-id the repository is generated unsigned, which is useful for
# local testing only.

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

SITE=""
SUITE="stable"
CODENAME=""
ORIGIN="Colour Calendar"
LABEL="Colour Calendar"
ARCHES="amd64 arm64"
DESCRIPTION="Colour Calendar APT repository"
KEY_ID=""
PASSPHRASE=""
KEYRING="colour-calendar-archive-keyring"
KEEP_VERSIONS="3"
DEBS=()

usage() {
    sed -n '2,12p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
    echo
    echo "Options:"
    echo "  --site DIR             repository root (required)"
    echo "  --deb FILE             .deb to add (repeatable, required)"
    echo "  --suite NAME           suite name (default: $SUITE)"
    echo "  --codename NAME        codename (default: same as suite)"
    echo "  --origin TEXT          Release Origin field"
    echo "  --label TEXT           Release Label field"
    echo "  --arches LIST          space separated architectures (default: $ARCHES)"
    echo "  --description TEXT     Release Description field"
    echo "  --key-id KEYID         GPG key used to sign the repository"
    echo "  --passphrase TEXT      passphrase of the signing key"
    echo "  --keyring NAME         name of the exported keyring (default: $KEYRING)"
    echo "  --keep-versions N      old versions kept in the pool (default: $KEEP_VERSIONS)"
}

while [ "$#" -gt 0 ]; do
    case "$1" in
    --site) SITE="$2"; shift 2 ;;
    --deb) DEBS+=("$2"); shift 2 ;;
    --suite) SUITE="$2"; shift 2 ;;
    --codename) CODENAME="$2"; shift 2 ;;
    --origin) ORIGIN="$2"; shift 2 ;;
    --label) LABEL="$2"; shift 2 ;;
    --arches) ARCHES="$2"; shift 2 ;;
    --description) DESCRIPTION="$2"; shift 2 ;;
    --key-id) KEY_ID="$2"; shift 2 ;;
    --passphrase) PASSPHRASE="$2"; shift 2 ;;
    --keyring) KEYRING="$2"; shift 2 ;;
    --keep-versions) KEEP_VERSIONS="$2"; shift 2 ;;
    --help|-h) usage; exit 0 ;;
    *) echo "error: unknown option $1" >&2; usage >&2; exit 1 ;;
    esac
done

if [ -z "$SITE" ]; then
    echo "error: --site is required" >&2
    exit 1
fi
if [ "${#DEBS[@]}" -eq 0 ]; then
    echo "error: at least one --deb is required" >&2
    exit 1
fi

mkdir -p "$SITE/pool"
touch "$SITE/.nojekyll"

# ---------------------------------------------------------------- add packages

for deb in "${DEBS[@]}"; do
    if [ ! -f "$deb" ]; then
        echo "error: $deb does not exist" >&2
        exit 1
    fi

    package="$(dpkg-deb --field "$deb" Package)"
    if [ -z "$package" ]; then
        echo "error: $deb has no Package field" >&2
        exit 1
    fi

    letter="${package:0:1}"
    destination="$SITE/pool/main/$letter/$package"
    mkdir -p "$destination"
    cp -f "$deb" "$destination/"
    echo "Added $(basename "$deb") to pool/main/$letter/$package"
done

# Keep only the newest $KEEP_VERSIONS versions of every package in the pool so
# the published site does not grow without limit.
for directory in "$SITE"/pool/main/*/*; do
    [ -d "$directory" ] || continue
    package="$(basename "$directory")"
    mapfile -t versions < <(find "$directory" -maxdepth 1 -name "${package}_*.deb" -printf '%f\n' |
        sed -e "s/^${package}_//" -e 's/_all\.deb$//' -e 's/_[a-z0-9]*\.deb$//' |
        sort -V -r | head -n "$KEEP_VERSIONS")
    for old in "$directory"/"${package}"_*.deb; do
        [ -e "$old" ] || continue
        name="$(basename "$old")"
        version="$(printf '%s\n' "$name" | sed -e "s/^${package}_//" -e 's/_all\.deb$//' -e 's/_[a-z0-9]*\.deb$//')"
        keep="no"
        for candidate in "${versions[@]}"; do
            if [ "$candidate" = "$version" ]; then
                keep="yes"
            fi
        done
        if [ "$keep" = "no" ]; then
            rm -f "$old"
            echo "Pruned old package $name"
        fi
    done
done

# ------------------------------------------------------------------- metadata

python3 "$ROOT/scripts/apt_repo.py" \
    --site "$SITE" \
    --suite "$SUITE" \
    --codename "${CODENAME:-$SUITE}" \
    --origin "$ORIGIN" \
    --label "$LABEL" \
    --arches "$ARCHES" \
    --description "$DESCRIPTION"

# --------------------------------------------------------------------- signing

if [ -n "$KEY_ID" ]; then
    if ! command -v gpg >/dev/null 2>&1; then
        echo "error: gpg is needed to sign the repository" >&2
        exit 1
    fi

    GNUPG_ARGS=(--batch --yes --no-tty --pinentry-mode loopback)
    if [ -n "$PASSPHRASE" ]; then
        GNUPG_ARGS+=(--passphrase "$PASSPHRASE")
    fi

    mkdir -p "$SITE/keys"

    gpg "${GNUPG_ARGS[@]}" --local-user "$KEY_ID" --digest-algo SHA256 \
        --armor --detach-sign --output "$SITE/dists/$SUITE/Release.gpg" \
        "$SITE/dists/$SUITE/Release"
    gpg "${GNUPG_ARGS[@]}" --local-user "$KEY_ID" --digest-algo SHA256 \
        --clearsign --output "$SITE/dists/$SUITE/InRelease" \
        "$SITE/dists/$SUITE/Release"

    gpg --batch --export "$KEY_ID" > "$SITE/keys/$KEYRING.gpg"
    gpg --batch --armor --export "$KEY_ID" > "$SITE/keys/$KEYRING.asc"
    gpg --batch --with-colons --list-keys "$KEY_ID" |
        awk -F: '/^fpr:/{print $10; exit}' > "$SITE/keys/$KEYRING.fingerprint"

    echo "Signed $SITE/dists/$SUITE/InRelease with $(cat "$SITE/keys/$KEYRING.fingerprint")"

    if command -v gpgv >/dev/null 2>&1; then
        gpgv --keyring "$SITE/keys/$KEYRING.gpg" "$SITE/dists/$SUITE/InRelease"
        echo "Signature verified with gpgv"
    fi
else
    echo "warning: repository generated without a signature" >&2
fi

echo "Repository ready in $SITE"
