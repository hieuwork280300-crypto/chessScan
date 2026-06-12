# Eval harness — đo accuracy scan

Nền móng để **đo** mọi thay đổi về accuracy trước/sau, tránh ship lùi (bài học: feature box phải revert vì không đo được). Chạy core pipeline thật (prompt của app + chess.js) trên một bộ ảnh có nhãn.

## Dùng
1. Bỏ ảnh vào `eval/images/` (vd `b1.jpg`, `s1.jpg`).
2. Khai nhãn đúng trong `eval/labels.json`:
   ```json
   {
     "boards": [
       { "file": "b1.jpg", "fen": "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R" }
     ],
     "sheets": [
       { "file": "s1.jpg", "pgn": "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6" }
     ]
   }
   ```
   - `fen`: chỉ cần **placement field** (phần đầu FEN), không cần lượt/nhập thành.
   - `pgn`: chuỗi nước chuẩn (có/không số nước đều được).
3. Chạy:
   ```bash
   node eval/run.mjs          # cả hai
   node eval/run.mjs board    # chỉ board
   node eval/run.mjs sheet    # chỉ sheet
   ```

## Đọc kết quả
- **Board:** `% ô đúng` (trên 64 ô) + số ván exact-match.
- **Sheet:** `raw % → sau-luật %` — cho thấy **tầng luật cờ (auto-correct) cứu được bao nhiêu** so với model thô. Đây là bằng chứng "model là nửa, wrapper là nửa".

## Lưu ý
- **Mỗi ảnh = 1 API call** → coi chừng quota free (20/ngày). Bắt đầu bộ ~5–10 ảnh.
- Harness **không** chạy de-warp/blur-gate (chúng nằm trong RN/WebView). Để đo tác động của de-warp, đưa thẳng ảnh ĐÃ warp vào `images/`.
- Khi chỉnh prompt trong `src/lib/recognition.ts`, harness tự đọc lại prompt mới → đo lại là biết tốt/xấu.
- Ảnh test **không commit** (xem `.gitignore`).
