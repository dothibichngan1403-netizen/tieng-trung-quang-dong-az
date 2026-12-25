# Tiếng Trung Quảng Đông A–Z • Đối Chiếu Phổ Thông (PWA)

Ứng dụng học tiếng Trung Quảng Đông giao tiếp thực chiến từ A đến Z dành cho người mới bắt đầu — tối ưu khi làm việc với đối tác **Hồng Kông, Quảng Châu, Thâm Quyến**, tích hợp **công tắc đối chiếu nhanh Tiếng Phổ thông** cho đối tác các tỉnh khác.

## 1. Tính năng nổi bật
- **Siêu nhẹ & Chạy Offline 100%:** Thuần HTML/CSS/JS, không framework nặng, tối ưu cho máy Windows RAM 8 GB.
- **Công tắc Đối Chiếu Nhanh (Sticky Bar):** Chuyển tức thì giữa `Quảng Đông` | `Song Song (Quảng ↔ Phổ)` | `Phổ Thông`.
- **9 Học phần • 92 Câu thực chiến** từ chào hỏi, danh thiếp, WeChat, số đếm/HKD/RMB, taxi/cửa khẩu, uống trà Dimsum đến hỏi hàng mẫu, MOQ, báo giá, đặt cọc 30%, giao hàng và 12 câu khẩu ngữ bản xứ.
- **6 Thanh điệu Quảng Đông (SVG Pitch Contour)** + **4 Thanh điệu Phổ thông** + **10 Quy tắc chuyển đổi vàng** + **12 Cặp bẫy từ Quảng ↔ Phổ**.
- **6 Kịch bản hội thoại** (giọng Nam/Nữ tách biệt, phát liên tục cả đoạn, ẩn/hiện tiếng Việt luyện nghe).
- **Flashcard 3D (SRS)** lưu tiến độ học bằng `localStorage` + **Trắc nghiệm 10 câu** chấm điểm và giải thích.
- **Âm thanh Dual-Engine:** Ưu tiên phát **290 file MP3 bản xứ (`edge-tts`)** đã tạo sẵn offline trong `./audio/`, tự động dự phòng sang **Web Speech API** (`zh-HK` / `zh-CN`).
- **Chế độ "Đưa đối tác xem":** Mở thẻ toàn màn hình chữ Hán cực to để đưa trực tiếp cho tài xế taxi hoặc đối tác xem.

## 2. Chạy nhanh trên Windows (Không hiện cửa sổ CMD đen)
Nháy đúp vào file:
```
mo_app_tieng_trung.vbs
```
Trình duyệt Chrome/Edge sẽ tự mở ứng dụng ở chế độ cửa sổ độc lập siêu nhẹ trên địa chỉ cục bộ `http://127.0.0.1:8088`.

## 3. Đưa lên GitHub Pages để cài làm App trên điện thoại
Toàn bộ đường dẫn trong ứng dụng đều là đường dẫn tương đối (`./`), có sẵn `.nojekyll`, `manifest.json`, `sw.js`, bộ `icons/` và `audio/`.

Đẩy toàn bộ nội dung thư mục này lên 1 repository GitHub (ví dụ `tieng-trung-quang-dong-az`), sau đó vào **Settings → Pages → Deploy from branch `main` / `(root)`**:
```powershell
git init
git add .
git commit -m "Release Cantonese A-Z PWA v1.0"
git branch -M main
git remote add origin https://github.com/<ten-tai-khoan>/tieng-trung-quang-dong-az.git
git push -u origin main
```

### Cài đặt trên điện thoại
- **iPhone / iPad (Safari):** Mở link GitHub Pages → nhấn nút **Chia sẻ (Share)** → **Thêm vào MH chính (Add to Home Screen)**.
- **Android (Chrome):** Mở link GitHub Pages → nhấn nút **Cài đặt ứng dụng** ngay trong App (hoặc menu `⋮` → **Cài đặt ứng dụng**).
- Sau khi mở App lần đầu, vào tab **Sổ Tay & Offline** → bấm **Tải toàn bộ âm thanh về máy** để học hoàn toàn không cần Internet (khi ngồi máy bay/cửa khẩu!).
