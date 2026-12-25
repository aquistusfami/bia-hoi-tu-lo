# Cơ sở dữ liệu – ERD, lược đồ quan hệ, migration, dữ liệu mẫu

Người phụ trách: TV5 · Việc 8 (issue #15) · Cập nhật: 10/12/2026

Nguồn: mô hình miền [`uml/mo-hinh-mien.puml`](uml/mo-hinh-mien.puml) (ghi chú [`uml/mo-hinh-mien.md`](uml/mo-hinh-mien.md)), quy tắc [`02-quy-tac-nghiep-vu.md`](02-quy-tac-nghiep-vu.md), kiến trúc [`uml/kien-truc-goi.puml`](uml/kien-truc-goi.puml). Bổ sung theo các đặc tả đã có: ánh xạ bảng của module `shift` trong thiết kế UC-F02 (TV1), đặc tả nhóm A, B.

| Sản phẩm | File |
| --- | --- |
| ERD (ký hiệu Chen) | [`uml/erd.svg`](uml/erd.svg) và [`uml/erd-tai-khoan.svg`](uml/erd-tai-khoan.svg); bản sửa được bằng draw.io: `uml/erd.drawio`, `uml/erd-tai-khoan.drawio` |
| Lược đồ quan hệ, ràng buộc | Tài liệu này, mục 3–4; dạng hình: [`uml/luoc-do-quan-he.puml`](uml/luoc-do-quan-he.puml) |
| Lược đồ Prisma | `backend/prisma/schema.prisma` |
| Migration | `backend/prisma/migrations/20261205120000_domain_model/migration.sql` (sau `20261202112911_init`), `20261206170000_invoice_payment_keys` (cột phiên bản, mã chống trùng phía thanh toán, số chai trả), `20261210120000_session_write_off` (thất thu BR-E16: lý do đóng phiên thành enum, số tiền thất thu, hóa đơn Thất thu), `20261211011836_return_request` (yêu cầu trả đồ UC-E01, BR-C08) |
| Dữ liệu mẫu | `backend/prisma/seed.ts` |

## 1. Cách chạy

```bash
docker compose up -d db                      # PostgreSQL
cd backend
npx prisma migrate dev                       # áp các migration, sinh Prisma Client
npx prisma db seed                           # dữ liệu mẫu, chạy lại nhiều lần không sao
```

CSDL đã có migration `init` thì `migrate dev` chỉ áp thêm migration mới. Môi trường chạy thật dùng `npx prisma migrate deploy`.

Tài khoản mẫu (mật khẩu `Bia@2026` hoặc biến `SEED_PASSWORD`): `phucvu01`, `phucvu02`, `bep01`, `quaybia01`, `thungan01`, `quanca01`. Quản ca có PIN `2468` (hoặc `SEED_PIN`) để thử UC-G04; các nhân viên khác có PIN `1357` (hoặc `SEED_STAFF_PIN`) để thử đăng nhập nhanh bằng PIN (UC-G01 A6). CSDL đã có phiên thì seed giữ nguyên bàn, thực đơn và dữ liệu nghiệp vụ; muốn có bộ mẫu mới phải tạo lại CSDL. Seed không sửa tài khoản đã có, nên CSDL tạo trước ngày 05/12 cần xóa `quanca01` rồi seed lại nếu muốn có PIN.

Đã chạy thử trên PostgreSQL 16: áp các migration lên CSDL trống, seed hai lần (lần hai không tạo trùng), kiểm tra các ràng buộc ở mục 4 bằng câu lệnh vi phạm (đều bị chặn).

## 2. ERD

ERD vẽ theo ký hiệu Chen, gồm 2 hình:

| Hình | File | Nội dung |
| --- | --- | --- |
| ERD chính | [`uml/erd.svg`](uml/erd.svg) | 18 thực thể nghiệp vụ, 23 mối liên kết, đủ thuộc tính |
| Liên kết tài khoản | [`uml/erd-tai-khoan.svg`](uml/erd-tai-khoan.svg) | `Account`, `AuditLog`, `Param` và 15 mối liên kết "ai thực hiện, ai duyệt" từ `Account` tới 9 thực thể |

Tách hình thứ hai vì 15 liên kết của `Account` nối tới gần như mọi phần của sơ đồ: vẽ chung thì đường cắt ngang toàn hình, giống lý do mô hình miền ghi chúng là thuộc tính `tên : Account`. Hai hình cộng lại có đủ 21 thực thể, 38 mối liên kết. Hai lớp kết hợp của mô hình miền (`SessionTable`, `InvoiceLine`) là mối liên kết có thuộc tính (`uses`, `billed in`), đúng cách Chen biểu diễn liên kết nhiều – nhiều.

Hai thực thể có thể nối bằng nhiều mối liên kết khi mỗi liên kết mang một nghĩa (một vai trò) khác nhau. `Shift` và `Handover` có `hands over` (ca giao, 1–1: mỗi ca tối đa một biên bản, mỗi biên bản bắt buộc có ca giao nên đường đôi) và `receives` (ca nhận, chưa có cho tới khi bên nhận xác nhận, đường đơn); gộp làm một thì không phân biệt được ca nào giao, ca nào nhận. Hình 2 cũng vậy: `Order` có `creates` và `sends`, `CancelRequest` có `requests`, `confirms`, `approves`. Mỗi mối liên kết thành một khóa ngoại riêng (`from_shift_id`, `to_shift_id`…).

`replaces` là liên kết đệ quy: `OrderLine` nối với chính nó, tên vai trò ghi nghiêng trên đường nối. Dòng `new` thay dòng `old` khi đổi món, làm lại, mang nhầm (BR-C05); một dòng cũ có thể được thay bởi nhiều dòng mới (đổi từng phần), mỗi dòng mới thay tối đa một dòng cũ.

Cách vẽ: thực thể xếp theo lưới hàng, cột, thực thể có liên kết với nhau đặt cạnh nhau để đường nối ngắn và không chồng chéo; thuộc tính thêm vào chỗ trống quanh thực thể. Hình ERD chính khá lớn, đưa vào báo cáo nên đặt trang ngang (landscape) cho chữ đủ to.

Hình vẽ bằng draw.io, không phải PlantUML như các biểu đồ khác, vì PlantUML (`@startchen`) không tự xếp được bố cục lưới và thuộc tính quanh thực thể. Sửa: mở file `.drawio` bằng app.diagrams.net hoặc tiện ích draw.io trong VS Code, sửa xong xuất lại `.svg`.

| Ký hiệu | Ý nghĩa |
| --- | --- |
| Hình chữ nhật (xanh) | Thực thể |
| Hình chữ nhật viền đôi | Thực thể yếu: `SaleUnit` (theo `MenuItem`), `PrepTicket` (theo `Order`), `TaxRate` (theo `TaxGroup`) |
| Hình thoi (hồng) | Mối liên kết, ghi tên liên kết |
| Hình thoi viền đôi | Mối liên kết định danh của thực thể yếu |
| Hình elip (tím) | Thuộc tính |
| Tên gạch chân liền | Thuộc tính khóa |
| Tên gạch chân nét đứt | Khóa bộ phận của thực thể yếu (`name`, `station`, `validFrom`) |
| Elip viền nét đứt | Thuộc tính suy diễn (`billable`, `amountDue`…), không lưu |
| Elip nối vào elip | Thuộc tính phức hợp: `qty` của `OrderLine` gồm số lượng theo từng trạng thái (ordered, sent, prepared, served, cancelled, returned, waived, billable); `excess` của `Payment` gồm phần chuyển khoản dư (amount, status, refundRef, refundReason) |
| Elip nối vào hình thoi | Thuộc tính của mối liên kết: `uses` (attachedAt, detachedAt), `covers` (assignedAt), `billed in` (quantity, amount) |
| `1`, `N`, `M` cạnh thực thể | Bản số (lực lượng) của liên kết: 1–1, 1–N, M–N |
| Chữ nghiêng trên đường nối | Tên vai trò trong liên kết đệ quy (`old`, `new` của `replaces`) |
| Đường đơn | Tham gia một phần: thực thể phía đó có thể không thuộc liên kết |
| Đường đôi | Tham gia toàn phần: mỗi thực thể phía đó bắt buộc thuộc liên kết (vd. mỗi `OrderLine` thuộc một `Order`) |

**Lược đồ quan hệ dạng hình** [`uml/luoc-do-quan-he.puml`](uml/luoc-do-quan-he.puml): 26 bảng với cột, `«PK»`, `«FK»`, `«UQ»`, `*` là NOT NULL; sinh từ migration nên luôn khớp CSDL. Khóa ngoại tới `account` ghi `«FK → account»` và không vẽ đường.

## 3. Ánh xạ mô hình miền sang bảng

Quy tắc ánh xạ (Lesson 14):

- Mỗi lớp thành một bảng, tên `snake_case` số ít (CLAUDE.md). Hai tên trùng từ khóa SQL đổi: `Table` → `dining_table`, `Order` → `customer_order`.
- Khóa chính là số tự tăng `id`, trừ bảng liên kết dùng khóa ghép.
- Liên kết một – nhiều thành khóa ngoại ở phía nhiều. Thuộc tính có kiểu là lớp (`createdBy : Account`, `replaces : OrderLine`…) thành khóa ngoại `…_id`.
- Liên kết nhiều – nhiều thành bảng liên kết: `holds` → `reservation_table`, `covers` → `shift_area`.
- Lớp kết hợp thành bảng: `SessionTable` → `session_table` (có `id` riêng vì một bàn gắn vào cùng phiên nhiều lần khi chuyển qua lại), `InvoiceLine` → `invoice_line` (khóa ghép).
- Hợp thành (hình thoi đặc) thành khóa ngoại `ON DELETE CASCADE`, trừ chuỗi lịch sử phục vụ `ServiceSession → Order → OrderLine → CancelRequest` (và `OrderLine → ReturnRequest`) dùng `RESTRICT` để không xóa được dòng món đã gửi, yêu cầu hủy và yêu cầu trả (BR-C07); order nháp cần xóa thì code xóa dòng trước. Liên kết thường bắt buộc dùng `RESTRICT`. Khóa ngoại có thể trống tới `account` (người gửi, xác nhận, duyệt…) cũng `RESTRICT` vì tài khoản chỉ chuyển `DISABLED`, không xóa (BR-G04); các khóa ngoại có thể trống khác dùng `SET NULL`.
- Thuộc tính phức hợp tách thành các cột thành phần: `qty` → `qty_ordered`, `qty_sent`, `qty_prepared`, `qty_served`, `qty_cancelled`, `qty_returned`, `qty_waived` (thành phần `billable` là suy diễn nên không có cột); `excess` → `excess_amount`, `excess_status`, `excess_refund_ref`, `excess_refund_reason`.
- Liên kết đệ quy thành khóa ngoại trỏ về chính bảng: `replaces` → `order_line.replaces_id`.
- Kiểu liệt kê thành enum PostgreSQL cùng tên.
- Thuộc tính suy diễn (`/qtyBillable`, `/amountDue`, `/amountPaid`, `/amount`, `/expectedByMethod`, `/difference`) không lưu, tính trong code.
- Tiền là số nguyên đồng (`INT`). Thuế suất là phần trăm `DECIMAL(5,2)`. Thời điểm là `TIMESTAMPTZ`, lấy từ `ClockService` (BR-G10).

| Lớp | Bảng | Module | Ghi chú |
| --- | --- | --- | --- |
| `Account` | `account` | auth | Có từ PR #44, không đổi |
| `Param` | `param` | common | Có từ PR #44; seed đủ P01–P20 |
| `AuditLog` | `audit_log` | audit | Có từ PR #44; `actor_id`, `approver_id` không có khóa ngoại để nhật ký không phụ thuộc tài khoản |
| `Area` | `area` | catalog | |
| `Table` | `dining_table` | catalog | |
| `TaxGroup` | `tax_group` | catalog | |
| `MenuItem` | `menu_item` | catalog | Thêm `quick_serve`, `active` (đặc tả nhóm B, UC-G03) |
| `SaleUnit` | `sale_unit` | catalog | Duy nhất (món, tên đơn vị) |
| `Reservation` | `reservation` + `reservation_table` | reservation | Thêm `extended_until` (UC-A03 A1) |
| `ServiceSession` | `service_session` | session | `reservation_id` duy nhất: một lượt đặt nhận tối đa một phiên. `close_reason` là enum `SessionCloseReason` (đã gộp BR-D05, thất thu BR-E16), null khi đóng bình thường; `written_off_amount` là khoản thất thu (BR-E16, chốt ở #63). Thêm `line_version`: tăng mỗi lần dòng món của phiên thay đổi (gửi order, hủy/đổi, trả đồ), để module thanh toán biết tạm tính hết hiệu lực (BR-E05, quyết định ở #52) |
| `SessionTable` | `session_table` | session | |
| `Order` | `customer_order` | session | |
| `OrderLine` | `order_line` | session | Thêm `ready_at` (UC-B04), `version` (khóa lạc quan), `bottles_returned`: số chai trả của dòng két, trừ theo giá hoàn mỗi chai; `qty_returned` vẫn đếm theo đơn vị bán (BR-E04, chốt ở #53) |
| `CancelRequest` | `cancel_request` | session | Thêm `created_at`, `resolved_at` |
| `ReturnRequest` | `return_request` | session | Thêm sau mô hình miền ban đầu (UC-E01 bước 5–7, A4, A5; chốt 11/12): giữ trạng thái chờ quầy bia xác nhận giữa hai người. `quantity` theo đơn vị bán, dòng két theo chai (BR-E04); `confirmed_qty` là số quầy thực nhận. Lịch sử ở nhật ký (`RETURN_REQUESTED`, `RETURN_CONFIRMED`, `RETURN_WITHDRAWN`) |
| `PrepTicket` | `prep_ticket` | dispatch | Duy nhất (order, nơi làm): một order tối đa 2 phiếu |
| `Invoice` | `invoice` | payment | Thêm `version` (BR-E12). `issued_at` là thời điểm sang Đã thanh toán, chọn thuế suất theo thời điểm này (BR-H02). Trạng thái thêm `WRITTEN_OFF` (Thất thu, BR-E16) |
| `InvoiceLine` | `invoice_line` | payment | |
| `Payment` | `payment` | payment | Thêm theo quyết định ở #53: `allocated_amount` (phần trả vào hóa đơn, số đã thu và doanh thu tính thuế chỉ dùng cột này), phần chuyển khoản dư `excess_*` (enum `ExcessStatus`: Chờ hoàn, Đã hoàn; null khi không dư), `tendered_amount`, `change_amount` (tiền mặt khách đưa, tiền thối) |
| `TaxRate` | `tax_rate` | payment | |
| `Shift` | `shift` + `shift_area` | shift | Theo mục 5.3 thiết kế UC-F02 |
| `Handover` | `handover` | shift | Thêm `intended_receiver_id`, `note`, `snapshot` (thiết kế UC-F02). `from_shift_id` duy nhất: mỗi ca tối đa một biên bản |
| `HandoverAddendum` | `handover_addendum` | shift | Lớp mới theo thiết kế UC-F02 A5 |
| `CashClosing` | `cash_closing` | shift | |

### Lược đồ quan hệ

Ký hiệu: <u>gạch chân</u> là khóa chính, `→ bảng` là khóa ngoại, `?` là có thể trống, `(UQ)` là duy nhất.

- **account**(<u>id</u>, username (UQ), full_name, password_hash, pin_hash?, role, status, failed_attempts, locked_until?, created_at)
- **param**(<u>code</u>, name, value, updated_at)
- **audit_log**(<u>id</u>, at, actor_id?, approver_id?, device?, action, target?, before?, after?, reason?)
- **area**(<u>id</u>, name (UQ))
- **dining_table**(<u>id</u>, code (UQ), capacity, status, area_id → area)
- **tax_group**(<u>id</u>, name (UQ))
- **menu_item**(<u>id</u>, name (UQ), station, is_alcohol, sold_out, quick_serve, active, tax_group_id → tax_group)
- **sale_unit**(<u>id</u>, menu_item_id → menu_item, name, price, bottles_per_unit?, refund_per_bottle?, returnable); UQ(menu_item_id, name)
- **reservation**(<u>id</u>, customer_name, phone, guest_count, arrival_time, note?, status, extended_until?, created_at)
- **reservation_table**(<u>reservation_id</u> → reservation, <u>table_id</u> → dining_table)
- **service_session**(<u>id</u>, guest_count, opened_at, closed_at?, status, close_reason?, written_off_amount?, qr_token (UQ), assigned_staff_id → account, reservation_id → reservation (UQ)?, line_version, items_checked_at?, items_checked_by_id → account?, prebill_print_count)
- **session_table**(<u>id</u>, session_id → service_session, table_id → dining_table, attached_at, detached_at?)
- **customer_order**(<u>id</u>, session_id → service_session, created_at, created_by_id → account, request_key (UQ)?, sent_at?, sent_by_id → account?)
- **order_line**(<u>id</u>, order_id → customer_order, sale_unit_id → sale_unit, prep_ticket_id → prep_ticket?, unit_price, note?, status, qty_ordered, qty_sent, qty_prepared, qty_served, qty_cancelled, qty_returned, qty_waived, bottles_returned, replaces_id → order_line?, ready_at?, created_at, version)
- **cancel_request**(<u>id</u>, order_line_id → order_line, quantity, reason, status, stoppable_qty?, requested_by_id → account, confirmed_by_id → account?, approved_by_id → account?, created_at, resolved_at?)
- **return_request**(<u>id</u>, order_line_id → order_line, quantity, confirmed_qty?, status, requested_by_id → account, confirmed_by_id → account?, created_at, resolved_at?); UQ một phần (order_line_id) WHERE status = 'PENDING'
- **prep_ticket**(<u>id</u>, order_id → customer_order, station, created_at, print_count); UQ(order_id, station)
- **invoice**(<u>id</u>, code (UQ), session_id → service_session, status, split_mode, assigned_amount?, issued_at?, discount_amount, discount_reason?, discount_approved_by_id → account?, created_at, version, based_on_line_version)
- **invoice_line**(<u>invoice_id</u> → invoice, <u>order_line_id</u> → order_line, quantity)
- **payment**(<u>id</u>, invoice_id → invoice, shift_id → shift, method, amount, allocated_amount, excess_amount, excess_status?, excess_refund_ref?, excess_refund_reason?, tendered_amount?, change_amount?, status, reference (UQ)?, request_key (UQ), paid_at)
- **tax_rate**(<u>id</u>, tax_group_id → tax_group, rate, valid_from, valid_to?)
- **shift**(<u>id</u>, staff_id → account, supervisor_id → account, started_at, ended_at?, status)
- **shift_area**(<u>shift_id</u> → shift, <u>area_id</u> → area, assigned_at)
- **handover**(<u>id</u>, from_shift_id → shift (UQ), to_shift_id → shift?, intended_receiver_id → account?, created_at, collected_on_behalf, cash_difference?, note?, snapshot, confirmed_at?, approved_by_id → account?)
- **handover_addendum**(<u>id</u>, handover_id → handover, author_id → account, content, created_at)
- **cash_closing**(<u>id</u>, shift_id → shift (UQ), counted_cash, explanation?, confirmed_by_id → account?, created_at)

## 4. Ràng buộc toàn vẹn và quy tắc nghiệp vụ

Ràng buộc đặt trong CSDL để dữ liệu sai không vào được dù code có lỗi. Các quy tắc cần dữ liệu nhiều dòng hoặc tham số P kiểm ở tầng ứng dụng.

| Quy tắc | Ràng buộc trong CSDL |
| --- | --- |
| BR-D09: một bàn thuộc tối đa một phiên đang mở | Unique một phần `session_table(table_id) WHERE detached_at IS NULL`. Đóng, chuyển, tách phiên phải ghi `detached_at` |
| BR-F01: mỗi nhân viên tối đa một ca đang mở | Unique một phần `shift(staff_id) WHERE status = 'OPEN'` |
| BR-B06: gửi lại cùng mã không tạo order mới | `customer_order.request_key` duy nhất |
| BR-B12: mã QR riêng của phiên | `service_session.qr_token` duy nhất |
| BR-E09 (chốt ở #53): số thực nhận = phần vào hóa đơn + phần chuyển khoản dư; có dư thì phải có trạng thái Chờ hoàn/Đã hoàn; tiền mặt: khách đưa − tiền thối = số thực nhận | CHECK `payment_amount_check` |
| BR-E12: giao dịch trùng mã bị chặn, một thu ngân thao tác một hóa đơn | `payment.reference` duy nhất (mã ngân hàng/POS); `payment.request_key` bắt buộc, duy nhất (mã chống trùng do ứng dụng sinh, gửi lại cùng mã bị chặn); `invoice.version` cho khóa lạc quan |
| BR-E05: hóa đơn lập trước khi dòng món đổi thì đã cũ | `invoice.based_on_line_version` bắt buộc, so với `service_session.line_version` trong code |
| BR-E04: số chai trả của dòng két | CHECK `bottles_returned >= 0`; giới hạn trên (số lượng tính tiền × `bottles_per_unit`) và chỉ dòng két mới có chai trả kiểm trong code vì phụ thuộc `sale_unit` |
| BR-E16: thất thu ghi ở phiên | CHECK `service_session_close_reason_check`: lý do đóng chỉ có khi phiên `CLOSED`; `WRITTEN_OFF` thì `written_off_amount > 0`, lý do khác thì không có số tiền thất thu. Chuyển hóa đơn chưa trả xong sang `WRITTEN_OFF` làm trong code, cùng giao dịch đóng phiên |
| BR-A10: phiên có số khách ≥ 1 | CHECK `guest_count >= 1` (cả `reservation`) |
| BR-C01 (bản chốt ở #55): phục vụ ≤ chuẩn bị ≤ gọi; phục vụ + hủy ≤ gọi; số gửi không vượt số gọi | CHECK trong `order_line_qty_check`. Không có `qty_prepared <= qty_ordered - qty_cancelled` vì hủy món đã làm không giảm số đã chuẩn bị |
| BR-C07: hủy không xóa dòng, số hủy không vượt số gọi | CHECK `qty_cancelled <= qty_ordered`; khóa ngoại `RESTRICT` trên chuỗi phiên → order → dòng món → yêu cầu hủy |
| UC-E01, BR-C08: yêu cầu trả đồ | CHECK `return_request_quantity_check`: `quantity > 0`, `confirmed_qty` trong 0..`quantity` (A4: quầy chỉ nhận ít hơn hoặc bằng). CHECK `return_request_status_check` (CASE theo `status`): `PENDING` thì `confirmed_qty`, `confirmed_by_id`, `resolved_at` đều NULL; `CONFIRMED` thì cả ba có giá trị; `WITHDRAWN` có `resolved_at`, không có `confirmed_qty`, `confirmed_by_id`. Unique một phần `return_request(order_line_id) WHERE status = 'PENDING'`: mỗi dòng tối đa một yêu cầu chờ. Giới hạn số trả theo dòng món (P07, A3) kiểm trong code |
| UC-F02: mỗi ca tối đa một biên bản bàn giao | `handover.from_shift_id` duy nhất |
| BR-G04: giữ người xác nhận, người duyệt | Khóa ngoại tới `account` dùng `RESTRICT`, không `SET NULL` |
| BR-E03: số lượng tính tiền không âm | CHECK `qty_returned + qty_waived <= qty_served` |
| BR-G05: nhật ký chỉ ghi thêm | Trigger `audit_log_no_update_delete` (migration `init`) |
| Số lượng, tiền không âm | CHECK trên `sale_unit`, `order_line`, `cancel_request`, `return_request`, `invoice`, `invoice_line`, `payment`, `tax_rate`, `cash_closing`, `handover` |

Kiểm ở tầng ứng dụng (cần đọc nhiều dòng hoặc tham số P): trùng khung giờ đặt bàn (BR-A03, P02, P03), tổng sức chứa (BR-A02), chuyển trạng thái dòng món và sửa số lượng báo xong nhầm (BR-B08), tổng các hóa đơn bằng số phải trả (BR-E07), ngưỡng giảm giá P05 (BR-E13), chênh lệch tiền P09 (BR-F07), ca đã chốt không sửa (BR-F09), mã hóa và xóa số điện thoại (BR-G06, BR-G07).

CHECK viết tay ở cuối file migration vì Prisma chưa biểu diễn được. Prisma không quản lý CHECK nên các migration sau không xóa chúng. Unique một phần dùng tính năng xem trước `partialIndexes` của Prisma 7, khai báo ngay trong `schema.prisma`.

## 5. Dữ liệu mẫu

| Nhóm | Nội dung |
| --- | --- |
| Tham số | P01–P20 theo giá trị mặc định ở `02-quy-tac-nghiep-vu.md` |
| Tài khoản | 13 tài khoản: 5 phục vụ, 2 bếp, 2 quầy bia, 2 thu ngân, 2 quản ca |
| Khu vực, bàn | 36 bàn đánh số chạy, mỗi khu một dải số, vì phiếu thật ghi khu vực kèm số ("sân - 60"): Tầng 1 bàn 1–12 (4 chỗ), Sân vườn 21–28 (6 chỗ), Tầng 2 bàn 31–36 (8–12 chỗ, bàn 34 ngừng sử dụng), Vỉa hè 41–50 (4 chỗ) |
| Thuế | Đồ ăn, đồ uống không cồn 8% tới 31/12/2026, 10% từ 01/01/2027; nước ngọt trên 5g đường/100ml 10%; bia, rượu 10% (P13) |
| Thực đơn | 66 món. Tên món và phần lớn giá theo một [thực đơn in](https://www.scribd.com/document/949239319) và hai hóa đơn quán bia hơi ở Hà Nội; giá bia Hà Nội chai và két, ca, tháp, lạc rang, khăn lạnh, trà đá do nhóm đặt. Một món hết (Tôm đồng nướng), một món ngừng bán (Hàu nướng mỡ hành) |
| Buổi tối đang chạy (chỉ tạo khi chưa có phiên) | 13 phiên trên 15 bàn, 10 nhân viên trong ca. Bia gọi nhiều lượt nhỏ như phiếu thật. Bàn 1 có món ở Đã gửi, Đang làm, Sẵn sàng, Đã phục vụ và một order nháp; bàn 9 đã kiểm đồ, chờ tạm tính; bàn 42 vừa gọi tính tiền, còn đồ chưa bóc; hai đoàn ngồi ghép (23, 24 và 32, 33); hai bàn chờ dọn; năm lượt đặt, có lượt không đến và lượt hủy |
| Lịch sử 7 ngày | Do chương trình sinh từ một hạt giống cố định: ngày cuối tuần đông hơn, một ngày vắng, khoảng 5 cốc mỗi khách, có món hết, đồ trả, bớt tiền lẻ và một lần chốt ca thiếu tiền. **Đây là số liệu mẫu, không phải doanh thu của quán nào**; số điện thoại là số bịa |

## 6. Điểm cần nhóm biết

1. **Thêm vào mô hình miền** (cập nhật `mo-hinh-mien.puml`): `HandoverAddendum` và `Handover.intendedReceiver`, `note`, `snapshot` theo thiết kế UC-F02; `MenuItem.quickServe`, `active`, `OrderLine.readyAt` theo đặc tả nhóm B; `Reservation.extendedUntil` theo đặc tả nhóm A. Nhờ TV1 thêm `HandoverAddendum` vào bảng ánh xạ thuật ngữ của CLAUDE.md.
2. **Tên dùng trong code** theo schema: `MenuItem.soldOut`, `Order.requestKey`, enum `PrepStation`.
3. **Prisma Client** sinh lại sau khi kéo nhánh này (`npx prisma migrate dev` tự sinh). Code hiện có của `auth`, `audit`, `common` không phải sửa.
4. **Phiên bản dòng món (BR-E05, #52)**: `service_session.line_version` tăng mỗi lần dòng món đổi; hóa đơn lưu `invoice.based_on_line_version` lúc lập (chốt với TV4). Tạm tính không lưu nên so trực tiếp lúc xem.
5. **Thất thu (BR-E16, migration `20261210120000_session_write_off`)**: `ServiceSession.closeReason` đổi từ chuỗi sang enum `SessionCloseReason` (`MERGED`, `WRITTEN_OFF`), thêm `writtenOffAmount`; `InvoiceStatus` thêm `WRITTEN_OFF`. Code thanh toán đang lọc hóa đơn chưa trả bằng `status: { not: 'PAID' }` (`invoice.repository.ts`, `invoice.service.ts`, `payment.service.ts`): sau migration điều kiện này coi cả hóa đơn Thất thu là chưa trả, cần đổi thành `status: { in: ['OPEN', 'PARTIALLY_PAID'] }` (TV4). Đóng phiên thất thu (UC-F04 A3, TV2) ghi `closeReason`, `writtenOffAmount` và chuyển hóa đơn trong cùng giao dịch.
6. **Yêu cầu trả đồ (UC-E01, BR-C08, migration `20261211011836_return_request`)**: bảng `return_request` thuộc module `session`, enum `ReturnRequestStatus` (`PENDING`, `CONFIRMED`, `WITHDRAWN`). Quầy bia xác nhận thì cộng `confirmed_qty` vào `order_line.qty_returned` (đơn vị thường) hoặc `bottles_returned` (két), tăng `line_version`. Thanh toán (TV4) gọi `ReturnRequestService.hasPending(sessionId, tx?)` để chưa lập tạm tính khi còn yêu cầu chờ (A5). Thiết kế: `dac-ta/nhom-c-phan-tich-thiet-ke.md` mục 6.
7. **Cờ được trả và số lần in (P07, BR-E05, migration `20261225180000_returnable_unit_prebill_print`)**: thêm `sale_unit.returnable`, `service_session.prebill_print_count`. Migration cũng tăng P02 từ 150 lên 240 phút nếu quán chưa sửa, tạo nhóm thuế nước ngọt có đường và chuyển Coca-Cola sang nhóm đó. Bàn và thực đơn cũ giữ nguyên.
