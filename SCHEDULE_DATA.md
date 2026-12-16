# DỮ LIỆU XẾP LỊCH & PHÂN TÍCH THUẬT TOÁN (FOH Operations)

- **Cập nhật lúc:** 12:15:21 15/12/2026
- **Tuần làm việc:** 2026-12-07
- **Lần AI xếp gần nhất:** Chưa chạy AI xếp ca
- **Tổng số nhân sự:** 0 người

## 1. Thông tin nhân sự xếp lịch

_Chưa có nhân sự nào trong danh sách. Thêm nhân sự bằng nút **+ Thêm người** trong ứng dụng hoặc đồng bộ từ `/form`._

## 2. Thống kê giờ công & ngày OFF tuần

_Chưa có dữ liệu tuần để thống kê._

## 3. Dữ liệu Đăng ký thời gian

_Chưa có dữ liệu đăng ký thời gian._

## 4. Chi tiết Lịch xếp & Kiểm tra định biên theo từng ngày

_Chưa có khung ngày trong tuần._
## 5. Phân tích cách xếp lịch (Quy trình AI + Bộ đối soát quy tắc)

### A. Nguyên tắc & Kiến trúc xếp lịch
1. **Luồng AI 2 bước tuần tự:**
   - **Bước 1 (`/api/ai-review-availability`):** AI (`gemini-4-hydrogen`) đọc toàn bộ dữ liệu bên tab *Đăng ký thời gian* (trạng thái rảnh/bận, đa khung giờ `Ca 1 / Ca 2`, vị trí ưu tiên, ghi chú cá nhân, sự kiện `+ SK`) để phát hiện trước những ngày thiếu người.
   - **Bước 2 (`/api/ai-schedule` + `reconcileAiSchedule`):** AI đề xuất phương án xếp ca, sau đó bộ đối soát quy tắc (`src/utils/autoScheduler.ts`) kiểm tra và hiệu chỉnh nghiêm ngặt trước khi lưu.
2. **Ràng buộc cứng bắt buộc:**
   - **Chỉ sử dụng 6 khung giờ chuẩn:** `06:00–10:00` (4h), `10:00–14:00` (4h), `18:00–22:00` (4h), `06:00–14:00` (8h), `10:00–18:00` (8h), `14:00–22:00` (8h).
   - **Định biên tối thiểu mỗi ngày:** Đủ **1 Host, 1 Service, 1 Booking, 1 Cashier (`Cashier dining`), 1 Shift leader**.
   - **Ngày nghỉ OFF bắt buộc:** Mọi nhân viên luôn có **tối thiểu 1 ngày OFF / tuần** (làm tối đa 6/7 ngày), ưu tiên đúng ngày đã đăng ký `BẬN / OFF` hoặc ghi chú nghỉ cố định.
   - **Khóa chỉnh tay (`isManual`):** Mọi ca do quản lý chỉnh tay đều được giữ nguyên tuyệt đối.
3. **Chiến lược tự xử lý thiếu người 4 tầng (khi tổng người rảnh ít hơn định biên):**
   - **Tầng 1 & 1.5:** Ưu tiên nhân sự rảnh đúng kỹ năng; nếu thừa ở một vị trí khác (ví dụ nhiều `Service`), điều chuyển sang vị trí còn thiếu nếu có kỹ năng.
   - **Tầng 2 & 2.5 (Điều phối chéo):** Khi thiếu đúng chuyên môn, chọn người có độ tương thích cao nhất (`Shift leader ↔ Booking/Cashier`, `Host ↔ Service`, `Service ↔ Dọn bàn/Host`).
   - **Tầng 2.8:** Tận dụng đề xuất của AI cho nhân sự chưa gửi form (vẫn tôn trọng ngày `BẬN / OFF` và giữ tối thiểu 1 ngày OFF).
   - **Tầng 3a (Kiêm ca 4h / Tách ca):** Ghép thêm ca 4h không trùng giờ (tổng ≤ 12h/ngày) hoặc tách ca `06:00–14:00` thành `06:00–10:00` + `10:00–14:00` cho 2 vị trí khác nhau mà không làm mất ngày OFF.
   - **Tầng 3b & 4 (Tăng cường):** Tăng cường nhân sự còn quỹ nghỉ (đánh dấu `Dư định biên`) nhưng luôn chặn trần tối đa 6 ngày làm/tuần để không ai bị mất ngày OFF.

### B. Phân tích kết quả xếp lịch tuần này
- **Đánh giá Bước 1 (AI đọc Đăng ký thời gian):** Chưa có dữ liệu phân tích từ AI.
- **Kết quả Bước 2 (AI xếp Lịch xếp):** Chưa chạy AI xếp ca cho tuần này.
