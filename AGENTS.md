# Hướng dẫn làm việc với dự án

Trao đổi bằng tiếng Việt. Đọc [bối cảnh](PROJECT_CONTEXT.md) trước khi bắt đầu, [thiết kế gameplay](GAME_DESIGN.md) khi thay đổi cơ chế và [danh sách công việc](TODO.md) khi tiếp tục việc cũ. Yêu cầu mới nhất của chủ dự án được ưu tiên.

## Quy trình đã thống nhất

1. Xem `git status -sb` và phần mã liên quan. Giữ nguyên thay đổi của người dùng. Nếu chỉ được yêu cầu review hoặc lập kế hoạch, dừng ở báo cáo.
2. Giới hạn thay đổi trong phạm vi yêu cầu. Bổ sung kiểm thử cho hành vi mới. Cập nhật tài liệu nếu quyết định hoặc hành vi thay đổi.
3. Kiểm tra diff, chạy kiểm thử phù hợp, chỉ stage tệp thuộc công việc rồi commit cục bộ. Chỉ push khi người dùng yêu cầu rõ ràng.
4. Người dùng tự khởi động lại bot và deploy. Không chạy `npm run dev`, `npm start`, `npm run deploy` hoặc khởi động container để kiểm thử. Sự kiện [ready](src/events/ready.ts) tự đăng ký lệnh khi bot kết nối.
5. Báo lại commit, kết quả kiểm tra, giới hạn chưa xác minh và bước vận hành cần thiết nếu có thay đổi lệnh hoặc schema.

## Dữ liệu và quyền riêng tư

- Coi database hiện có là dữ liệu thật. Dùng SQLite tạm riêng cho kiểm thử ghi. Không chạy reset, db push, migration hay script tính lại XP trên dữ liệu thật khi chưa có yêu cầu cụ thể.
- Với thay đổi dữ liệu, mô tả tác động, cách sao lưu và khôi phục trước khi áp dụng. Một lần cho phép reset trong quá khứ không áp dụng cho lần sau.
- Repo công khai. Không commit token, ID thực, database, bản sao lưu, log, đường dẫn cá nhân hoặc nội dung hội thoại gốc. Dùng dữ liệu giả trong ví dụ và fixture.

## Quy ước kỹ thuật

- TypeScript ESM, import nội bộ dùng đuôi `.js`. Tham khảo [skill của dự án](.agents/skills/discord-bot-architect/SKILL.md) khi làm việc với Discord. Phần deploy trong skill do người dùng thực hiện.
- Khai báo lệnh qua `defineCommand`, đăng ký tại [registerAll.ts](src/registerAll.ts). Kiểm tra cả slash và prefix, lệnh con, quyền, DM, cooldown và nội dung trợ giúp.
- Kiểm tra quyền khi xử lý từng tương tác quản trị. Với panel cần tồn tại qua restart, lưu trạng thái trong DB và đăng ký bộ xử lý theo tiền tố custom ID. Mở modal trước khi defer.
- Tách công thức thuần khỏi Discord và Prisma để kiểm thử độc lập.

## Kiểm tra

Với thay đổi mã, chạy từ thư mục gốc trên PowerShell.

```powershell
node node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
node node_modules/eslint/bin/eslint.js .
node node_modules/vitest/vitest.mjs run
```

Nếu sửa schema, kiểm tra thêm `npm.cmd exec -- prisma validate`. Nếu chỉ sửa tài liệu, kiểm tra liên kết, nội dung công khai và `git diff --cached --check`.
