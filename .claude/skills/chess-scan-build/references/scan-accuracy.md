# Lộ trình tăng accuracy cho Scan (board + score sheet)

> Tài liệu sống. Ghi lại "ngăn xếp accuracy" của Chess Scan: tầng nào đã làm, tầng nào còn
> lại, và CÁCH làm cụ thể từng tầng — kèm những bức tường thực tế đã đụng (đừng lặp lại).

## Nguyên tắc cốt lõi
- **Model chỉ ~½ accuracy; nửa còn lại đến từ tầng bọc quanh** (pre/post-processing + luật cờ + con người).
- **Cờ vua có lợi thế không công bằng:** luật chặt → không gian đáp án cực hẹp → tự sửa được rất nhiều lỗi OCR.
- **Đã đo (đừng quên):**
  - Gemini **2.5 Flash là TRẦN** cho ảnh bàn cờ vật lý — thêm thinking budget không cứu được; Pro tốt hơn nhưng cần billing (free tier 429).
  - **Box cấp-ô của Gemini KHÔNG tin cậy** — đã thử feature "handwriting compare" theo bounding box → crop lệch hết → **đã revert**. ⇒ mọi tầng dựa vào "localize từng ô" (tách tile, re-query ô) đều dính bức tường này.
  - **Free tier = 20 request/ngày/model** → mỗi call lãng phí (ảnh mờ) rất đắt ⇒ chặn ảnh xấu = vừa tăng accuracy vừa cứu quota.

---

## Trạng thái theo tầng (✅ xong · 🟡 một phần · ❌ chưa)

### Tầng 0 — Chặn ảnh xấu lúc chụp [DÙNG CHUNG] — đòn bẩy lớn nhất, rẻ nhất
- 🟡 Overlay khung + tip "chụp thẳng từ trên" — `CornerFrame` + `cam.tipBoard`/`cam.tipSheet` trong `src/app/camera.tsx`.
- ❌ **Blur/brightness gate on-device** (CHƯA) ← ưu tiên cao nhất.
- ❌ Burst 2–3 frame, chọn frame nét nhất (thấp).

### Tầng 1 — Tiền xử lý
- ✅ Perspective de-warp 4 góc — `src/components/PerspectiveWarp.tsx` (WebView homography) + `src/app/crop.tsx`.
- ❌ Auto corner-detect (hiện user kéo tay 4 góc).
- ❌ Tách từng ô score sheet theo grid — **DÍNH TƯỜNG** (box Gemini lệch); bản "geometric grid" khả thi hơn nhưng vỡ khi layout tờ khác nhau.

### Tầng 2 — Vắt model
- ✅ Ensemble 2 lượt (temp 0 + 0.3) + trọng tài `scoreBoard` + cổng "đủ 2 vua / 2 lượt đồng thuận" — `recognizePosition` trong `src/lib/recognition.ts`.
- 🟡 Confidence per-read (có `confidence`, có cờ ô bất đồng).
- ❌ **Few-shot bằng chữ của chính user** — moat mạnh, cần data loop + proxy + lưu crop+correction theo user.
- ❌ Re-query ô confidence thấp (crop ô, phóng to, hỏi hẹp) — **dính tường** (cần localize ô).

### Tầng 3 — Luật cờ (vũ khí thật của bài này)
- **SCORE SHEET:**
  - ✅ Notation đa ngôn ngữ: K→Mã (Nga), S→Mã (Đức), L→Tượng, T→Xe, D→Hậu; ăn quân thiếu "x" — `moveVariants`/`resolveMove` trong `src/lib/validation.ts`.
  - ✅ **Legal-move auto-correct** (Levenshtein → nước hợp lệ gần nhất, có cổng chống đoán bừa: đủ gần + hơn hẳn ứng viên nhì; nước auto-fix tô vàng để duyệt) — `nearestLegalMove`/`resolveMove` trong `validation.ts`.
  - ❌ **Beam search / Viterbi cả ván** (giữ 2–3 ứng viên mỗi nước, chỉ đi nhánh hợp lệ, chọn chuỗi có tổng điểm giống-chữ cao nhất) — bản nâng cấp mạnh nhất tương lai, cần eval set + ứng viên xếp hạng từ model.
- **POSITION:**
  - ✅ Sanity vật chất: 2 vua, ≤8 tốt, ≤16 quân, tốt không ở hàng 1/8, 2 vua không chạm, sai-lượt-bị-chiếu — `positionIssues` (`validation.ts`) + `scoreBoard` (`recognition.ts`).
  - ❌ **Check định hướng a1** (đọc nhãn a–h/1–8 hoặc suy luận để bắt FEN bị lật) — hiện chỉ nhờ prompt.
- ❌ Stockfish làm prior xếp hạng ứng viên hợp lệ (eval nông depth 6–8) — marginal, thêm latency.

