# Bối cảnh dự án

Bot phục vụ **một cộng đồng giải trí tổng hợp**. Thành viên tích lũy tu vi qua sinh hoạt trên Discord, nhận role và tham gia trò chơi. Ưu tiên trải nghiệm dễ hiểu cho người mới. Chỉ mở rộng RPG khi có nhu cầu cụ thể.

## Đọc tài liệu theo mục đích

| Cần tìm | Tài liệu |
| --- | --- |
| Cài đặt, biến môi trường và vận hành | [README](README.md) |
| Quy tắc làm việc, Git và kiểm thử | [AGENTS](AGENTS.md) |
| Cơ chế, thông số và ví dụ | [Thiết kế gameplay](GAME_DESIGN.md) |
| Thứ tự phát triển và quyết định còn mở | [Lộ trình](ROADMAP.md) |
| Công việc có thể kiểm chứng | [TODO](TODO.md) |

## Quyết định sản phẩm

- Giao diện tiếng Việt. Hỗ trợ slash và prefix, mặc định `!`. Một số lệnh cá nhân hỗ trợ DM cho thành viên server.
- Chỉ chủ bot và role admin do chủ bot chỉ định có quyền quản trị bot. Quyền quản trị Discord không tự cấp quyền này. Tách `/help` và `/helpadmin`.
- Admin chỉnh tham số thường xuyên qua `/config` hoặc panel. Dùng modal cho biểu mẫu, menu cho lựa chọn và nút cho thao tác nhanh.
- Cấp là số liên tục. Cảnh giới đặt tên cho các khoảng cấp và gắn phần thưởng role. Giữ bình cảnh, đột phá và XP dư. Ưu tiên quyết định này khi tài liệu cũ mô tả việc cắt XP.
- Chạy trên máy cá nhân. Docker là phương án chuyển sang VPS khi cần. Chủ dự án tự vận hành và deploy.

## Bản đồ mã nguồn

| Khu vực | Điểm bắt đầu |
| --- | --- |
| Khởi động, sự kiện và đăng ký | [index](src/index.ts), [registerAll](src/registerAll.ts), [events](src/events) |
| Lệnh và quyền | [dispatcher](src/core/dispatcher.ts), [permissions](src/core/permissions.ts), [componentRouter](src/core/componentRouter.ts) |
| Cấu hình, lưu trữ và sao lưu | [configKeys](src/modules/config/configKeys.ts), [Prisma](prisma/schema.prisma), [dịch vụ DB](src/db) |
| Tu luyện và thẻ hạng | [cultivation](src/modules/cultivation) |
| Tiền, cửa hàng và mini-game | [economy](src/modules/economy), [games](src/modules/games) |
| Tiện ích | [role](src/modules/rolePanels), [poll](src/modules/polls), [nhắc nhở](src/modules/reminders), [trợ giúp](src/modules/utility) |
| Tác vụ định kỳ | [scheduler](src/core/scheduler.ts), `registerScheduledTasks` trong [registerAll](src/registerAll.ts) |

## Cloudflare D1

Định hướng mới là chạy bot trên máy cá nhân, dùng D1 qua Worker có xác thực. Chọn backend bằng `DB_BACKEND`. Chế độ D1 không tạo bản sao SQLite. Xem [hướng dẫn](worker/README.md) trước khi thay đổi schema hoặc thêm thao tác dữ liệu.

## Mốc bàn giao

Bản mã `736d84e` có 42 lệnh cấp cao nhất, trong đó 5 lệnh hỗ trợ DM. Lần kiểm tra bàn giao ghi nhận 92 bài kiểm thử đạt trong 14 tệp. Đây là mốc tham chiếu. Khi cần xác định trạng thái mới nhất, kiểm tra registry, migration và bộ test hiện hành.

Các tài liệu này tổng hợp quyết định từ Antigravity cùng mã nguồn tại thời điểm bàn giao. Không cần truy cập lịch sử chat để bắt đầu. Ghi nhận thay đổi quyết định ngay trong tài liệu tương ứng.

## Dashboard quản trị

[Hướng dẫn dashboard](dashboard/README.md) mô tả Worker riêng dùng chung D1, đăng nhập Discord, các trang quản trị và cách cập nhật. Bot D1 kiểm tra cấu hình mỗi 30 giây. Ghi lịch sử cấu hình và bật tắt lệnh trên cả Discord lẫn web.
Trang Thành viên dùng migration 0005, danh bạ Discord đồng bộ và hàng đợi thao tác được bot kiểm tra lại. Chỉ chủ bot được reset một hồ sơ hoặc quản lý role đặc quyền. Xem [quy trình nâng cấp](dashboard/README.md#cập-nhật-trang-thành-viên-từ-bản-0004).
Từ migration D1 0006, chủ bot có thể [nhập và hoàn tác](dashboard/README.md#nhập-và-hoàn-tác) XP, cấp, tin nhắn và phút voice theo lô. Triển khai tính năng và xác nhận nhập dữ liệu thật là hai thao tác riêng.
