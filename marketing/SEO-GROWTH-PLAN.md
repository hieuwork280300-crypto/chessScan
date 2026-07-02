# ChessCopilot — SEO & Growth Marketing Plan

_Last updated: 2026-07-02 · Owner: Hieu · Stage: iOS live (App Store id6780104114), Android coming soon_

Site: https://chesscopilot.org (Astro, on-page SEO done) · Audience: US club players, USCF 800–1800.

---

## 1. Positioning & moat

**One-liner:** The only app that scans BOTH a chess position (even a real, angled physical board) AND a paper score sheet, then analyzes it with Stockfish 100% on-device — no account, works offline.

Two things almost no competitor does at once. Lead with them everywhere:

| Differentiator | Who else has it |
|---|---|
| Reads **physical boards at an angle** (not just 2D diagrams/screenshots) | Rare — most rivals do 2D/screenshot only |
| **Position scan + score-sheet OCR in one app** | Competitors specialize in one or the other |
| **On-device Stockfish → works offline, no account** | Chessvision.ai / Chessify / Chess Next Move all require **online** |

> The offline + physical-board angle is the wedge. Chessvision.ai's own users note "needs to be online to work." That's our headline contrast.

---

## 2. Competitor analysis

### Position scanning
| Competitor | Strength | Weakness we exploit |
|---|---|---|
| **Chessvision.ai** (market leader, $5.99/mo, App Store id1574933453) | Brand, video-board-explorer, browser extension | Online-only; weak on real angled boards; no score-sheet OCR |
| **Chessify** | Cloud Stockfish (fast), pro audience | Online-only; pro-priced; not club-beginner friendly |
| **Chess Next Move / ChessExpert** | Web solver, PDF scan | Web-first, no polished mobile app; online-only |
| **Metatrans Chess Position Scanner** | Free, offline Bagatur engine | Weak recognition/UX; Android-centric |

### Score-sheet digitizing
| Competitor | Strength | Weakness we exploit |
|---|---|---|
| **Chess Scanner (chessscanner.com)** / **Chess Digitizer** | Dedicated OCR, PGN export | No position scanning; online |
| **Score Sheet Scanner (scoresheet.cam)** / **XChess.AI** / **ChessScan.app** | Handwriting OCR niche | Single-purpose; no on-device engine review |
| **ChessBase Chess Scanner** | Brand trust | Ecosystem lock-in, not for casual club players |

**Takeaway:** the market is split into "scan a diagram" vs "scan a score sheet" silos. ChessCopilot unifies them for the club player — that's the content and ASO angle.

---

## 3. Keyword strategy (5 clusters)

Intent tags: `T`=transactional, `C`=commercial/comparison, `I`=informational.

### Cluster A — Position scanning (core, T) → homepage + /scan
`chess scanner app` · `scan chess position from photo` · `chess board scanner` · `chess position analyzer` · `photo to FEN` · `image to FEN` · `chess board to FEN` · `chess solver from image` · `scan chessboard best move` · `chess camera app`

### Cluster B — Score-sheet digitizing (T) → /scoresheet
`chess scoresheet scanner` · `scoresheet to PGN` · `digitize chess scoresheet` · `handwritten chess notation OCR` · `scan chess notation sheet` · `tournament scoresheet app` · `chess game recorder`

### Cluster C — Engine/analysis (T/I) → homepage + blog
`best chess analysis app` · `stockfish app iphone` · `offline chess engine app` · `analyze chess game on phone` · `chess best move calculator`

### Cluster D — Comparison/alternative (C, highest convert) → /compare pages
`chessvision.ai alternative` · `chessify alternative` · `best chess scanner app` · `best app to scan chess position` · `free chess board scanner`

### Cluster E — Informational/top-funnel (I) → /blog
`what is FEN in chess` · `how to read a chess scoresheet` · `how to record a chess game` · `how to analyze your own chess games` · `chess notation guide` · `how to review a tournament game`

---

## 4. Site architecture (new pages to add)

Current: `/`, `/privacy/`, `/terms/`. Add:

```
/
├── /scan/            → landing for position scanning (Cluster A) *
├── /scoresheet/      → landing for score-sheet OCR (Cluster B) *
├── /compare/
│   ├── /chessvision-ai-alternative/   (Cluster D)
│   └── /best-chess-scanner-app/       (roundup, honest)
├── /blog/
│   ├── what-is-fen-in-chess/
│   ├── how-to-read-a-chess-scoresheet/
│   ├── how-to-analyze-your-own-chess-games/
│   └── ...
└── /tools/image-to-fen/   (OPTIONAL web lead-magnet — see §6)
```

\* If you don't want more pages yet, the FAQ + homepage sections already partially cover A/B; dedicated pages rank far better for the head terms though.

Schema per page type: homepage = MobileApplication+Organization+WebSite (done); /scan, /scoresheet = WebPage + SoftwareApplication; /compare = WebPage + FAQPage; /blog = BlogPosting/Article.

---

## 5. Content calendar — first 12 weeks

Cadence: 1 post/week is plenty for a solo dev. Front-load the high-intent comparison + how-to pieces.

