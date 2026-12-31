# D1 cho bot chạy trên máy cá nhân

Discord.js, bộ hẹn giờ và canvas vẫn chạy trên máy có bot. Chỉ Worker được gắn binding D1. Bot gọi HTTPS bằng khóa riêng, không cần API token Cloudflare khi hoạt động. Endpoint có thể truy cập từ Internet nhưng yêu cầu xác thực. Không đưa khóa vào URL, log, mã nguồn hoặc tin nhắn.

## Giảm lượt gọi Worker

Trong một giao dịch, bot dùng lại hàng đã đọc theo khóa chính và cập nhật bản đó sau mỗi lần ghi. Khi kết thúc giao dịch, bot bỏ bản này.

Bot giữ kết quả đọc toàn bộ `XpExclusion` và `XpMultiplier` tối đa 30 giây cho các truy vấn ngoài giao dịch. Khi bot ghi vào một trong hai bảng, bot xóa ngay kết quả đã lưu của bảng đó. Thay đổi trực tiếp trên D1 hoặc từ tiến trình khác có thể mất đến 30 giây để có hiệu lực.

## Tạo D1 trống cho môi trường phát triển

Các lệnh PowerShell dưới đây bắt đầu ở thư mục gốc. Dùng Node.js 26 như môi trường đã kiểm thử. Bỏ qua bước cài nếu đã cài. Chỉ thực hiện tạo database và khóa một lần.

```powershell
npm.cmd ci
npm.cmd ci --prefix worker
npm.cmd run db:generate
npx.cmd cf auth login
npx.cmd cf d1 create --name cultivation-bot --primary-location-hint apac
```

Chọn đúng tài khoản và lấy UUID D1 từ kết quả. Nếu database đã tồn tại, kiểm tra lại tên và ID trước khi áp dụng migration. Không dùng database chứa dữ liệu của ứng dụng khác. Không nhập file bot.db vào D1.

```powershell
$env:D1_DATABASE_ID = 'UUID_DO_CLOUDFLARE_TRA_VE'
npm.cmd run d1:secret
Set-Location worker
New-Item -Path .env.d1 -ItemType File -Value "D1_DATABASE_ID=$env:D1_DATABASE_ID"
npx.cmd cf d1 migrations apply $env:D1_DATABASE_ID --dir migrations
npx.cmd cf deploy --dry-run
npx.cmd cf deploy --secrets-file .env.secret
Set-Location ..
```

Cấu hình ưu tiên biến môi trường D1_DATABASE_ID, sau đó đọc worker/.env.d1 khi chạy từ thư mục worker. Nếu thiếu ID hợp lệ, quá trình build sẽ dừng. Git bỏ qua cả .env.d1 và .env.secret. Worker từ chối truy cập nếu thiếu BOT_SECRET. Chỉ truyền .env.secret cho --secrets-file. Tuyệt đối không truyền file .env của bot.

Khi đã thiết lập xong, chạy từ thư mục gốc để triển khai lại Worker mà không tạo lại database hay khóa.

```powershell
Set-Location worker
npx.cmd cf deploy --secrets-file .env.secret
Set-Location ..
```

## Cập nhật bảng quản lý lệnh

Migration `0003_disabled_commands.sql` thêm cột `GuildConfig.disabledCommands` chứa danh sách tên lệnh tắt, mặc định `[]`. Không xóa dữ liệu. Dừng bot và lưu mốc Time Travel của D1 trước khi cập nhật. Chỉ tiếp tục nếu đúng database và danh sách migration đang chờ đúng như dự kiến. Từ thư mục gốc chạy trong PowerShell với cấu hình Worker hiện có.

```powershell
Push-Location worker
try {
  $db = node --env-file=.env.d1 -p "process.env.D1_DATABASE_ID"
  if ($LASTEXITCODE -ne 0 -or $db -notmatch '^[0-9a-fA-F-]{36}$') { throw 'Kiểm tra D1_DATABASE_ID' }
  npx.cmd cf d1 migrations apply $db --dir migrations
  if ($LASTEXITCODE -ne 0) { throw 'Migration thất bại' }
  npx.cmd cf deploy --secrets-file .env.secret
  if ($LASTEXITCODE -ne 0) { throw 'Deploy Worker thất bại' }
} finally {
  Pop-Location
}
```

