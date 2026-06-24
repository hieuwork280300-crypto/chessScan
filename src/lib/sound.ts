// Move sounds (Lichess-style): a soft click on a move, a fuller thud on a capture, a ping on a
// check. Uses expo-audio, which is a NATIVE module — so a dev build made BEFORE it was added won't
// have it linked. We therefore load it lazily inside try/catch: no sound (and never a crash) until
// the app is rebuilt with expo-audio, at which point sound just starts working.
//
// The bundled mp3s are built from a REAL wooden-chess recording — Freesound #629181 "Chess_foley"
// by Amatsuuu, license CC0 (public domain), so safe to ship in a paid app. (We deliberately do NOT
// use Lichess's own sounds: their COPYING.md marks the wooden set non-free, others AGPL / CC BY-NC.)
// move = the raw wooden "tock"; capture = pitched down + a low body thump; check = the tock + a
// subtle bright overtone. Regenerate / tweak with: python3 scripts/gen-move-sounds.py

import type { AudioPlayer } from 'expo-audio';

type Kind = 'move' | 'capture' | 'check';

const SOURCES: Record<Kind, number> = {
  move: require('../../assets/sounds/move.mp3'),
  capture: require('../../assets/sounds/capture.mp3'),
  check: require('../../assets/sounds/check.mp3'),
};

let players: Record<Kind, AudioPlayer> | null = null;
let initFailed = false;
let enabled = true;

function ensurePlayers(): void {
  if (players || initFailed) return;
  try {
    // First check the native module is actually LINKED (returns null instead of throwing) — a dev
    // build made before expo-audio was added won't have it. Only THEN load expo-audio, so we never
    // trigger its internal "native module not found" error. Rebuild the app → ExpoAudio appears →
    // sound starts working with no code change.
    const core = require('expo-modules-core') as { requireOptionalNativeModule: (n: string) => unknown };
    if (!core.requireOptionalNativeModule('ExpoAudio')) { initFailed = true; return; }
    const audio = require('expo-audio') as {
      createAudioPlayer: (src: number) => AudioPlayer;
      setAudioModeAsync: (mode: { playsInSilentMode?: boolean }) => Promise<void>;
    };
    // iOS mutes app audio when the hardware ring/silent switch is on — that's why moves were silent on
    // a real iPhone (but audible on Android/emulator, which have no such switch). Move sounds are UI
    // feedback, not media, so opt into playing through silent mode (same as Lichess/Chess.com).
    audio.setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
    players = {
      move: audio.createAudioPlayer(SOURCES.move),
      capture: audio.createAudioPlayer(SOURCES.capture),
      check: audio.createAudioPlayer(SOURCES.check),
    };
  } catch {
    initFailed = true; // anything unexpected → silently no-op, never crash
  }
}

export function setSoundEnabled(on: boolean): void {
  enabled = on;
}

// Pick the sound from the move's SAN: check/mate (+/#) → check, a capture (x) → capture, else move.
export function playMoveSound(san: string | undefined): void {
  if (!enabled || !san) return;
  ensurePlayers();
  if (!players) return;
  const kind: Kind = /[+#]/.test(san) ? 'check' : san.includes('x') ? 'capture' : 'move';
  try {
    const p = players[kind];
    p.seekTo(0);
    p.play();
  } catch {
    /* ignore transient playback errors */
  }
}
