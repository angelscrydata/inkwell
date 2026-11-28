#!/bin/zsh
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$HOME/Desktop/The Inkwell.app"
CONTENTS_DIR="$APP_DIR/Contents"

mkdir -p "$CONTENTS_DIR/MacOS" "$CONTENTS_DIR/Resources"
cp "$PROJECT_DIR/launcher/macos/Info.plist" "$CONTENTS_DIR/Info.plist"
cp "$PROJECT_DIR/launcher/macos/The Inkwell" "$CONTENTS_DIR/MacOS/The Inkwell"
cp "$PROJECT_DIR/assets/inkwell-well-logo.png" "$CONTENTS_DIR/Resources/inkwell-well-logo.png"
chmod +x "$CONTENTS_DIR/MacOS/The Inkwell"
ln -sfn "$PROJECT_DIR" "$CONTENTS_DIR/Resources/project-root"

# Build a native Finder icon from the transparent hand-inked logo.
ICON_DIR="$(mktemp -d /tmp/inkwell-launcher-icon.XXXXXX)"
mkdir "$ICON_DIR/AppIcon.iconset"
for SIZE in 16 32 128 256 512; do
  sips -z "$SIZE" "$SIZE" "$PROJECT_DIR/assets/inkwell-well-logo.png" \
    --out "$ICON_DIR/AppIcon.iconset/icon_${SIZE}x${SIZE}.png" >/dev/null
  DOUBLE_SIZE=$((SIZE * 2))
  sips -z "$DOUBLE_SIZE" "$DOUBLE_SIZE" "$PROJECT_DIR/assets/inkwell-well-logo.png" \
    --out "$ICON_DIR/AppIcon.iconset/icon_${SIZE}x${SIZE}@2x.png" >/dev/null
done
node "$PROJECT_DIR/launcher/macos/make-icns.mjs" \
  "$ICON_DIR/AppIcon.iconset" "$CONTENTS_DIR/Resources/TheInkwell.icns"
touch "$APP_DIR"

echo "Installed $APP_DIR"
