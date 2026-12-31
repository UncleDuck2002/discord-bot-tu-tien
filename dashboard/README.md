# Thiên Đạo · Quản trị bot

React và Vite phục vụ năm trang từ cùng tên miền với API của Worker riêng. Chỉ chủ bot và người có role trong AdminRole được dùng. Discord OAuth2 yêu cầu `identify` và `guilds.members.read`. API kiểm tra quyền lại theo từng yêu cầu. Quyền Administrator của Discord không cấp quyền trên web.

- **Tổng quan** hiển thị lần bot báo hoạt động gần nhất, số hồ sơ tu luyện, tổng tiền trong ví (không cộng ngân hàng), số lệnh đang bật trong nhóm có thể chỉnh và năm thay đổi gần nhất.
- **Thành viên** chỉ đọc theo Discord ID. Hồ sơ tu luyện và ví có thể tồn tại riêng.
- **Cấu hình** dùng chung giới hạn tu vi, đột phá và kinh tế với `/config`. Chỉnh từng trường, kể cả tiền tố, kênh, tên và emoji tiền tệ. Lưu một mục sẽ tải lại biểu mẫu. Khi có người sửa trước, làm mới và kiểm tra lại.
- **Lệnh** chỉ cho phép đổi lệnh thường mà bot gửi lên. Áp dụng cho cả slash và prefix.
- **Lịch sử** lọc theo ID người sửa, mục và ngày. Ghi giá trị trước và sau từ web, lệnh cấu hình và panel Discord kể từ khi cập nhật. Không ghi lại thao tác xem hay truy dựng lịch sử cũ.

Bot D1 kiểm tra cấu hình và gửi phiên bản đã đọc, danh sách lệnh và kênh văn bản hoặc thông báo mỗi 30 giây khi kết nối. Sau 90 giây không có tín hiệu, web báo trạng thái chưa xác định. Khi máy bot tắt, web dùng danh sách gần nhất, thay đổi chờ bot kết nối lại. Danh sách có thể cũ nếu kênh hoặc lệnh vừa thay đổi.

## Triển khai lần đầu

Chủ dự án thực hiện các bước sau. Dùng đúng D1 của bot. Không đưa thông tin xác thực vào Git.

1. Dừng bot và tạm ngưng ghi. Lưu mốc Time Travel hoặc export D1 vào nơi riêng tư trước khi áp dụng migration. Xác nhận các migration 0001–0003 đã chạy. [0004_dashboard.sql](../worker/migrations/0004_dashboard.sql) thêm ba bảng, không sửa dữ liệu hiện có. DashboardAudit lưu ID người sửa và nội dung thay đổi đến khi được dọn thủ công. DashboardStatus giữ trạng thái mới nhất. DashboardSession lưu token Discord đã mã hóa, khóa nằm trong cookie HttpOnly Secure. Phiên hết hạn sau một giờ, xóa khi đăng xuất hoặc dọn phiên cũ ở lần đăng nhập tiếp theo.
2. Từ gốc repo chạy `npm.cmd ci`, `npm.cmd ci --prefix worker`, `npm.cmd run db:generate`, `npm.cmd ci --prefix dashboard` và `npm.cmd run build --prefix dashboard`. Với D1, dùng [quy trình migration và deploy Worker của bot](../worker/README.md#cập-nhật-bảng-quản-lý-lệnh), kiểm tra chỉ còn 0004 đang chờ. Cần cập nhật cả Worker của bot vì danh sách bảng đã đổi. Nếu dùng SQLite riêng cho bot, sao lưu trước và áp dụng migration Prisma tương ứng trên SQLite. Dashboard chỉ hỗ trợ D1.
3. Trong thư mục dashboard, sao chép `wrangler.example.json` thành `wrangler.json` (Git bỏ qua). Điền ID D1, ứng dụng Discord, server và chủ bot. Đặt ORIGIN bằng địa chỉ HTTPS chính xác của dashboard, không có dấu / cuối. Đăng ký URL chuyển hướng `https://dashboard.example.invalid/api/callback` trong Discord Developer Portal, thay tên miền bằng tên miền thật.
4. Trong thư mục dashboard chạy `npx.cmd wrangler deploy`, sau đó `npx.cmd wrangler secret put CLIENT_SECRET` và nhập **OAuth2 Client Secret** qua lời nhắc. Không dùng bot token hoặc khóa Worker của bot. Chỉ đưa thư mục dist lên làm tài nguyên tĩnh. Khi thay đổi mã, build lại trước khi deploy.
5. Khởi động lại bot. Sau một chu kỳ kiểm tra, đăng nhập thử bằng chủ bot, admin và tài khoản thường. Thử sửa một tham số trên môi trường thử nghiệm, kiểm tra trạng thái đã áp dụng, lịch sử hai chiều và khôi phục giá trị. Nếu dùng domain riêng, cấu hình route trên Cloudflare cho Worker này.

Nếu cần quay lại, ngừng ghi và tắt dashboard, khôi phục phiên bản bot và Worker trước đó. Có thể giữ nguyên ba bảng mới. Nếu phải khôi phục toàn bộ D1, dùng mốc Time Travel hoặc bản export đã lưu, kiểm tra dữ liệu trước khi mở lại. Việc khôi phục toàn bộ sẽ mất thay đổi sau mốc sao lưu. Xóa các phiên đăng nhập được khôi phục trước khi bật web trở lại.

## Kiểm thử cục bộ

Từ gốc repo, chạy Vitest theo hướng dẫn dự án. [Kiểm thử API](../tests/dashboard.test.ts) dùng D1 tạm và Discord giả. Sau khi build, chạy `python dashboard/smoke.py` với Playwright và Chrome đã cài. Bài kiểm tra dùng tài nguyên đã build và phản hồi giả, không cần chạy bot.
