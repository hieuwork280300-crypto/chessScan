// Eval harness — đo accuracy scan trên một bộ ảnh có nhãn.
//   node eval/run.mjs            # chạy cả board + sheet
//   node eval/run.mjs board      # chỉ board
//   node eval/run.mjs sheet      # chỉ sheet
//
// Đọc eval/labels.json + ảnh trong eval/images/. Gọi Gemini bằng ĐÚNG prompt của app (trích từ
// src/lib/recognition.ts để không lệch), rồi báo: exact-match + per-square/per-move %, và tách
// "model thô" với "sau khi áp luật cờ" (auto-correct) để thấy rõ tầng wrapper đóng góp bao nhiêu.
//
// LƯU Ý: mỗi ảnh = 1 API call → coi chừng quota free (20/ngày). Chạy bộ nhỏ trước.

import fs from 'node:fs';
import { Chess } from 'chess.js';

const ROOT = new URL('..', import.meta.url).pathname;
const env = fs.readFileSync(ROOT + '.env', 'utf8');
const KEY = (env.match(/EXPO_PUBLIC_GEMINI_API_KEY=(.*)/) || [])[1]?.trim();
const src = fs.readFileSync(ROOT + 'src/lib/recognition.ts', 'utf8');
const POSITION_PROMPT = src.match(/const POSITION_PROMPT = `([\s\S]*?)`;/)[1];
const SHEET_PROMPT = src.match(/const SHEET_PROMPT = `([\s\S]*?)`;/)[1];
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

if (!KEY) { console.error('Thiếu EXPO_PUBLIC_GEMINI_API_KEY trong .env'); process.exit(1); }

