#!/usr/bin/env bash
#
# Build the Debian package for the Colour Calendar applet.
#
# The package is assembled with dpkg-deb (part of dpkg, which is installed on
# every Debian and Ubuntu system), so no extra build dependencies are needed.
#
# Output: build/cinnamon-applet-colour-calendar_<version>_all.deb

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PACKAGE="cinnamon-applet-colour-calendar"
UUID="colour-calendar@patrickbuhagiar24"

OUT_DIR="${OUT_DIR:-$ROOT/build}"
STAGE="$OUT_DIR/root"
VERSION="$(sed -n "s/^${PACKAGE} (\([^)]*\)).*/\1/p" "$ROOT/packaging/changelog" | head -n 1)"

if [ -z "$VERSION" ]; then
    echo "error: cannot read the version from packaging/changelog" >&2
    exit 1
fi

echo "Building $PACKAGE $VERSION"

rm -rf "$STAGE"
install -d "$STAGE/DEBIAN"
install -d "$STAGE/usr/share/cinnamon/applets/$UUID"
install -d "$STAGE/usr/share/doc/$PACKAGE"

# Applet files.
cp -a "$ROOT/applet/$UUID/." "$STAGE/usr/share/cinnamon/applets/$UUID/"
find "$STAGE/usr/share/cinnamon/applets/$UUID" -type d -exec chmod 0755 {} +
find "$STAGE/usr/share/cinnamon/applets/$UUID" -type f -exec chmod 0644 {} +

# Documentation.
install -m 0644 "$ROOT/packaging/copyright" "$STAGE/usr/share/doc/$PACKAGE/copyright"
install -m 0644 "$ROOT/README.md" "$STAGE/usr/share/doc/$PACKAGE/README.md"
gzip -9n -c "$ROOT/packaging/changelog" > "$STAGE/usr/share/doc/$PACKAGE/changelog.Debian.gz"
chmod 0644 "$STAGE/usr/share/doc/$PACKAGE/changelog.Debian.gz"

INSTALLED_SIZE="$(du -sk --exclude=DEBIAN "$STAGE" | cut -f1)"

sed -e "s/@VERSION@/$VERSION/g" \
    -e "s/@INSTALLED_SIZE@/$INSTALLED_SIZE/g" \
    "$ROOT/packaging/control" > "$STAGE/DEBIAN/control"
chmod 0644 "$STAGE/DEBIAN/control"

export SOURCE_DATE_EPOCH="${SOURCE_DATE_EPOCH:-$(git -C "$ROOT" log -1 --format=%ct 2>/dev/null || date +%s)}"

DEB="$OUT_DIR/${PACKAGE}_${VERSION}_all.deb"
mkdir -p "$OUT_DIR"
dpkg-deb --root-owner-group --build "$STAGE" "$DEB" >/dev/null

cat > "$OUT_DIR/package.env" <<EOF
PACKAGE=$PACKAGE
VERSION=$VERSION
DEB=$DEB
EOF

sha256sum "$DEB" > "$OUT_DIR/sha256sums.txt"

echo "Package: $DEB"
cat "$OUT_DIR/sha256sums.txt"
