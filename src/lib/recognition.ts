// Recognition — image → FEN (position) or SAN moves (score sheet) via Gemini Flash.
// Real Gemini call when EXPO_PUBLIC_GEMINI_API_KEY is set (works in Expo Go — it's a network
// call). Falls back to the prototype mock otherwise so the flow runs without a key.

import * as ImageManipulator from 'expo-image-manipulator';
import { Image } from 'react-native';
import { FILES, SCAN_FEN } from '@/constants/chess';
import { GAME_PLIES } from '@/lib/mockData';
import type { Ply, Square } from '@/types/chess';

const API_KEY = process.env.EXPO_PUBLIC_GEMINI_API_KEY;
// Production routes Gemini through a Cloudflare Worker proxy (see worker/) that holds the API key
// server-side, so NO key ships in the .ipa. When EXPO_PUBLIC_GEMINI_PROXY_URL is set we call the
// proxy (shared X-App-Token gate, no ?key=); otherwise we fall back to a direct keyed call (handy
// for local dev in Expo Go). Either path being available is what enables real recognition.
const PROXY_URL = process.env.EXPO_PUBLIC_GEMINI_PROXY_URL?.replace(/\/$/, '');
const APP_TOKEN = process.env.EXPO_PUBLIC_APP_TOKEN;
const USE_PROXY = !!PROXY_URL;
const CAN_RECOGNIZE = !!(PROXY_URL || API_KEY);
// Gemini 3 Flash reads boards/handwriting markedly better than 2.5 Flash (measured: exact on a
// clean board in ~6s at low thinking) — the edge we need on real wooden boards vs competitors.
const MODEL_POSITION = 'gemini-3-flash-preview';
const MODEL_SHEET = 'gemini-3-flash-preview';
const endpoint = (model: string) =>
  USE_PROXY
    ? `${PROXY_URL}/v1beta/models/${model}:generateContent`
    : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

// Temps for the escalation re-read (a second Flash read + the Pro read run in parallel).
const ESCALATE_TEMPS = [0.3];

// Abort a Gemini call that hangs (slow network / stuck request) instead of making the user wait.
const REQUEST_TIMEOUT_MS = 22000;
// Auto-retry transient failures (429 rate limits, 5xx, dropped connections) so the user doesn't
// have to tap "Analyze" several times to get through.
const MAX_RETRIES = 2;
// STOPGAP (Cloudflare proxy): Smart Placement still egresses ~1-in-5 requests from an Asia PoP that
// Gemini geo-blocks ("User location is not supported", HTTP 400 — returned instantly, pre-inference).
// A fresh request usually lands on a supported colo, so we retry that specific error several times.
// REMOVE this once the proxy moves to a US-pinned host (Cloud Run us-central1 / Vercel iad1) — see RELEASE.md.
const GEO_MAX_RETRIES = 4;

// Thinking budgets. Low keeps the first read fast (~6s); the Pro escalation gets a bigger budget
// since it only runs on the hard scans. Score sheets keep a moderate budget for move-legality
// disambiguation of messy handwriting.
const POSITION_THINKING_BUDGET = 128;
const SHEET_THINKING_BUDGET = 512;

// Progress stages surfaced to the loading UI so a multi-second analyze feels responsive.
export type ScanStage = 'prepare' | 'read';

export interface RecognizedPosition {
  fen: string;          // placement + turn (e.g. "…/… w - - 0 1")
  confidence: number;
  mock: boolean;
  uncertainSquares: Square[]; // squares the ensemble didn't agree on — surface for review
  orientation?: string;  // model's read of camera side: 'white-bottom' | 'black-bottom' | 'uncertain'
  notes?: string;
}
export interface SheetMove { moveNumber: number; white?: string; black?: string }
export interface SheetMeta { white?: string; black?: string; event?: string; date?: string; round?: string }
export interface RecognizedSheet {
  moves: SheetMove[];
  result?: string;
  uncertain: number[];  // move numbers flagged by OCR
  confidence: number;
  mock: boolean;
  meta?: SheetMeta;     // header fields (player names, event, date, round) for the Save form
}

