# Bia hơi Tự Lo – Hệ thống quản lý phục vụ bàn nhà hàng bia hơi

Bài tập lớn môn Phân tích & Thiết kế hệ thống hướng đối tượng, nhóm 5 người.
Đề: **Phân tích, thiết kế và xây dựng hệ thống thông tin quản lý phục vụ bàn tại một nhà hàng bia hơi.**
Quy trình: RUP rút gọn, lặp theo tuần (OOAD: use case → phân tích BCE → thiết kế → CSDL → code).

**Hạn:** xong toàn bộ trước 13/12/2026, nộp 18/12/2026. Mốc: 06/12 thiết kế xong, 10/12 demo nội bộ luồng đón khách → thanh toán.

## Tài liệu (đọc trước khi làm)

| File | Nội dung |
| --- | --- |
| `docs/01-tong-quan-nghiep-vu.md` | Phạm vi, 6 tác nhân, khái niệm cốt lõi, 31 nghiệp vụ NV01–NV31, vòng đời trạng thái, phân tầng phạm vi, kiến trúc, 31 kịch bản nghiệm thu |
| `docs/02-quy-tac-nghiep-vu.md` | Quy tắc BR-A…BR-H, tham số P01–P20, công thức tính tiền và thuế, ma trận phân quyền |
| `docs/03-phan-cong.md` | Ai làm gì (TV1–TV5), lịch, bảng theo dõi 16 việc, cách phối hợp |

Bản gốc là Claude Doc https://claude.ai/artifact/VugDxhqJsZEFfoRrGc3zCf; các file trong `docs/` là bản xuất. Sơ đồ quy trình tổng thể và sơ đồ kiến trúc chỉ có trong doc.

**Code phải tuân theo `docs/02-quy-tac-nghiep-vu.md`.** Khi cài đặt một quy tắc, ghi mã BR trong comment/test (ví dụ `// BR-E07`). Gặp chỗ quy tắc mâu thuẫn hoặc thiếu thì hỏi, không tự đặt ra.

## Phạm vi cài đặt

- **Bắt buộc:** nhận ca, sơ đồ bàn + trạng thái, đón khách mở phiên, gọi món/gọi thêm, gửi bếp/quầy, bếp/quầy cập nhật trạng thái món, báo hết món, phục vụ, đổi/hủy món, chuyển bàn, kiểm đồ + tạm tính, thanh toán tiền mặt/chuyển khoản, dọn bàn, bàn giao ca, nhật ký thao tác, phân quyền theo vai trò; thuế suất theo nhóm món có ngày hiệu lực (phương pháp khấu trừ).
- **Nên có** (làm theo thứ tự, hết giờ thì dừng): đặt bàn cơ bản → tách hóa đơn theo món → thanh toán hỗn hợp → ghép bàn → theo dõi order tại bàn qua QR (NV31).
- **Không làm:** tầng "Mở rộng" (tách phiên, đặt cọc, hoàn tiền, QR tự gọi, gửi hóa đơn điện tử, offline) – chỉ nêu trong báo cáo. Ngoài phạm vi: kho, nhập hàng, nhà cung cấp, lương, kế toán, ghi nợ khách.

## Kiến trúc (đã chốt)

- Một ứng dụng web responsive, giao diện theo vai trò (phục vụ, bếp, quầy bia, thu ngân, quản ca).
- Backend **modular monolith**, 8 module: Tài khoản & phân quyền · Danh mục · Đặt bàn · Phiên & order · Điều phối bếp/quầy · Thanh toán · Ca & đối soát · Nhật ký & báo cáo. Mỗi module có controller/service/repository riêng; module chỉ gọi nhau qua service, không truy cập bảng của module khác.
- PostgreSQL, migration có phiên bản; HTTPS + WebSocket; Docker Compose (một lệnh chạy cả hệ thống).
- Máy chủ đặt tại quán (LAN). Demo: một laptop chạy Docker Compose, các máy khác vào cùng Wi-Fi qua IP nội bộ.
- Kỹ thuật bắt buộc: idempotency key khi gửi order (BR-B06), khóa lạc quan trên hóa đơn (BR-E12), kiểm quyền ở backend (BR-G01), nhật ký chỉ ghi thêm (BR-G05), giờ theo máy chủ (BR-G10), tham số P lưu trong bảng cấu hình.

