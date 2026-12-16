# BÁO LỖI & CHẨN ĐOÁN SỰ CỐ XẾP LỊCH

- **Cập nhật lúc:** 12:15:21 15/12/2026
- **Số cảnh báo nghiệp vụ hiện tại:** 0
- **Số lỗi hệ thống/AI đã ghi nhận:** 1

## 1. Lỗi & Cảnh báo nghiệp vụ trên lịch hiện tại

_Không phát hiện xung đột lịch, lỗi khung giờ hay thiếu định biên nào trên dữ liệu hiện tại._

## 2. Nhật ký lỗi hệ thống / AI / Form (gần nhất ở trên)

| Thời gian | Nguồn / API | Mã | Nội dung lỗi | Nguyên nhân & Hướng xử lý |
| --- | --- | --- | --- | --- |
| 09:52:08 15/12/2026 | /api/ai-review-availability | 503 | Lỗi khi gọi AI xếp ca: {"error":{"code":503,"message":"This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.","status":"UNAVAILABLE"}} | Máy chủ model Gemini (gemini-4-hydrogen) quá tải tạm thời (503 UNAVAILABLE). Đã nâng cấp retry và tự động chuyển sang model dự phòng gemini-3.5-flash-lite. |
