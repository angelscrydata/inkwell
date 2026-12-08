#!/bin/zsh
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
APP_DIR="$HOME/Desktop/inkwell.app"
LEGACY_APP_DIR="$HOME/Desktop/The Inkwell.app"
if [[ ! -e "$APP_DIR" && -d "$LEGACY_APP_DIR" &&
      "$(readlink "$LEGACY_APP_DIR/Contents/Resources/project-root")" == "$PROJECT_DIR" ]]; then
  mv "$LEGACY_APP_DIR" "$APP_DIR"
fi
CONTENTS_DIR="$APP_DIR/Contents"

mkdir -p "$CONTENTS_DIR/MacOS" "$CONTENTS_DIR/Resources"
cp "$PROJECT_DIR/launcher/macos/Info.plist" "$CONTENTS_DIR/Info.plist"
cp "$PROJECT_DIR/launcher/macos/inkwell" "$CONTENTS_DIR/MacOS/inkwell"
chmod +x "$CONTENTS_DIR/MacOS/inkwell"
ln -sfn "$PROJECT_DIR" "$CONTENTS_DIR/Resources/project-root"

# Build a native Finder icon from the original heart logo, with transparent padding.
ICON_DIR="$(mktemp -d /tmp/inkwell-launcher-icon.XXXXXX)"
mkdir "$ICON_DIR/AppIcon.iconset"
sips --padToHeightWidth 1312 1312 "$PROJECT_DIR/assets/heart-eye-logo.png" --out "$ICON_DIR/heart.png" >/dev/null
for SIZE in 16 32 128 256 512; do
  sips -z "$SIZE" "$SIZE" "$ICON_DIR/heart.png" \
    --out "$ICON_DIR/AppIcon.iconset/icon_${SIZE}x${SIZE}.png" >/dev/null
  DOUBLE_SIZE=$((SIZE * 2))
  sips -z "$DOUBLE_SIZE" "$DOUBLE_SIZE" "$ICON_DIR/heart.png" \
    --out "$ICON_DIR/AppIcon.iconset/icon_${SIZE}x${SIZE}@2x.png" >/dev/null
done
node "$PROJECT_DIR/launcher/macos/make-icns.mjs" \
  "$ICON_DIR/AppIcon.iconset" "$CONTENTS_DIR/Resources/TheInkwell.icns"
touch "$APP_DIR"

echo "Installed $APP_DIR"