## Tech stack

Chốt 01/12/2026: backend **NestJS** (TypeScript), frontend **React** (Vite), **PostgreSQL**, truy cập CSDL và migration bằng **Prisma**. Xác thực, phân quyền dùng `@nestjs/authentication`, `@nestjs/authorization`; kiểm tra dữ liệu vào bằng Zod.

## Lệnh

Chạy cả hệ thống (cần Docker): `docker compose up -d --build`, mở `https://<IP máy chủ>`. Tài khoản mẫu `phucvu01`, `bep01`, `quaybia01`, `thungan01`, `quanca01`, mật khẩu `Bia@2026`.

Phát triển (Node 24+):

```bash
docker compose up -d db                      # chỉ CSDL, cổng 5432 trên localhost
cd backend && cp .env.example .env && npm ci
npx prisma migrate dev                       # áp migration, tạo client; đổi schema.prisma thì chạy lại với --name <tên>
npx prisma db seed                           # dữ liệu mẫu (prisma/seed.ts)
npm run start:dev                            # API ở http://localhost:3000/api
npm test                                     # unit test (Vitest, *.spec.ts cạnh code)
npm run test:e2e                             # e2e, cần CSDL đã seed
cd ../frontend && npm ci && npm run dev      # giao diện, /api tự chuyển sang cổng 3000
```

Quy ước code backend: mỗi module trong `backend/src/<module>/` theo `docs/uml/kien-truc-goi.puml`; mọi route mặc định cần đăng nhập và phải có `@Can(Policy, 'ability')` (mẫu: `auth/role.policy.ts`); thời gian lấy từ `ClockService`, tham số P từ `ParamService`, ghi nhật ký qua `AuditService`; kiểm nhân viên đang trong ca (BR-F01) và lấy `shiftId` qua `CurrentShift` (`common/current-shift.ts`), không import `ShiftModule`. Hàm service có ghi dữ liệu nhận `tx?: Prisma.TransactionClient` làm tham số cuối; có `tx` thì không tự mở `$transaction` (thao tác ghi nhiều module dùng chung một giao dịch).

## Quy ước

- Code, tên lớp/biến/bảng: tiếng Anh. Tài liệu, báo cáo, UI: tiếng Việt.
- Ánh xạ thuật ngữ thống nhất: Bàn `Table`, Khu vực `Area`, Đặt bàn `Reservation`, Phiên phục vụ `ServiceSession`, Order `Order`, Dòng món `OrderLine`, Hóa đơn `Invoice`, Giao dịch thanh toán `Payment`, Ca `Shift`, Đơn vị bán `SaleUnit`, Món `MenuItem`, Nhóm thuế `TaxGroup`, Bàn của phiên `SessionTable`, Yêu cầu hủy `CancelRequest`, Phiếu bếp/quầy `PrepTicket`, Dòng hóa đơn `InvoiceLine`, Thuế suất `TaxRate`, Biên bản bàn giao `Handover`, Chốt ca thu ngân `CashClosing`, Nhật ký thao tác `AuditLog` (đủ lớp: `docs/uml/mo-hinh-mien.md`).
- Nhánh `feature/<tên>`, merge vào `main` qua PR, ít nhất một người review. Commit ghi mã NV/BR liên quan.
- Biểu đồ: PlantUML trong `docs/uml/*.puml`.
- Thay đổi mô hình chung (lớp miền, bảng CSDL, giao diện module) phải báo cả nhóm; TV1 hoặc TV5 cập nhật.