| Wk | Asset | Cluster | Why |
|---|---|---|---|
| 1 | `/compare/chessvision-ai-alternative/` | D | Captures competitor brand demand; highest convert |
| 2 | Blog: **How to analyze your own chess games (with your phone)** | E→A | Broad top-funnel, links to app |
| 3 | Blog: **What is FEN? Read any chess position in 2 minutes** | E | Owns the "FEN" gap; feeds position-scan intent |
| 4 | `/scan/` dedicated landing | A | Head-term ranking for "chess scanner app" |
| 5 | Blog: **How to read a chess scoresheet (+ digitize it)** | E→B | Bridges to score-sheet feature |
| 6 | `/scoresheet/` dedicated landing | B | Head-term "chess scoresheet scanner" |
| 7 | Blog: **How to record a chess game correctly** | E | Tournament players; evergreen |
| 8 | `/compare/best-chess-scanner-app/` (honest roundup incl. us) | D | Ranks for "best chess scanner app" |
| 9 | Blog: **Reviewing a tournament game move-by-move** | E→B | Showcases score-sheet→review flow |
| 10 | Blog: **Offline chess analysis: why on-device Stockfish matters** | C | Owns our moat keyword |
| 11 | `/compare/chessify-alternative/` | D | Second competitor brand term |
| 12 | Blog: **Chess notation guide for beginners** | E | Evergreen link magnet |

Every post: 800–1500 words, one clear H1 with the keyword, an FAQ block, internal link to `/scan/` or `/scoresheet/`, and a screenshot/GIF of the app.

---

## 6. User-acquisition channels (priority order for a 0-backlink launch)

### 6.1 ASO — App Store Optimization (⭐ highest ROI right now)
The app is live; App Store search is where buyers with intent are. Do this THIS WEEK:
- **Title (30 char):** `ChessCopilot: Chess Scanner`
- **Subtitle (30 char):** `Scan a board, get best move`
- **Keyword field (100 char):** `chess,scanner,scan,board,position,fen,stockfish,analysis,scoresheet,ocr,best,move,engine,coach`
- Screenshots: first 2 must show (1) scanning an angled real board → best move, (2) score-sheet → game review. Add caption text.
- Ask early users for **ratings** (in-app prompt after a successful scan) — ratings drive both ASO rank and web E-E-A-T. This is the #1 lever; you currently have none.

### 6.2 Community seeding (fast, free, high-trust)
- **Reddit**: genuine demo posts in r/chess (1M+), r/chessbeginners, r/ChessPuzzles. Lead with a short screen-recording, not a sales pitch. One good thread → durable referral + a citable brand mention for AI search.
- **Chess.com forums**: the "Chess Scanner iOS & Android" and "app for scanning notation sheets" threads already exist and rank — reply with a helpful, honest mention.
- **YouTube**: one 60–90s demo, titled "Scan any chessboard with your phone → best move (ChessCopilot)". YouTube presence correlates strongly with AI-engine citations.

### 6.3 Product directories / launch
- **Product Hunt** launch (bundle iOS link + landing).
- **AlternativeTo** — list ChessCopilot under Chessvision.ai's "alternatives" (there's already a Chessvision alternatives page ranking).
- App directories: appadvice, Slant "best chess scanner" lists.

### 6.4 SEO (compounding, slower) — §3–5 above.

### 6.5 AI search / GEO (cheap moat)
- Finish the Cloudflare AI-bot unblock (see repo `landing/public/robots.txt` + `llms.txt` already shipped).
- The comparison + FAQ pages are what ChatGPT/Perplexity cite when asked "best app to scan a chess position." Being on AlternativeTo + Reddit + a comparison page is how you get named.

---

## 7. Implementation roadmap

**Phase 1 — Foundation (wk 1–4)**
ASO rewrite + screenshots · in-app rating prompt · Google Search Console + Bing Webmaster verified, sitemap submitted · Cloudflare AI-bot unblock · `/compare/chessvision-ai-alternative/` + `/scan/` live · GA4 (or Cloudflare Web Analytics) on landing.

**Phase 2 — Expansion (wk 5–12)**
Weekly blog + `/scoresheet/` landing · Reddit/YouTube/Product Hunt seeding · collect first 20–50 App Store ratings · add `aggregateRating` to schema once ratings exist.

**Phase 3 — Scale (mo 4–6)**
Second comparison pages · guest mentions / chess blogger outreach · optional `/tools/image-to-fen/` web lead-magnet (free scans in-browser → CTA to app; strong SEO + backlink bait) · internal-link cleanup.

**Phase 4 — Authority (mo 7–12)**
Original data post (e.g. "we analyzed N scanned games — most common club blunders") for links/PR · Android launch amplification · monitor AI citations.

---

## 8. KPI targets

| Metric | Baseline (now) | 3 mo | 6 mo | 12 mo |
|---|---|---|---|---|
| App Store ratings (count / avg) | 0 | 30 / 4.5★ | 100 / 4.5★ | 300+ / 4.6★ |
| Organic sessions / mo (site) | ~0 | 300 | 1,500 | 6,000 |
| Ranking keywords (top 20) | ~0 | 15 | 60 | 150 |
| Referring domains | 0 | 5 | 15 | 40 |
| Indexed pages | 3 | 10 | 20 | 30 |
| App installs / mo from organic+ASO | ? | 2× | 5× | 10× |

---

## 9. This week's checklist (do first)
- [ ] Rewrite App Store title/subtitle/keywords + reorder screenshots (§6.1)
- [ ] Add in-app "rate us" prompt after a successful scan
- [ ] Verify Google Search Console + submit `sitemap.xml`; same on Bing
- [ ] Turn off Cloudflare AI-bot block (so robots.txt + llms.txt take effect)
- [ ] Publish `/compare/chessvision-ai-alternative/` (I can draft it)
- [ ] Seed one honest Reddit r/chess demo post