### Tầng 4 — Con người là tầng cuối
- ✅ Flag ô nghi (uncertain vàng / illegal đỏ) + sửa tay (bút chì mọi nước) + gợi ý CHỈ nước hợp lệ + re-validate cascade — `src/app/confirm-sheet.tsx`.
- ✅ Position: tô ô nghi (ô ensemble bất đồng) + palette sửa — `src/app/confirm-position.tsx`.
- ❌ Scan chéo 2 biên bản trắng/đen rồi ensemble (niche).

### Tầng 5 — Vòng lặp dữ liệu
- ❌ Log (ảnh → kết quả model → user sửa) qua proxy; mỗi tuần xem pattern lỗi → cập nhật prompt/few-shot. Cần proxy + volume.

---

## NỀN MÓNG bắt buộc trước (chưa có)
**Eval set ~30–50 ảnh có nhãn đúng** (board + sheet, dễ→khó), kèm script đo exact-match.
Không có nó thì mọi thay đổi ở Tầng 2–3–5 là *đoán* — không biết có thật sự tăng accuracy.
- Lưu: `eval/board/*.jpg` + `expected.json` (FEN), `eval/sheet/*.jpg` + `expected.pgn`.
- Script Node gọi đúng pipeline, in % exact-match + danh sách ô sai → so trước/sau mỗi thay đổi.

---

## Chi tiết triển khai các TODO

### [P1] Blur/quality gate — DÙNG CHUNG (cứu quota + chặn rác)
- **Vị trí:** `crop.tsx` ngay trước `processScan`, hoặc lib mới `src/lib/imageQuality.ts`.
- **Thách thức RN:** không có canvas native để lấy pixel. 2 cách:
  - (a) **WebView canvas** (tái dùng pattern `PerspectiveWarp`): vẽ ảnh nhỏ (vd 256px) lên canvas → tính **variance of Laplacian** (lọc 3×3) → ngưỡng. Chính xác hơn.
  - (b) **Heuristic rẻ:** nén JPEG ở quality cố định (expo-image-manipulator) rồi đo **kích thước file / pixel** — ảnh nét nén ra lớn hơn, mờ thì nhỏ. Thô nhưng đủ tách "mờ rõ rệt". Không cần WebView.
- **Hành vi:** dưới ngưỡng → Alert "Ảnh mờ/tối — chụp lại gần & rõ hơn", KHÔNG gọi Gemini.
- **Ngưỡng:** hiệu chỉnh trên eval set (đừng hard-code mò).

### [P1] Orientation check a1 — POSITION
- Sau khi có FEN: nếu prompt trả `orientation` (đang bị bỏ), hoặc đọc nhãn cạnh bàn, kiểm tra a1 ở góc dưới-trái của White. Nếu lệch → xoay/lật grid trước khi dựng FEN.
- Rẻ: thêm sanity "vua trắng thường ở nửa dưới khi mới khai cuộc" chỉ là heuristic yếu — ưu tiên đọc nhãn nếu có.

### [P2] Beam search — SCORE SHEET
- Cần model trả **2–3 ứng viên/nước kèm điểm** (khó với Gemini hiện tại) HOẶC tự sinh ứng viên bằng Levenshtein quanh chuỗi đọc được.
- Tại mỗi nước: lọc ứng viên **hợp lệ** ở thế hiện tại, nhân điểm giống-chữ, giữ top-k nhánh; cuối chọn chuỗi tổng điểm cao nhất.
- Biến nhiều ván "hỏng giữa chừng" thành ván hoàn chỉnh. **Chỉ làm sau khi có eval set để đo.**

### [P3] Few-shot chữ user + Data flywheel
- Cần **proxy** (Cloudflare Workers): giấu key + rate-limit + log (ảnh, model-out, user-fix).
- Sau N lần user sửa → có cặp (crop chữ user → nước đúng) → nhét 3–5 cặp vào prompt làm ví dụ → model học nét chữ riêng. Càng dùng càng đúng, đối thủ khó copy.

---

## Thứ tự ưu tiên (grounded vào ROI + quota + những gì đã biết)
1. **Eval set nhỏ** (nền để đo). ~nửa ngày.
2. **Blur/quality gate** (chặn rác, cứu quota). Cao nhất.
3. ✅ *(ĐÃ XONG)* Notation tolerance + legal-move auto-correct (score sheet).
4. **Orientation a1** (position).
5. Capture overlay "đầy khung mới cho chụp" + burst.
6. *(Cần proxy + volume)* few-shot chữ user, data flywheel, beam search.

## Lưu ý chiến lược
- Định vị sản phẩm quanh ca mạnh: **screenshot / sơ đồ phẳng** (nhanh + chính xác). Ảnh bàn cờ vật lý nghiêng = "hỗ trợ, có thể cần chỉnh tay".
- Muốn ảnh vật lý đáng tin rõ rệt → **bật billing + Pro cho position** (hoặc Pro làm trọng tài khi 2 lượt Flash bất đồng).
- Proxy là điều kiện đủ cho: giấu key (đang lộ trong bundle), rate-limit chống lạm dụng (bảo vệ biên lợi nhuận ~95%), và data flywheel.
