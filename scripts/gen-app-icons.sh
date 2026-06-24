#!/usr/bin/env bash
# Build all app-icon assets from the ChessCopilot logo files in Logo/.
# Source logos (1024²): 2-Colors (cream king+wings on sage #607C67), Black (white on #000).
# Outputs into assets/images/. Needs ffmpeg. Run:  bash scripts/gen-app-icons.sh
set -euo pipefail
cd "$(dirname "$0")/.."
SRC2="Logo/ChessCopilot-Logo-Final-2-Colors.png"
SRCB="Logo/ChessCopilot-Logo-Final-Black.png"
OUT="assets/images"
SAGE="0x607C67"   # the logo's own background — keep icon bg identical across platforms

# iOS light + Android fallback: the full 2-colour logo, full-bleed, no alpha.
ffmpeg -y -loglevel error -i "$SRC2" -vf "format=rgb24" "$OUT/icon.png"
# iOS dark: the black logo, full-bleed.
ffmpeg -y -loglevel error -i "$SRCB" -vf "format=rgb24" "$OUT/icon-dark.png"

# Cream king+wings on transparent (key out the sage bg) → reused for foreground + splash.
ffmpeg -y -loglevel error -i "$SRC2" -vf "colorkey=$SAGE:0.22:0.06,format=rgba" /tmp/_piece_cream.png
# White king+wings on transparent (key out black) → monochrome themed icon.
ffmpeg -y -loglevel error -i "$SRCB" -vf "colorkey=0x000000:0.16:0.04,format=rgba" /tmp/_piece_white.png

# Android adaptive foreground: shrink content to ~0.84 so wing tips survive the circular mask, on a
# transparent 1024 canvas.
ffmpeg -y -loglevel error -i /tmp/_piece_cream.png \
  -vf "scale=iw*0.84:ih*0.84,pad=1024:1024:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba" \
  "$OUT/android-icon-foreground.png"
ffmpeg -y -loglevel error -i /tmp/_piece_white.png \
  -vf "scale=iw*0.84:ih*0.84,pad=1024:1024:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba" \
  "$OUT/android-icon-monochrome.png"
# Android adaptive background: solid sage, matching the iOS icon.
ffmpeg -y -loglevel error -f lavfi -i "color=c=$SAGE:s=1024x1024:d=1" -frames:v 1 -vf "format=rgb24" "$OUT/android-icon-background.png"

# Splash: cream piece, tightly cropped then padded to a 512² transparent square (sits on the sage splash bg).
ffmpeg -y -loglevel error -i /tmp/_piece_cream.png \
  -vf "crop=iw*0.78:ih*0.72:(iw-iw*0.78)/2:(ih-ih*0.72)/2,scale=420:-1,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba" \
  "$OUT/splash-icon.png"

# In-app logo mark: WHITE king+wings on transparent, tightly cropped — sits inside coloured (sage)
# badges in the UI (paywall hero, subscription status card).
ffmpeg -y -loglevel error -i /tmp/_piece_white.png \
  -vf "crop=iw*0.82:ih*0.76:(iw-iw*0.82)/2:(ih-ih*0.76)/2,scale=460:-1,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,format=rgba" \
  "$OUT/logo-mark.png"

rm -f /tmp/_piece_cream.png /tmp/_piece_white.png
echo "Wrote: icon.png icon-dark.png android-icon-{foreground,background,monochrome}.png splash-icon.png logo-mark.png"
