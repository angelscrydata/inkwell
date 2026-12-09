#!/bin/zsh
set -e

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
installed_project() {
  local resources="$1/Contents/Resources"
  if [[ -f "$resources/project-path" ]]; then
    local project_path
    IFS= read -r project_path < "$resources/project-path"
    print -r -- "$project_path"
  else
    readlink "$resources/project-root"
  fi
}
if (( $# > 1 )); then
  echo "Usage: $0 [destination/inkwell.app]" >&2
  exit 1
fi
if (( $# )); then
  APP_DIR="${1:A}"
else
  APP_DIR="$HOME/Desktop/inkwell.app"
  for INSTALLED_APP in "/Applications/inkwell.app" "$HOME/Applications/inkwell.app"; do
    if [[ "$(installed_project "$INSTALLED_APP")" == "$PROJECT_DIR" ]]; then
      APP_DIR="$INSTALLED_APP"
      break
    fi
  done
fi
LEGACY_APP_DIR="$HOME/Desktop/The Inkwell.app"
if [[ "$APP_DIR" == "$HOME/Desktop/inkwell.app" && ! -e "$APP_DIR" && -d "$LEGACY_APP_DIR" &&
      "$(installed_project "$LEGACY_APP_DIR")" == "$PROJECT_DIR" ]]; then
  mv "$LEGACY_APP_DIR" "$APP_DIR"
fi
CONTENTS_DIR="$APP_DIR/Contents"
if [[ -e "$APP_DIR" && "$(installed_project "$APP_DIR")" != "$PROJECT_DIR" ]]; then
  echo "The destination is already occupied by a different app: $APP_DIR" >&2
  exit 1
fi
ICON_DIR="$(mktemp -d /tmp/inkwell-launcher-icon.XXXXXX)"
NATIVE_LAUNCHER=0
if xcode-select -p >/dev/null 2>&1 && xcrun --find swiftc >/dev/null 2>&1; then
  xcrun swiftc -module-cache-path "$ICON_DIR/ModuleCache" "$PROJECT_DIR/launcher/macos/Launcher.swift" -o "$ICON_DIR/inkwell"
  NATIVE_LAUNCHER=1
fi

mkdir -p "$CONTENTS_DIR/MacOS" "$CONTENTS_DIR/Resources"
cp "$PROJECT_DIR/launcher/macos/Info.plist" "$CONTENTS_DIR/Info.plist"
cp "$PROJECT_DIR/launcher/macos/inkwell" "$CONTENTS_DIR/Resources/launch-inkwell"
if [[ -f "$CONTENTS_DIR/MacOS/The Inkwell" ]]; then
  mv "$CONTENTS_DIR/MacOS/The Inkwell" "$ICON_DIR/legacy-executable"
fi
if (( NATIVE_LAUNCHER )); then
  cp "$ICON_DIR/inkwell" "$CONTENTS_DIR/MacOS/inkwell"
else
  cp "$PROJECT_DIR/launcher/macos/inkwell" "$CONTENTS_DIR/MacOS/inkwell"
fi
chmod +x "$CONTENTS_DIR/MacOS/inkwell"
print -r -- "$PROJECT_DIR" > "$CONTENTS_DIR/Resources/project-path"
if [[ -L "$CONTENTS_DIR/Resources/project-root" ]]; then
  mv "$CONTENTS_DIR/Resources/project-root" "$ICON_DIR/legacy-project-link"
fi

# Build a native Finder icon from the original heart logo, with transparent padding.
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
if (( NATIVE_LAUNCHER )); then
  /usr/bin/codesign --force --sign - "$APP_DIR"
fi
touch "$APP_DIR"

echo "Installed $APP_DIR"
