# Bot Discord đa chức năng chủ đề tu tiên

Bot tiếng Việt dành cho **một máy chủ Discord**. Thành viên tích lũy tu vi khi trò chuyện, tham gia voice hoặc bế quan, rồi đột phá để lên cảnh giới. Quản trị viên có thể chỉnh luật chơi ngay trong Discord hoặc dùng dashboard khi chạy với Cloudflare D1.

Bot dùng TypeScript, discord.js v14 và Prisma. Chọn nơi lưu dữ liệu trước khi cài đặt.

| Nhu cầu | Cấu hình | Hướng dẫn |
| --- | --- | --- |
| Chạy bot và lưu dữ liệu trên cùng máy | `DB_BACKEND=sqlite` (mặc định) | [Cài đặt SQLite](#cài-đặt-sqlite) |
| Chạy bot trên máy cá nhân hoặc VPS, lưu dữ liệu trên Cloudflare | `DB_BACKEND=d1` | [Worker dữ liệu](worker/README.md) |
| Quản trị qua web bằng tài khoản Discord | Worker dashboard riêng dùng chung D1 | [Dashboard quản trị](dashboard/README.md) |

## Lệnh thường dùng

| Nhóm | Ví dụ |
| --- | --- |
| Tu luyện và xếp hạng | `/tuvi`, `/betquan`, `/dotpha`, `/bangxephang` |
| Linh thạch và vật phẩm | `/diemdanh`, `/tui`, `/chuyen`, `/tangbaocac`, `/mua`, `/tuitruvat` |
| Trò chơi | `/amduong`, `/coquan`, `/taixiu`, `/baucua`, `/blackjack`, `/vandao`, `/doanso`, `/tythi` |
| Tiện ích | `/poll`, `/remind`, `/userinfo`, `/avatar`, `/ping` |
| Quản trị | `/helpadmin`, `/config view`, `/quanlylenh`, `/canhgioi panel`, `/bangrole` |

Dùng `/help` trong máy chủ để xem các lệnh đang bật. Bot cũng nhận lệnh văn bản với tiền tố mặc định `!`. Trong tin nhắn riêng, thành viên máy chủ có thể dùng `!ping`, `!help`, `!remind`, `!tuvi` và `!tui`. Thay `!` bằng tiền tố hiện tại nếu đã đổi.

Xem [thiết kế gameplay](GAME_DESIGN.md) để hiểu cách tính cấp, giữ tu vi dư ở bình cảnh và xử lý đột phá.

## Chuẩn bị Discord

1. Tạo ứng dụng trong [Discord Developer Portal](https://discord.com/developers/applications). Lấy Application ID và tạo token trong mục **Bot**.
2. Bật **Server Members Intent** và **Message Content Intent** để bot kiểm tra thành viên, đọc lệnh văn bản và tính tu vi chat.
3. Mời bot với hai scope `bot` và `applications.commands`. Cấp quyền xem kênh, gửi tin nhắn, nhúng liên kết, đính kèm tệp và đọc lịch sử tin nhắn. Nếu cần cấp hoặc gỡ role, cấp thêm **Manage Roles** và đặt role của bot cao hơn các role cần quản lý.
4. Bật **Developer Mode** trong Discord để sao chép ID máy chủ và ID người dùng. Kiểm tra kỹ `GUILD_ID` vì bot tự rời các máy chủ khác.

## Cấu hình chung

Khuyến nghị Node.js 26 cho môi trường phát triển và kiểm thử D1. Chạy PowerShell từ thư mục gốc của repo.

```powershell
npm.cmd ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Điền các giá trị trong `.env` theo [tệp mẫu](.env.example). Giữ riêng token, khóa Worker, dữ liệu, log và bản sao lưu.

| Biến | Giá trị |
| --- | --- |
| `DISCORD_TOKEN` | Token bot |
| `CLIENT_ID` | Application ID của ứng dụng Discord |
| `GUILD_ID` | ID máy chủ duy nhất bot phục vụ |
| `OWNER_ID` | ID người dùng Discord nắm quyền chủ bot |
| `LOG_LEVEL` | Mức ghi log, mặc định `info` |
| `DB_BACKEND` | `sqlite` hoặc `d1` |
| `DATABASE_URL` | Giữ `file:../data/bot.db` cho SQLite mặc định |
| `D1_WORKER_URL`, `D1_WORKER_SECRET` | URL và khóa xác thực Worker dữ liệu khi dùng D1 |

### Cài đặt SQLite

Với **database mới**, giữ `DB_BACKEND=sqlite` rồi chạy các migration có sẵn và tạo Prisma Client. Nếu đang dùng bot, xem [quy trình cập nhật](#cập-nhật-và-sao-lưu) trước.

```powershell
npx.cmd prisma migrate deploy
npm.cmd run db:generate
```

### Cài đặt D1 và dashboard

Làm theo [hướng dẫn Worker](worker/README.md) để tạo D1, áp dụng migration SQL, cấu hình khóa và triển khai Worker dữ liệu. Đặt `DB_BACKEND=d1` và chạy `npm.cmd run db:generate`. Bot có thể đọc khóa từ `worker/.env.secret` nếu thiếu `D1_WORKER_SECRET`.

**Đổi backend không chuyển dữ liệu SQLite sang D1.** Bot dùng D1 trực tiếp qua Worker và không duy trì bản sao SQLite.

[Dashboard](dashboard/README.md) là thành phần tùy chọn. Dashboard hỗ trợ quản lý thành viên, bật tắt lệnh, xem lịch sử cấu hình, nhập và hoàn tác XP theo lô. Bot kiểm tra cấu hình D1 mỗi 30 giây. Khi chỉnh cảnh giới, chủ bot cần xem trước và xác nhận riêng để đồng bộ role cho thành viên hiện có.

## Khởi động và kiểm tra

Chỉ chạy **một tiến trình bot cho mỗi database**. Chọn một trong các cách sau.

- Phát triển trên máy cá nhân, chạy `npm.cmd run dev`.
- Chạy bản biên dịch, dùng `npm.cmd run build` rồi `npm.cmd start`.
- Dùng [Docker Compose](docker-compose.yml) với `.env` đã cấu hình, chạy `docker compose up -d --build` rồi xem log qua `docker compose logs -f`. Container gắn `./data` và `./logs` từ máy chủ. Với SQLite, container tự chạy migration khi khởi động. Với D1, cung cấp khóa qua `D1_WORKER_SECRET` và cập nhật Worker trước.

Khi kết nối, bot [tự đăng ký lệnh slash](src/events/ready.ts) cho máy chủ đã chọn. Thử `/ping`, `!ping` và `/help`. Nếu thiếu lệnh, kiểm tra `CLIENT_ID`, `GUILD_ID` và `logs/bot.log`.

## Quản trị trong Discord

Chỉ chủ bot và người có role được chủ bot chỉ định qua `/admin role-add` có quyền quản trị bot. Quyền Administrator của Discord không tự cấp quyền này. Một số thao tác chỉ dành cho chủ bot.

1. Mở `/helpadmin` và `/config view` để kiểm tra quyền, kênh thông báo và thông số trò chơi.
2. Dùng `/canhgioi panel` để thiết lập cảnh giới. Kiểm tra thứ tự role và quyền quản lý role trước khi đồng bộ.
3. Dùng `/quanlylenh` để bật hoặc tắt từng lệnh hoặc cả nhóm. Thay đổi áp dụng cho lệnh con, bí danh, slash và prefix, kể cả trong DM. Discord có thể vẫn gợi ý lệnh đã tắt. Lệnh quản trị, phiên đang mở và tác vụ định kỳ vẫn hoạt động.

## Cập nhật và sao lưu

Đợi các ván cược, phiên đột phá và đơn mua role hoàn tất. Dừng bot, tạm ngừng ghi từ dashboard và kiểm tra bản sao lưu trước khi áp dụng migration.

- **SQLite** — Khi bot còn chạy, chủ bot có thể dùng `/backup` để tạo bản sao trong `data/backups/`. Bot cũng sao lưu mỗi 24 giờ. Sau khi dừng bot, lưu riêng mã và dữ liệu cũ, cập nhật mã, chạy `npm.cmd ci`, `npx.cmd prisma migrate deploy` và `npm.cmd run db:generate`. Biên dịch lại nếu dùng bản build. Để khôi phục, dừng bot, chuyển tệp database hiện tại cùng các tệp `-wal` và `-shm` nếu có sang nơi riêng, rồi đặt bản sao đã kiểm tra vào đường dẫn database và dùng mã tương ứng.
- **D1** — Dùng Time Travel hoặc export của Cloudflare. Lệnh `/backup` chỉ hiển thị hướng dẫn. Kiểm tra đúng database và toàn bộ [migration đang chờ](worker/migrations). Đọc [quy trình nâng cấp dashboard](dashboard/README.md) trước khi cập nhật. Migration [0007](worker/migrations/0007_role_policy.sql) thêm cấu hình quyền role và cảnh giới. Cập nhật Worker dữ liệu, dashboard nếu có và bot cùng phiên bản. Dừng mọi thao tác ghi trước khi khôi phục D1.

### Khi bot bị gián đoạn

Phiên từ phiên bản chưa có sổ cược không thể tự khôi phục.

- Khi khởi động, bot hoàn số tiền đang giữ cho Blackjack và Tỷ thí chưa có kết quả, kể cả cược nhân đôi. Người chơi mở ván mới. Kết quả đã lưu sẽ không được hoàn lần nữa.
- Phí đột phá, đan dược và kết quả được lưu cùng lúc trước hiệu ứng thiên kiếp. Phiên chờ bị hủy khi dừng bot. Nếu hiệu ứng bị ngắt sau khi lưu, kết quả vẫn có hiệu lực.
- Bot xử lý lại phiên bế quan đã đến hạn. Nếu ghi thưởng thất bại, trạng thái bế quan được giữ để thử lại.
- Đơn mua role chưa rõ kết quả được đối chiếu với Discord theo lịch kiểm tra cửa hàng. Khi xác nhận chưa cấp role, bot hoàn tiền. Nếu Discord chưa phản hồi, đơn vẫn chờ. Bot thử gỡ lại role hết hạn khi lần trước lỗi.

## Phát triển và kiểm thử

Sau khi cài phụ thuộc và tạo Prisma Client, chạy từ thư mục gốc.

```powershell
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
npm.cmd run lint
npm.cmd test
```

Dùng SQLite tạm cho kiểm thử ghi. Xem cách chạy riêng [kiểm thử D1](worker/README.md) và [kiểm thử dashboard](dashboard/README.md) bằng môi trường cục bộ.

- [Bản đồ mã nguồn](PROJECT_CONTEXT.md) và [nơi đăng ký lệnh](src/registerAll.ts)
- [Lộ trình](ROADMAP.md) và [công việc còn lại](TODO.md)
- [Quy ước đóng góp](AGENTS.md)

## Giấy phép

Bạn có thể chạy, sửa đổi và chia sẻ miễn phí bot, Worker và dashboard cho mục đích phi thương mại theo [giấy phép của dự án](LICENSE). Khi chia sẻ, hãy giữ thông báo bản quyền, đính kèm giấy phép và ghi rõ các thay đổi nếu có.

**Mọi sử dụng thương mại đều cần được [UncleDuck2002](https://github.com/UncleDuck2002) cho phép trước bằng văn bản**, kể cả khi chỉ vận hành bot mà không phát hành mã. Ví dụ gồm bán bản sửa đổi, thu phí tính năng hoặc dùng bot để hỗ trợ hoạt động kinh doanh.

Các thành phần bên thứ ba giữ giấy phép riêng, bao gồm [Discord Bot Architect](.agents/skills/discord-bot-architect/LICENSE).
