# ChessCopilot — App Store Optimization (ASO)

_Copy-paste into App Store Connect. Character limits noted per field. US English locale._

> How Apple search works: it builds search phrases by **combining** words across the
> **App Name + Subtitle + Keyword field**. So do NOT repeat a word across them — every
> unique word is worth more space. Apple also auto-handles plurals and word order, so
> use singulars and don't add "chess" twice.

---

## App Name / Title  (max 30 chars)

```
ChessCopilot: Chess Scanner
```
`27/30` — leads with the brand, then the #1 head term "chess scanner".

## Subtitle  (max 30 chars)

```
Scan a board, get best move
```
`27/30` — adds "scan / board / get / move" (no overlap with the title).

## Keyword field  (max 100 chars, comma-separated, NO spaces)

```
position,fen,stockfish,analysis,engine,scoresheet,ocr,notation,pgn,photo,camera,analyzer,coach,book
```
`99/100` — every word here is NEW (not in title/subtitle). Covers position-scan,
score-sheet, engine, and "chess book" diagram intents. Do not add spaces — they waste characters.

## Promotional Text  (max 170 chars, editable anytime, NOT indexed)

```
Snap any chessboard or paper score sheet and get the best move from Stockfish — instantly, on your phone. Free to try; iPhone now, Android soon.
```
`~144/170` — use this to announce status/promos; you can change it without a new build.

---

## Description  (max 4000 chars, not indexed for search, but read by users + AI)

```
ChessCopilot turns your phone into a pocket chess coach. Point your camera at any
chessboard — a real board at the table, a screenshot, or a diagram in a book — and
ChessCopilot reads the position and shows the best move in seconds, powered by the
Stockfish engine.

It also reads paper. Scan a handwritten or printed score sheet from your last
tournament game and ChessCopilot rebuilds the whole game, then reviews every move to
show you exactly where it was won or lost.

Everything runs on your phone. The Stockfish engine works 100% offline, no account is
required, and your games stay on your device.

SCAN A POSITION
• Reads real, physical boards photographed at an angle — tilted and shadowed is fine
• Works on screenshots from Lichess, Chess.com, streams, and puzzles
• Reads printed diagrams from books and magazines
• Outputs the FEN, the best move, the evaluation, and the top engine lines
• "Play from here" to explore the position move by move

DIGITIZE A SCORE SHEET
• Reads handwritten and printed tournament score sheets
• Validates the game and flags any uncertain move to fix in one tap
• Full move-by-move engine review — see your blunders and turning points
• Export as PGN or open straight in Lichess and Chess.com

BUILT FOR CLUB PLAYERS
• Powered by Stockfish, the world-class engine
• On-device and offline — no waiting on a server, nothing uploaded
• No account, no clutter — just the answer

Free to download and try, with an optional subscription for unlimited scans.
Available now on iPhone; Android coming soon.
```

## What's New / Release Notes  (for the release)

```
First release! Scan any chessboard or paper score sheet and get instant Stockfish
analysis — the best move, the evaluation, and a full game review, all on your phone.
Thanks for trying ChessCopilot. Have feedback? support@chesscopilot.org
```

---

## Screenshot captions  (first 2 are the most important — they sell the app in search)

1. Scan any board — even at an angle
2. See the best move in seconds
3. Powered by the Stockfish engine
4. Turn a paper score sheet into a game
5. Review every move · find your blunders
6. Works offline · no account

Order matters: put the **physical-board scan → best move** as screenshot 1, and the
**score-sheet → review** as screenshot 2. Those are the two things competitors can't do.

---

## Ratings strategy (the #1 lever — you currently have 0)

- Add an in-app rating prompt (StoreKit `SKStoreReviewController` / Expo StoreReview)
  that fires **after a successful, satisfying moment** — e.g. right after the user
  scans a board and sees the best move, on the 2nd or 3rd successful scan (never on launch,
  never after an error).
- Ratings feed both App Store ranking AND the website's E-E-A-T. Once you have real
  ratings, add `aggregateRating` to the landing-page schema.

## Category & localization
- Primary category: **Games › Board** (or **Education** if you want less game-competition —
  test both). Secondary: the other one.
- You support Vietnamese in-app: add a **vi** localization in App Store Connect later with a
  translated title/subtitle/keywords to capture VN search separately (free extra keyword space).