Khởi động lại bot, mở `/quanlylenh`, thử tắt rồi bật lại `/ping`. Nếu cần quay lại, dùng bản bot và Worker trước đó, giữ nguyên cột bổ sung. Bản cũ bỏ qua danh sách tắt. Chỉ khôi phục D1 từ mốc Time Travel nếu dữ liệu cần phục hồi vì thao tác này cũng hoàn tác các thay đổi khác sau mốc đó.

## Chuyển bot sang D1

Dừng bot cũ sau khi các phiên chơi kết thúc. Giữ nguyên file SQLite cũ. Thêm hoặc sửa các biến trong .env ở gốc dự án, giữ nguyên token Discord và ID đã có.

```dotenv
DB_BACKEND=d1
D1_WORKER_URL=https://cultivation-d1.<subdomain>.workers.dev
```

Dùng URL thật từ lệnh deploy. Trên máy cá nhân bot đọc BOT_SECRET từ worker/.env.secret. Nếu không có file này (ví dụ Docker), cung cấp cùng giá trị qua D1_WORKER_SECRET. Biến môi trường được ưu tiên. Không gửi khóa qua chat.

Chủ dự án tự khởi động bot. Kiểm tra log kết nối D1, cấu hình, ví và XP với tài khoản thử. Bot sẽ tạo cấu hình mặc định trên D1 mới. Quyền admin, cảnh giới, ví và các phiên từ SQLite cũ không tự chuyển. SQLite và D1 độc lập. Muốn quay lại, dừng bot, đặt DB_BACKEND=sqlite, kiểm tra migration SQLite và khởi động lại. Các thay đổi trên D1 không tự đồng bộ ngược.

## Giao dịch và vận hành

- Đường dữ liệu D1 không khởi tạo Prisma Client SQLite. Bot dùng metadata Prisma, truy vấn các dòng liên quan qua Worker và chỉ giữ các thay đổi đang chờ trong bộ nhớ của từng giao dịch. Worker giới hạn bảng, cột, toán tử và dùng tham số SQL.
- Worker kiểm tra phiên bản trong cùng D1 batch với các thay đổi. Một câu lệnh lỗi làm thất bại toàn bộ lô. Bot kiểm tra mã lần ghi khi mất phản hồi và không tự gửi lại giao dịch. Nếu không thể kiểm tra, đối chiếu lịch sử trước khi thử lại.
- Chỉ chạy một bot. Không sửa thủ công bảng trong Dashboard khi bot hoạt động vì các thao tác đó không tăng phiên bản. Khi mất kết nối, bot không tự chuyển sang SQLite. Nhiều lượt HTTPS có thể làm tăng độ trễ, cần đo thực tế trước khi mở rộng.
- Trong chế độ D1, lịch sao lưu SQLite bị tắt. Dùng Time Travel hoặc export của Cloudflare. Lệnh /backup hiển thị hướng dẫn thay cho tạo file.
- Mỗi thay đổi schema cần migration SQL mới trong worker/migrations, cập nhật Prisma và chạy npm run db:generate rồi npm run d1:tables. Không chạy Prisma migrate lên D1. Lớp truy cập chỉ hỗ trợ các thao tác bot đang dùng. Bổ sung kiểm thử trước khi dùng thêm tính năng Prisma.

## Kiểm thử cục bộ

```powershell
npm.cmd test
$env:TEST_D1='1'
try {
  node node_modules/vitest/vitest.mjs run tests/d1.test.ts tests/xpPersistence.test.ts --testTimeout=20000 --hookTimeout=20000
} finally {
  Remove-Item Env:TEST_D1
}
```

Các kiểm thử D1 chạy Worker thật trong Miniflare với D1 mô phỏng và khóa giả. Bài kiểm tra sao lưu riêng SQLite chỉ chạy trong lượt mặc định.

## Dashboard

Xem [hướng dẫn cập nhật dashboard](../dashboard/README.md) trước khi áp dụng migration 0004. Quy trình migrations apply ở trên áp dụng tất cả migration đang chờ, kể cả 0004.
Từ bản 0004, xem [nâng cấp trang Thành viên](../dashboard/README.md#cập-nhật-trang-thành-viên-từ-bản-0004) trước khi áp dụng 0005.
Từ bản 0005, xem [nâng cấp 0006](../dashboard/README.md#nâng-cấp-từ-0005). Hai bảng mới chỉ dùng bởi API dashboard trên D1.