const POSITION_PROMPT = `You are reading a real chess position from a photograph.

Identify every visible chess piece by the center of its BASE, not by its head or shadow.
The photograph may contain perspective, unusual wooden pieces, glare, or a partially
played game. Do not assume the normal starting position and do not invent hidden pieces.

Return ONLY JSON:
{
  "orientation": "white-bottom" | "black-bottom" | "uncertain",
  "pieces": [
    { "square": "e1", "piece": "wK" }
  ],
  "sideToMove": "w",
  "confidence": 0.0
}

Use only wK,wQ,wR,wB,wN,wP,bK,bQ,bR,bB,bN,bP. List occupied squares only, once each.

PIECE SHAPES — tell pieces apart by SILHOUETTE, not by size alone:
- King: tallest, a CROSS or small ball-on-stem on top.
- Queen: second tallest, a CROWN with points / a coronet.
- Rook: a flat CASTLE / crenellated (battlement) top.
- Bishop: a rounded top with a SLIT / notch cut into it.
- Knight: a HORSE HEAD — the only asymmetric piece, the easiest to spot.
- Pawn: the SMALLEST piece, a plain ROUND ball on top.
A piece you label a pawn MUST be the smallest on its file — if it is tall or has a crown/cross it is
NOT a pawn (a back-rank piece misread as a pawn is the most common error).

ASSIGNING SQUARES — read off the 8x8 GRID, never off the way a piece faces:
- PIECE COLOUR DECIDES THE RANKS — this is absolute: the side where the WHITE pieces sit IS ranks
  1–2, and the side where the BLACK pieces sit IS ranks 7–8. White's home rank is rank 1, ALWAYS.
  Do this even if the board has rank NUMBERS printed on its edge — cheap boards are often labelled
  the wrong way round (e.g. an "8" printed next to the White pieces). IGNORE printed rank numbers
  for deciding which side is rank 1; the colour of the pieces is the only authority.
- PRINTED FILE LETTERS (a–h) help with LEFT/RIGHT ONLY: if file letters are printed on the edge,
  use them to get the file direction right (which side is the a-file). If no letters are visible,
  use the rule that with White nearest, the a-file is on White's left.
- The files run left→right across the image, and you MUST count columns the SAME direction on the
  near row and the far row.
- The far-side pieces are seen from BEHIND. Do NOT mirror, rotate, or flip that half: a piece in the
  Nth column from the left is on the same file whether it sits on the near row or the far row.
  (A common mistake is flipping the opponent's back rank so its king and queen swap — do not do this.)
- Output canonical coordinates with White's home rank as rank 1 and files a→h from White's left.
  Set "orientation" to "white-bottom" if the White pieces are nearest the camera, "black-bottom" if
  the Black pieces are nearest, else "uncertain" — so the app can rotate if needed.

COLOUR by the piece's own material/shade, NOT by the square it stands on. Glare or reflection on
glossy plastic does not turn a black piece white; shadow does not turn a white piece black. If a
piece's identity is genuinely uncertain, make the best visual choice but do not add extra pieces.

COUNT LIMITS — a real game CANNOT exceed these. If your list breaks any, you mis-saw: recount and
delete the duplicates/phantoms BEFORE answering:
- At most 16 pieces per colour. At most 8 pawns per colour. EXACTLY one king per colour. Usually
  one queen per colour.
- Most squares are EMPTY — when unsure, leave a square empty rather than inventing a piece.
- ONE physical piece = ONE entry. Do NOT double-count a piece because of its shadow, its
  reflection/glare on glossy plastic, or the seam/fold line across the middle of a folding board.

PROCESS — scan the grid systematically rank by rank (top row to bottom row), and within each row file
by file (left to right). Then, BEFORE you answer, COUNT your own list and verify it: ≤8 pawns and ≤16
pieces per colour, EXACTLY one king per colour. If any count is impossible, you mis-saw a piece —
re-examine that piece's shape and fix it (it is usually a tall piece wrongly called a pawn, or a
duplicate from glare) before returning.

Do not include markdown.`;

