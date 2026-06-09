// Saved games — real persistence (AsyncStorage) + helpers for thumbnails and opening a game.

import { router } from 'expo-router';
import { loadGames, saveGames } from '@/lib/storage';
import { setScan } from '@/lib/scanStore';
import { fenToPos, computeLinePositions, isValidFen } from '@/lib/board';
import { STD_FEN } from '@/constants/chess';
import type { Position, SavedGame } from '@/types/chess';

export { loadGames };

// Load a saved game into the scan store and open the review screen. A corrupt position FEN
// (old schema, truncated write) falls back to the standard start so we never crash on open.
export function openGame(g: SavedGame): void {
  if (g.type === 'S') {
    setScan({ mode: 'sheet', plies: g.plies ?? [], result: g.result });
    router.push({ pathname: '/review', params: { mode: 'sheet', title: g.title } });
    return;
  }
  const fen = isValidFen(g.startFen) ? (g.startFen as string) : `${STD_FEN} w - - 0 1`;
  setScan({ mode: 'position', fen });
  router.push({ pathname: '/review', params: { mode: 'position', title: g.title, fen } });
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

// Returns true if the game was persisted; false if the write failed (so the UI can warn).
export async function addGame(g: SavedGame): Promise<boolean> {
  const games = await loadGames();
  games.unshift(g);
  return saveGames(games);
}

// Returns the remaining games, plus whether the delete actually persisted.
export async function deleteGame(id: string): Promise<{ games: SavedGame[]; ok: boolean }> {
  const games = (await loadGames()).filter((g) => g.id !== id);
  const ok = await saveGames(games);
  return { games, ok };
}

// Board thumbnail for a saved game: final position for a sheet, the scanned FEN for a position.
export function boardForGame(g: SavedGame): { pos: Position; arrow?: [string, string] } {
  if (g.type === 'S' && g.plies && g.plies.length) {
    const positions = computeLinePositions(fenToPos(STD_FEN), g.plies);
    return { pos: positions[positions.length - 1] };
  }
  if (isValidFen(g.startFen)) return { pos: fenToPos(g.startFen as string) };
  return { pos: fenToPos(STD_FEN) };
}
