# Danh sách công việc

Dấu chọn thể hiện kết quả đã xác minh. Các mục mở không tự cấp quyền sửa mã, thay đổi dữ liệu hay triển khai.

## Bàn giao

- [x] Ghi nhận mục tiêu cộng đồng, cơ chế gameplay và quy trình Git trong [bối cảnh](PROJECT_CONTEXT.md) và [hướng dẫn](AGENTS.md).
- [x] Đối chiếu mốc bàn giao với bộ kiểm thử, registry và schema.
- [ ] Chủ dự án rà soát riêng phạm vi truy cập dữ liệu lịch sử và xác nhận phương án bảo vệ bản sao lưu. Không đưa dữ liệu thật vào issue công khai.

## Yêu cầu còn mở

- [ ] Chốt phạm vi [panel bật/tắt lệnh](ROADMAP.md) với chủ dự án.
- [ ] Sau khi chốt, xây dựng panel và kiểm thử quyền, lưu trạng thái, hành vi lệnh bị tắt và đường khôi phục.

## Thiết lập nội dung do quản trị viên quyết định

- [ ] Chọn mốc đại cảnh giới, tiểu cảnh giới và role thưởng. Thử trường hợp thêm cảnh giới khi thành viên đã tích lũy XP dư.
- [ ] Xác định thời gian mong muốn để đạt các mốc đầu và cân bằng nguồn XP theo mục tiêu đó.

## Theo dõi kỹ thuật · kết quả cục bộ, chưa triển khai

| Trạng thái | Việc cần kiểm tra | Dấu hiệu hoàn thành |
| --- | --- | --- |
| Đạt trên SQLite tạm | Cấp XP đồng thời từ chat và voice | Tổng XP đúng, thưởng mỗi mốc một lần |
| Đạt trên SQLite tạm | Preset mặc định trong schema, migration và mã dự phòng | Kiểm thử DB mới và DB nâng cấp, giữ nguyên lựa chọn đã cấu hình |
| Giữ nguyên theo yêu cầu | Tỷ lệ bình cảnh bằng 0 và tiểu cảnh cuối kéo dài nhiều cấp | Test mô tả rõ XP nhận và cấp chặn |
| Đạt với Discord giả lập | Gửi nhắc nhở thất bại cả DM lẫn kênh | Thử lại sau 5 phút, giữ mốc lặp gốc |
| Cần kiểm thử | Restart giữa phiên đột phá, hết hạn role hoặc bế quan | Không ghi thưởng hoặc trừ phí hai lần |
| Đạt với dữ liệu giả | Khôi phục SQLite trong môi trường tách biệt | Kiểm tra toàn vẹn và đối chiếu số bản ghi sau phục hồi |
| Giữ nguyên theo yêu cầu | Tự đăng ký lệnh khi bot khởi động | Bot vẫn đăng ký khi kết nối. Chủ dự án tự khởi động lại và deploy thủ công khi cần |

Khi hoàn thành một mục, ghi kết quả kiểm tra và cập nhật tài liệu liên quan. Chỉ đánh dấu đã triển khai lên Discord khi chủ dự án xác nhận.