const SHEET_PROMPT = `You are an expert at reading chess score sheets (handwritten or printed). The sheet is a table with a move-number column and two move columns (White, then Black) per row. Many sheets split the game into two halves side by side (e.g. moves 1–20 on the left, 21–40 on the right) — read the LEFT block top-to-bottom first, then the RIGHT block, keeping move numbers in order.

Return ONLY JSON:
{ "moves": [{ "moveNumber": number, "white": string, "black": string }], "result": "1-0"|"0-1"|"1/2-1/2"|"*", "confidence": number, "uncertainMoves": number[], "whiteName": string, "blackName": string, "event": string, "date": string, "round": string }

HEADER (read the top of the sheet, omit any field that isn't written — empty string):
- "whiteName"/"blackName": the two players' names. "event": tournament/club name. "round": round number. "date": the game date as YYYY.MM.DD (convert any written format).

CHESS NOTATION (SAN):
- Pieces: K=King, Q=Queen, R=Rook, B=Bishop, N=Knight. A handwritten Knight may be written "N", "Kt", or look like "h". NON-ENGLISH SHEETS: Russian players write "К" (and often a Latin "K") for the KNIGHT — if a move like "Kf3"/"Kd5" is only legal as a knight, it IS a knight (output "N"). German "S"=Knight, "L"=Bishop, "T"=Rook, "D"=Queen. Always OUTPUT standard English SAN (K is King only when it is genuinely a king move). Pawn moves have NO piece letter (e.g. "e4", "exd5", "d8=Q").
- Files are lowercase a–h; ranks are 1–8. Capture = "x" (sometimes ":"). Check "+", mate "#". Promotion "=Q".
- Castling: "O-O" / "0-0" / "o-o" = kingside; "O-O-O" / "0-0-0" = queenside.
- Ignore annotation marks ("!", "?", "!?"), clock times, arrows and scribbles.

READING GUIDANCE (important for accuracy):
- Replay the game mentally as you read. When handwriting is ambiguous, choose the reading that is a LEGAL move given the moves so far — e.g. "Be5" vs "Bc5", "0" vs "O", "8" vs "B", "a" vs "d", "1" vs "7". Add that move's number to "uncertainMoves".
- Common confusions to resolve with chess logic: knight letter vs file letter; capital O (castle) vs zero; rank digits 1/7, 4/9; file letters b/h, a/d/e.
- A row may have only a White move (game ended) — omit "black" there. Do NOT invent moves that aren't on the sheet.
- "result": the score written at the bottom if present, else "*".
- "confidence": 0–1 by overall legibility.`;

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function getImageSize(uri: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    Image.getSize(
      uri,
      (width, height) => resolve({ width, height }),
      (error) => reject(error),
    );
  });
}

async function toBase64(uri: string, maxWidth = 1280, quality = 0.92): Promise<string> {
  // Score sheets pack ~40 moves of small handwriting into 4 columns — they need a much higher
  // resolution than a board (8×8) to stay legible. Caller passes a larger maxWidth for sheets.
  // `quality` (JPEG compression) is the other lever: a lower value shrinks the base64 STRING, which
  // is what fragments the Hermes JS heap on iOS (→ the SIGABRT/OOM crash) — so sheets trade a touch
  // of quality for a much smaller string.
  const { width } = await getImageSize(uri);
  const actions: ImageManipulator.Action[] =
    width > maxWidth ? [{ resize: { width: maxWidth } }] : [];
  const out = await ImageManipulator.manipulateAsync(
    uri,
    actions,
    { compress: quality, format: ImageManipulator.SaveFormat.JPEG, base64: true },
  );
  return out.base64 ?? '';
}

