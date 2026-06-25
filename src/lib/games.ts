// Saved games — real persistence (AsyncStorage) + helpers for thumbnails and opening a game.

import { router } from 'expo-router';
import { loadGames, saveGames } from '@/lib/storage';
import { setScan } from '@/lib/scanStore';
import { fenToPos, computeLinePositions, isValidFen } from '@/lib/board';
import { STD_FEN, STARTING_FEN } from '@/constants/chess';
import type { Position, SavedGame } from '@/types/chess';

export { loadGames };

// Load a saved game into the scan store and open the review screen. ANY game with moves (a score
// sheet OR a played-out scan from "play forward") opens as a steppable game from its start position;
// a bare scan opens as a position. A corrupt FEN falls back to the standard start so open never crashes.
export function openGame(g: SavedGame): void {
  const start = isValidFen(g.startFen) ? (g.startFen as string) : STARTING_FEN;
  // Carry the game's id + stored metadata so the review screen can UPDATE it on re-save (not duplicate)
  // and pre-fill the Save dialog (an edit preserves event/site/round/players/result).
  const saved = {
    title: g.title, event: g.event, site: g.site, date: g.date,
    round: g.round, white: g.white, black: g.black, result: g.result,
  };
  if (g.plies?.length) {
    setScan({ mode: 'sheet', plies: g.plies, result: g.result, fen: start, editId: g.id, saved });
    router.push({ pathname: '/review', params: { mode: 'sheet', title: g.title, fen: start } });
    return;
  }
  setScan({ mode: 'position', fen: start, editId: g.id, saved });
  router.push({ pathname: '/review', params: { mode: 'position', title: g.title, fen: start } });
}

export function shortDate(ms: number): string {
  try {
    return new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return '';
  }
}

export function newGameId(): string {
  return `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
}

// Keep the persisted library bounded: all games live under one AsyncStorage key, so an unbounded
// array means an ever-growing O(n) rewrite per save and (on Android) the single-row read ceiling.
// 500 is far above any realistic club user's library.
const MAX_SAVED_GAMES = 500;

// Upsert by id: persists the game, REPLACING an existing one with the same id (an edit) instead of
// adding a duplicate, or prepending a brand-new game (newest first). Returns false if the write failed.
export async function addGame(g: SavedGame): Promise<boolean> {
  const games = await loadGames();
  const i = games.findIndex((x) => x.id === g.id);
  if (i >= 0) games[i] = g;        // editing an existing game → update in place (keep its list position)
  else games.unshift(g);           // new game → newest first
  return saveGames(games.slice(0, MAX_SAVED_GAMES));
}

// Returns the remaining games, plus whether the delete actually persisted.
export async function deleteGame(id: string): Promise<{ games: SavedGame[]; ok: boolean }> {
  const games = (await loadGames()).filter((g) => g.id !== id);
  const ok = await saveGames(games);
  return { games, ok };
}

// Board thumbnail for a saved game: final position for a sheet, the scanned FEN for a position.
// Runs eagerly for EVERY card on the Home/Saved grids, so a single malformed ply (corrupt/legacy
// data) must not throw — it would otherwise crash the whole grid render. Any failure → start pos.
export function boardForGame(g: SavedGame): { pos: Position; arrow?: [string, string] } {
  try {
    // Any game with moves → show the FINAL position, replayed from its start (standard or scanned FEN).
    if (g.plies && g.plies.length) {
      const base = isValidFen(g.startFen) ? fenToPos(g.startFen as string) : fenToPos(STD_FEN);
      const positions = computeLinePositions(base, g.plies);
      return { pos: positions[positions.length - 1] };
    }
    if (isValidFen(g.startFen)) return { pos: fenToPos(g.startFen as string) };
  } catch {
    /* malformed ply/FEN — fall through to the standard start position below */
  }
  return { pos: fenToPos(STD_FEN) };
}