async function gemini(prompt, b64, thinkingBudget) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3-flash-preview:generateContent?key=${KEY}`;
  const r = await fetch(url, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0, thinkingConfig: { thinkingBudget } },
    }),
  });
  if (!r.ok) throw new Error(`Gemini ${r.status}: ${(await r.text()).slice(0, 120)}`);
  const j = await r.json();
  return JSON.parse(j.candidates?.[0]?.content?.parts?.[0]?.text || '{}');
}

// ── chess-rule layer (rút gọn từ validation.ts) ──────────────────────────────
const clean = (s) => String(s).trim().replace(/[+#!?]+$/, '');
function lev(a, b) {
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let p = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) { const c = [i]; for (let j = 1; j <= n; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; }
  return p[n];
}
const ALIAS = { S: 'N', L: 'B', T: 'R', D: 'Q' };
function variants(raw) {
  const base = clean(raw); if (!base) return [];
  const heads = new Set([base]); const c0 = base[0], rest = base.slice(1);
  if (c0 === 'K') heads.add('N' + rest);
  if (ALIAS[c0?.toUpperCase()]) heads.add(ALIAS[c0.toUpperCase()] + rest);
  const out = new Set();
  for (const h of heads) { out.add(h); if (h.includes('x')) out.add(h.replace('x', '')); else { const mm = h.match(/^([NBRQK][a-h]?[1-8]?)([a-h][1-8])/); if (mm) out.add(`${mm[1]}x${mm[2]}${h.slice(mm[0].length)}`); } }
  return [...out];
}
function nearestLegal(chess, raw) {
  const t = clean(raw); if (t.length < 2) return null;
  const legal = chess.moves(); if (!legal.length) return null;
  const s = legal.map((mv) => ({ mv, d: lev(clean(mv), t) })).sort((a, b) => a.d - b.d);
  const len = Math.max(t.length, clean(s[0].mv).length), maxD = Math.max(1, Math.floor(len * 0.34));
  if (s[0].d > maxD) return null; if (s[1] && s[1].d - s[0].d < 1) return null;
  return s[0].mv;
}
function tryMove(chess, raw, useRules) {
  for (const v of variants(raw)) { try { return chess.move(v).san; } catch {} }
  if (useRules) { const g = nearestLegal(chess, raw); if (g) { try { return chess.move(g).san; } catch {} } }
  return null;
}

// ── board: pieces → FEN placement ────────────────────────────────────────────
function piecesToPlacement(pieces) {
  const board = Array.from({ length: 8 }, () => Array(8).fill(''));
  for (const it of pieces || []) {
    const sq = String(it.square || '').toLowerCase(); const pc = String(it.piece || '');
    if (!/^[a-h][1-8]$/.test(sq) || !/^[wb][kqrbnp]$/i.test(pc)) continue;
    board[8 - +sq[1]][FILES.indexOf(sq[0])] = pc[0].toLowerCase() + pc[1].toUpperCase();
  }
  return board.map((row) => { let s = '', e = 0; for (const c of row) { if (!c) { e++; } else { if (e) { s += e; e = 0; } s += c[0] === 'w' ? c[1] : c[1].toLowerCase(); } } return (s + (e || '')) || '8'; }).join('/');
}
function expandPlacement(fen) {
  return fen.split(' ')[0].split('/').map((r) => { let o = ''; for (const c of r) o += /\d/.test(c) ? '.'.repeat(+c) : c; return o.padEnd(8, '.'); });
}

async function evalBoard(item) {
  const b64 = fs.readFileSync(ROOT + 'eval/images/' + item.file).toString('base64');
  const x = await gemini(POSITION_PROMPT, b64, 512);
  const got = expandPlacement(piecesToPlacement(x.pieces || []) + ' w - - 0 1');
  const exp = expandPlacement(item.fen);
  let correct = 0; for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (got[r][c] === exp[r][c]) correct++;
  const exact = correct === 64;
  return { file: item.file, exact, pct: (correct / 64 * 100).toFixed(1) };
}

// ── sheet: moves → SAN sequence ──────────────────────────────────────────────
function expectedSans(pgn) {
  const c = new Chess(); const out = [];
  for (const tok of pgn.replace(/\d+\.(\.\.)?/g, '').replace(/\s+/g, ' ').trim().split(' ')) {
    if (!tok || /^(1-0|0-1|1\/2-1\/2|\*)$/.test(tok)) continue;
    try { out.push(c.move(tok).san); } catch { break; }
  }
  return out;
}
function readSans(moves, useRules) {
  const c = new Chess(); const out = [];
  for (const m of moves || []) for (const k of ['white', 'black']) { if (!m[k]) continue; const san = tryMove(c, m[k], useRules); if (!san) return out; out.push(san); }
  return out;
}
function matchLen(a, b) { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; }

async function evalSheet(item) {
  const b64 = fs.readFileSync(ROOT + 'eval/images/' + item.file).toString('base64');
  const x = await gemini(SHEET_PROMPT, b64, 1024);
  const exp = expectedSans(item.pgn);
  const raw = readSans(x.moves, false);
  const ruled = readSans(x.moves, true);
  const rawN = matchLen(raw, exp), ruledN = matchLen(ruled, exp);
  return {
    file: item.file, total: exp.length,
    rawPct: (exp.length ? rawN / exp.length * 100 : 0).toFixed(1),
    ruledPct: (exp.length ? ruledN / exp.length * 100 : 0).toFixed(1),
    exact: ruledN === exp.length && ruled.length === exp.length,
  };
}

// ── run ──────────────────────────────────────────────────────────────────────
const which = process.argv[2];
const labels = JSON.parse(fs.readFileSync(ROOT + 'eval/labels.json', 'utf8'));

(async () => {
  if (which !== 'sheet') {
    console.log('\n=== BOARD ===');
    let exact = 0, sumPct = 0; const items = labels.boards || [];
    for (const it of items) {
      try { const r = await evalBoard(it); exact += r.exact ? 1 : 0; sumPct += +r.pct; console.log(`  ${r.exact ? '✅' : '⚠️'} ${r.file}  ${r.pct}% ô đúng`); }
      catch (e) { console.log(`  ❌ ${it.file}  ${e.message}`); }
    }
    if (items.length) console.log(`  → exact ${exact}/${items.length}, trung bình ô đúng ${(sumPct / items.length).toFixed(1)}%`);
  }
  if (which !== 'board') {
    console.log('\n=== SCORE SHEET (raw model → sau khi áp luật) ===');
    let exact = 0, sumRaw = 0, sumRuled = 0; const items = labels.sheets || [];
    for (const it of items) {
      try { const r = await evalSheet(it); exact += r.exact ? 1 : 0; sumRaw += +r.rawPct; sumRuled += +r.ruledPct; console.log(`  ${r.exact ? '✅' : '⚠️'} ${r.file}  ${r.rawPct}% → ${r.ruledPct}%  (${r.total} nước)`); }
      catch (e) { console.log(`  ❌ ${it.file}  ${e.message}`); }
    }
    if (items.length) console.log(`  → ván đúng hoàn toàn ${exact}/${items.length}; nước đúng TB: raw ${(sumRaw / items.length).toFixed(1)}% → sau luật ${(sumRuled / items.length).toFixed(1)}%`);
  }
  console.log();
})();