async function geminiOnce(model: string, prompt: string, base64: string, temperature: number, thinkingBudget: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    // Proxy path (production): no key in the request — the Worker injects it server-side; X-App-Token
    // is the shared gate it checks. Direct path (local dev): the key rides on the URL, with spoofable
    // app-identity headers as a weak Google Cloud key restriction. The proxy is the real protection —
    // no Google key ships in the .ipa, and the choke point can be rate-limited / rotated server-side.
    const url = USE_PROXY ? endpoint(model) : `${endpoint(model)}?key=${API_KEY}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: USE_PROXY
        ? { 'Content-Type': 'application/json', 'X-App-Token': APP_TOKEN ?? '' }
        : { 'Content-Type': 'application/json', 'X-Ios-Bundle-Identifier': 'com.chessscan.app', 'X-Android-Package': 'com.chessscan.app' },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: base64 } }] }],
        generationConfig: {
          responseMimeType: 'application/json', temperature,
          thinkingConfig: { thinkingBudget },
        },
      }),
    });
    if (!res.ok) {
      // A 400 with this message = the proxy egressed from a Gemini-blocked region (not a real bad
      // request). Mark it so callGemini retries (a fresh request usually hits a supported colo).
      if (res.status === 400) {
        const body = await res.text().catch(() => '');
        if (/location is not supported|FAILED_PRECONDITION/i.test(body)) throw new Error('GEMINI_GEO_BLOCKED');
      }
      throw new Error(`Gemini ${res.status}`);
    }
    const data = await res.json();
    const text: string | undefined = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini: empty response');
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

// Retry transient failures (free-tier 429 rate limits, 5xx, dropped connections, the odd bad
// JSON) with backoff — so the user doesn't have to mash the button. Total attempts = MAX_RETRIES+1.
async function callGemini(model: string, prompt: string, base64: string, temperature = 0, thinkingBudget = 0): Promise<unknown> {
  let lastErr: unknown;
  let transientTries = 0, geoTries = 0;
  // Hard cap on total attempts so a persistent failure can never loop forever.
  for (let total = 0; total < 8; total++) {
    try {
      return await geminiOnce(model, prompt, base64, temperature, thinkingBudget);
    } catch (e) {
      lastErr = e;
      // Geo-block (proxy egress region): retry quickly — the 400 is instant and a fresh request
      // usually lands on a supported colo. STOPGAP for the Cloudflare proxy; see GEO_MAX_RETRIES.
      if (String(e).includes('GEMINI_GEO_BLOCKED')) {
        if (geoTries++ >= GEO_MAX_RETRIES) break;
        await delay(200);
        continue;
      }
      // Don't retry other 4xx (429 quota / real 400) — a backoff window won't clear it, it just
      // wastes time. Retry only genuinely transient failures (5xx, dropped connection, timeout).
      if (/Gemini 4\d\d/.test(String(e)) || transientTries++ >= MAX_RETRIES) break;
      await delay(600 * transientTries); // 600ms, then 1200ms
    }
  }
  throw lastErr;
}

// Normalize one grid cell to a canonical 2-char code ('wK') or '' for empty.
function normCell(cell: unknown): string {
  if (typeof cell !== 'string') return '';
  const c = (cell ?? '').trim();
  const normalized = c[0]?.toLowerCase() + c[1]?.toUpperCase();
  return /^[wb][KQRBNP]$/.test(normalized) ? normalized : '';
}

// board[0] = rank 8, file 0 = 'a' → algebraic square.
function squareAt(r: number, f: number): Square {
  return (FILES[f] + (8 - r)) as Square;
}

function differingSquares(boards: string[][][]): Square[] {
  const uncertain: Square[] = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const values = boards.map((board) => board[r][f]);
      if (new Set(values).size > 1) uncertain.push(squareAt(r, f));
    }
  }
  return uncertain;
}

function boardAgreement(a: string[][], b: string[][]): {
  occupied: number;
  exact: number;
} {
  let occupiedUnion = 0;
  let occupiedIntersection = 0;
  let exactMatches = 0;

  for (let rank = 0; rank < 8; rank++) {
    for (let file = 0; file < 8; file++) {
      const left = a[rank][file];
      const right = b[rank][file];
      if (!left && !right) continue;
      occupiedUnion++;
      if (left && right) occupiedIntersection++;
      if (left && left === right) exactMatches++;
    }
  }

  if (!occupiedUnion) return { occupied: 0, exact: 0 };
  return {
    occupied: occupiedIntersection / occupiedUnion,
    exact: exactMatches / occupiedUnion,
  };
}

// Per-square majority vote across the ensemble reads (passed best-scored first so ties favor the
// stronger read). More robust than trusting one whole read — a piece only survives if the models
// agree on it, which kills most one-off misreads.
function consensusBoard(boards: string[][][]): string[][] {
  const out = Array.from({ length: 8 }, () => Array<string>(8).fill(''));
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const counts = new Map<string, number>();
      for (const b of boards) {
        const v = b[r][f] ?? '';
        counts.set(v, (counts.get(v) ?? 0) + 1);
      }
      let bestVal = boards[0][r][f] ?? '';
      let bestCount = -1;
      const seen = new Set<string>();
      for (const b of boards) {       // best-first order → ties resolve to the top read
        const v = b[r][f] ?? '';
        if (seen.has(v)) continue;
        seen.add(v);
        const c = counts.get(v) ?? 0;
        if (c > bestCount) { bestCount = c; bestVal = v; }
      }
      out[r][f] = bestVal;
    }
  }
  return out;
}

// Convert an 8x8 grid (board[0]=rank8, file a→h) into a FEN placement field.
function gridToFen(board: string[][], turn: 'w' | 'b'): string {
  const ranks = board.slice(0, 8).map((row) => {
    let s = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const cell = normCell(row[f]);
      if (!cell) {
        empty++;
      } else {
        if (empty) { s += empty; empty = 0; }
        const color = cell[0].toLowerCase();
        const piece = cell[1].toUpperCase();
        s += color === 'w' ? piece : piece.toLowerCase();
      }
    }
    if (empty) s += empty;
    return s || '8';
  });
  while (ranks.length < 8) ranks.push('8');
  return `${ranks.join('/')} ${turn} - - 0 1`;
}

interface PieceResponse {
  square?: unknown;
  piece?: unknown;
}

interface PositionResponse {
  pieces?: PieceResponse[];
  board?: unknown[][];
  sideToMove?: string;
  fen?: string;
  confidence?: number;
  orientation?: string;
}

function boardFromPieces(pieces: PieceResponse[] | undefined): string[][] {
  const board = Array.from({ length: 8 }, () => Array<string>(8).fill(''));

  for (const item of pieces ?? []) {
    if (typeof item.square !== 'string') continue;
    const square = item.square.toLowerCase();
    const piece = normCell(item.piece);
    if (!/^[a-h][1-8]$/.test(square) || !piece) continue;

    const file = FILES.findIndex((candidate) => candidate === square[0]);
    const rank = Number(square[1]);
    board[8 - rank][file] = piece;
  }

  return board;
}

function normalizedBoard(read: PositionResponse): string[][] | null {
  if (Array.isArray(read.pieces)) {
    return boardFromPieces(read.pieces);
  }

  if (Array.isArray(read.board) && read.board.length >= 8) {
    return Array.from({ length: 8 }, (_, rank) =>
      Array.from({ length: 8 }, (_, file) => normCell(read.board?.[rank]?.[file])),
    );
  }

  return null;
}

interface BoardQuality {
  score: number;
  pieceCount: number;
  whiteKings: number;
  blackKings: number;
}

function scoreBoard(board: string[][]): BoardQuality {
  let score = 0;
  let pieceCount = 0;
  let whiteKings = 0;
  let blackKings = 0;
  let whitePieces = 0;
  let blackPieces = 0;
  let whitePawns = 0;
  let blackPawns = 0;

  for (let rank = 0; rank < 8; rank++) {
    for (const piece of board[rank]) {
      if (!piece) continue;
      pieceCount++;
      if (piece[0] === 'w') whitePieces++;
      if (piece[0] === 'b') blackPieces++;
      if (piece === 'wK') whiteKings++;
      if (piece === 'bK') blackKings++;
      if (piece === 'wP') whitePawns++;
      if (piece === 'bP') blackPawns++;
      if ((piece === 'wP' || piece === 'bP') && (rank === 0 || rank === 7)) {
        score -= 20;
      }
    }
  }

  score += pieceCount >= 2 && pieceCount <= 32 ? 15 : -100;
  score += whiteKings === 1 ? 100 : -100 * Math.max(1, whiteKings);
  score += blackKings === 1 ? 100 : -100 * Math.max(1, blackKings);
  score += whitePieces <= 16 ? 10 : -20 * (whitePieces - 16);
  score += blackPieces <= 16 ? 10 : -20 * (blackPieces - 16);
  score += whitePawns <= 8 ? 5 : -15 * (whitePawns - 8);
  score += blackPawns <= 8 ? 5 : -15 * (blackPawns - 8);

  return { score, pieceCount, whiteKings, blackKings };
}

type Candidate = { read: PositionResponse; board: string[][]; quality: BoardQuality };

function buildCandidates(reads: PositionResponse[]): Candidate[] {
  return reads
    .map((read) => {
      const board = normalizedBoard(read);
      return board ? { read, board, quality: scoreBoard(board) } : null;
    })
    .filter((c): c is Candidate => c !== null)
    .sort((a, b) => b.quality.score - a.quality.score);
}

export async function recognizePosition(imageUri?: string, onStage?: (s: ScanStage) => void, preEncoded?: string): Promise<RecognizedPosition> {
  if (!CAN_RECOGNIZE || !imageUri) {
    await delay(1000);
    return { fen: `${SCAN_FEN} w - - 0 1`, confidence: 0.6, mock: true, uncertainSquares: [] };
  }
  onStage?.('prepare');
  // Reuse the de-warp's JPEG when the crop screen already produced one — re-encoding it here would
  // be a second lossy JPEG pass over the exact pixels the model needs. Fall back to encoding the raw
  // image only for the non-warp paths (screenshots, "whole image").
  let base64 = preEncoded || (await toBase64(imageUri, 1600));
  onStage?.('read');

  // Tier 1 — one fast Gemini 3 Flash read. Most scans stop here (~6s, cheap).
  const reads: PositionResponse[] = [];
  const first = await callGemini(MODEL_POSITION, POSITION_PROMPT, base64, 0, POSITION_THINKING_BUDGET).catch(() => null);
  if (first) reads.push(first as PositionResponse);

  let candidates = buildCandidates(reads);
  const t1 = candidates[0];
  const t1Conf = typeof t1?.read.confidence === 'number' ? t1.read.confidence : 0;
  const t1Weak = !t1 || t1.quality.whiteKings !== 1 || t1.quality.blackKings !== 1
    || t1.quality.pieceCount > 32 || t1Conf < 0.72;

  // Tier 2 — escalate ONLY when the first read looks shaky: ONE more Flash read to cross-check and
  // surface disagreements. (We deliberately do NOT call Gemini 3 Pro here: on hard real-board photos
  // it rarely fixed the read but cost ~5× — burning money for no gain. Flash + the manual editor is
  // the better trade-off.)
  if (t1Weak) {
    const settled = await Promise.allSettled(
      ESCALATE_TEMPS.map((temp) => callGemini(MODEL_POSITION, POSITION_PROMPT, base64, temp, POSITION_THINKING_BUDGET)),
    );
    for (const s of settled) if (s.status === 'fulfilled') reads.push(s.value as PositionResponse);
    candidates = buildCandidates(reads);
  }

  // The image is done with — drop the multi-MB base64 string NOW (before the vote/consensus/FEN
  // tail) so it isn't pinned in the Hermes JS heap alongside downstream allocations. Large base64
  // strings churning in the old gen are what fragments the heap → the Hermes OOM (SIGABRT) crash.
  base64 = '';

  if (!candidates.length) throw new Error('Gemini: all reads failed');

  const best = candidates[0];
  // Per-square majority vote across the reads (best-first for tie-breaks); fall back to the single
  // best read if the vote yields an illegal king count.
  let chosenBoard = best.board;
  if (candidates.length >= 2) {
    const consensus = consensusBoard(candidates.map((c) => c.board));
    const cq = scoreBoard(consensus);
    if (cq.whiteKings === 1 && cq.blackKings === 1) chosenBoard = consensus;
  }

  const chosenQuality = scoreBoard(chosenBoard);
  // A wrong king count no longer aborts the scan — we still show the best-effort board so the user
  // can fix it on Confirm (the sanity banner blocks Analyze until the kings are right).
  const kingsOk = chosenQuality.whiteKings === 1 && chosenQuality.blackKings === 1;

  const turn: 'w' | 'b' = best.read.sideToMove === 'b' ? 'b' : 'w';
  const reportedConfidence =
    typeof best.read.confidence === 'number' ? Math.max(0, Math.min(1, best.read.confidence)) : 0.7;

  let uncertain: Square[] = [];
  let confidence: number;
  if (candidates.length >= 2) {
    uncertain = differingSquares(candidates.map(({ board }) => board));
    // Trust the MEASURED agreement between independent reads, not the model's self-reported
    // confidence — at temperature 0 the self-report is near-flat and unreliable. Cross-read
    // agreement is the only signal that actually correlates with correctness here.
    const agreement = boardAgreement(candidates[0].board, candidates[1].board);
    confidence = +((agreement.occupied + agreement.exact) / 2).toFixed(2);
  } else {
    // Single read → no agreement signal to lean on. Treat as inherently uncertain (cap 0.6) so the
    // Confirm screen nudges the user to double-check rather than over-trusting one flat self-report.
    confidence = +Math.min(reportedConfidence, 0.6).toFixed(2);
  }
  if (!kingsOk) confidence = Math.min(confidence, 0.2);

  return {
    fen: gridToFen(chosenBoard, turn),
    confidence,
    mock: false,
    uncertainSquares: uncertain,
    orientation: typeof best.read.orientation === 'string' ? best.read.orientation : undefined,
  };
}

export async function recognizeScoreSheet(imageUri?: string, onStage?: (s: ScanStage) => void, preEncoded?: string): Promise<RecognizedSheet> {
  if (!CAN_RECOGNIZE || !imageUri) {
    await delay(1200);
    const moves: SheetMove[] = [];
    for (let i = 0; i < GAME_PLIES.length; i += 2) {
      moves.push({ moveNumber: i / 2 + 1, white: GAME_PLIES[i]?.san, black: GAME_PLIES[i + 1]?.san });
    }
    return { moves, result: '*', uncertain: [3, 7], confidence: 0.6, mock: true };
  }
  onStage?.('prepare');
  // Reuse the de-warp's JPEG when present (skips a second lossy encode); else encode the raw image.
  // 2000px @ q0.88 keeps small handwriting legible for Gemini 3 while capping the base64 string at
  // ~3.5MB (down from ~6MB at 2400/q0.92) — the largest single JS-heap allocation, and the main
  // driver of the Hermes old-gen fragmentation that crashes the app on iOS.
  let base64 = preEncoded || (await toBase64(imageUri, 2000, 0.88));
  onStage?.('read');
  const x = (await callGemini(MODEL_SHEET, SHEET_PROMPT, base64, 0, SHEET_THINKING_BUDGET)) as {
    moves?: SheetMove[]; result?: string; uncertainMoves?: number[]; confidence?: number;
    whiteName?: string; blackName?: string; event?: string; date?: string; round?: string;
  };
  // Sheets encode at 2400px → a ~3-6MB base64 string, the largest single JS-heap allocation in the
  // app. Drop it the moment the read returns so it isn't pinned through parsing/validation — a key
  // mitigation for the Hermes old-gen fragmentation that aborts the app (SIGABRT) on iOS.
  base64 = '';
  if (!x || !Array.isArray(x.moves)) throw new Error('Gemini: bad sheet shape');
  const clean = (s?: string) => (typeof s === 'string' && s.trim() ? s.trim() : undefined);
  // Coerce each move at the untrusted boundary. A single non-string field (e.g. the model emits
  // white:4 or an object) would otherwise reach normSan(raw).trim() in validation and throw mid-scan,
  // aborting an otherwise-readable sheet. Keep only well-formed string SANs.
  const moves: SheetMove[] = x.moves
    .filter((m): m is SheetMove => !!m && typeof m === 'object')
    .map((m) => ({
      moveNumber: typeof m.moveNumber === 'number' ? m.moveNumber : Number(m.moveNumber) || 0,
      white: typeof m.white === 'string' ? m.white : undefined,
      black: typeof m.black === 'string' ? m.black : undefined,
    }));
  return {
    moves,
    result: typeof x.result === 'string' ? x.result : undefined,
    uncertain: Array.isArray(x.uncertainMoves) ? x.uncertainMoves.filter((n) => Number.isFinite(n)) : [],
    confidence: typeof x.confidence === 'number' ? x.confidence : 0.7,
    mock: false,
    meta: {
      white: clean(x.whiteName), black: clean(x.blackName),
      event: clean(x.event), date: clean(x.date), round: clean(x.round),
    },
  };
}

export type { Ply };
