# Ghi chú mô hình miền

Đi kèm `mo-hinh-mien.puml` (việc 3). Biểu đồ không chứa chú thích; ký hiệu, module và nghĩa của từng lớp ghi ở đây, dùng được cho báo cáo.

## Cấu trúc file

- **Trang 1:** toàn bộ mô hình miền trong một hình: 24 lớp, thuộc tính, liên kết, bội số.
- **Trang 2:** giá trị của các kiểu liệt kê dùng ở trang 1.

**Khớp với CSDL** (`backend/prisma/schema.prisma`): mọi lớp đã thành model, cùng tên lớp và thuộc tính (việc 8, issue #15). Bảng, khóa và ràng buộc tương ứng xem [`../05-co-so-du-lieu.md`](../05-co-so-du-lieu.md) và ERD [`erd.svg`](erd.svg).

**Cách đặt tên** (CLAUDE.md, Quy ước "tên lớp/biến/bảng: tiếng Anh"): tên lớp, thuộc tính, nhãn liên kết và giá trị liệt kê viết tiếng Anh, vì chúng thành tên model, trường quan hệ, cột và enum trong Prisma. Biểu đồ không có tiêu đề; chú thích hình trong báo cáo viết tiếng Việt. Kiểu dáng theo `docs/uml/mau-dang-nhap/style.iuml`.

## Ký hiệu

| Ký hiệu | Ý nghĩa |
| --- | --- |
| Đường nối liền, có thể kèm nhãn ở giữa (vd. `holds`, `staff`) | Liên kết: hai lớp tồn tại độc lập; nhãn là tên liên kết |
| Hình thoi đặc | Hợp thành: phần không tồn tại nếu thiếu toàn thể (Dòng món thuộc Order) |
| Đường nét đứt nối vào giữa một liên kết | Lớp kết hợp: liên kết nhiều–nhiều có dữ liệu riêng (`SessionTable`, `InvoiceLine`) |
| `1`, `0..1`, `*`, `1..*` | Bội số: đúng một, không hoặc một, nhiều, ít nhất một |
| `/tên` | Thuộc tính suy diễn: tính ra từ thuộc tính khác, không nhập |
| `[0..1]` | Thuộc tính có thể trống |
| `tên : Lớp` (vd. `assignedStaff : Account`) | Thuộc tính có kiểu là một lớp: tương đương một liên kết tới lớp đó (UML gọi chung là property). Dùng cho tham chiếu "ai thực hiện, ai duyệt" tới `Account` và cho đổi món, để sơ đồ không có hàng chục đường cùng dồn vào một lớp |

Mức khái niệm: không có phương thức, kiểu dữ liệu nguyên thủy, khóa chính/ngoại. Những thứ này thêm ở ERD (05/12) và thiết kế (06/12).

### Thuộc tính tham chiếu

| Lớp | Thuộc tính | Quy tắc |
| --- | --- | --- |
| `ServiceSession` | `assignedStaff : Account` | BR-A10, BR-F02 |
| `Order` | `createdBy : Account`, `sentBy : Account [0..1]` | BR-B05, BR-B07 |
| `OrderLine` | `replaces : OrderLine [0..1]` | BR-C05 |
| `CancelRequest` | `requestedBy`, `confirmedBy [0..1]`, `approvedBy [0..1]` (đều là `Account`) | BR-C04, BR-C06 |
| `ReturnRequest` | `requestedBy`, `confirmedBy [0..1]` (đều là `Account`) | BR-C08, BR-G04 |
| `Invoice` | `discountApprovedBy : Account [0..1]` | BR-E13 |
| `Handover` | `intendedReceiver : Account [0..1]`, `approvedBy : Account [0..1]` | BR-F04, BR-F05 |
| `HandoverAddendum` | `author : Account` | UC-F02 A5 |
| `CashClosing` | `confirmedBy : Account [0..1]` | BR-F07 |
| `AuditLog` | `actor`, `approver` (đều là `Account [0..1]`) | BR-G04, BR-G05 |

Phê duyệt bằng PIN quản ca (UC-G04) không thành lớp riêng: người duyệt ghi ở thuộc tính của đối tượng được duyệt (bảng trên) và ở `AuditLog.approver`, đúng cách schema hiện tại làm (`audit_log.approver_id`). Miễn tiền (BR-C10) chỉ cập nhật `qtyWaived`; ai duyệt, lúc nào nằm ở `AuditLog`.

## Danh sách lớp

Module theo `kien-truc-goi.puml`. Tên lớp khớp bảng ánh xạ thuật ngữ của CLAUDE.md (riêng `HandoverAddendum` thêm ở việc 8 theo thiết kế UC-F02).

| Lớp | Tên | Module | Ý nghĩa | Quy tắc |
| --- | --- | --- | --- | --- |
| Khu vực | `Area` | Danh mục | Nhóm bàn do một nhân viên phụ trách trong ca | BR-F02 |
| Bàn | `Table` | Danh mục | Bàn vật lý, sức chứa, trạng thái hiện tại | BR-A10, BR-D09, BR-F10 |
| Món | `MenuItem` | Danh mục | Món, nơi làm (bếp/quầy), cờ bia rượu, hết món, món ra nhanh (NV03), còn bán hay ngừng bán (UC-G03) | BR-B03, BR-B05, BR-H01 |
| Đơn vị bán | `SaleUnit` | Danh mục | Cốc, ca, chai, két…; giá; giá hoàn mỗi chai cho két; cờ được trả khi chưa mở (`returnable`) | BR-B02, BR-C08, BR-E04 |
| Nhóm thuế | `TaxGroup` | Danh mục | Nhóm thuế của món; cờ `forAlcohol` đánh dấu nhóm dành cho bia, rượu (món bia, rượu chỉ gán được nhóm này) | BR-H01 |
| Lượt đặt bàn | `Reservation` | Đặt bàn | Lịch hẹn giữ một hoặc nhiều bàn; hạn giữ bàn khi gia hạn một lần (`extendedUntil`) | BR-A01–A07 |
| Phiên phục vụ | `ServiceSession` | Phiên & order | Một lượt khách ngồi: nhiều bàn, nhiều order, nhiều hóa đơn; mã QR; lý do đóng phiên (`SessionCloseReason`: đã gộp, thất thu) và khoản thất thu (`writtenOffAmount`); phiên bản dòng món (`lineVersion`) để biết tạm tính, hóa đơn đã cũ; người và giờ kiểm đồ xong (`itemsCheckedBy`, `itemsCheckedAt`); số lần in tạm tính (`prebillPrintCount`) | BR-A09–A11, BR-B12, BR-D05, BR-E02, BR-E05, BR-E14, BR-E16 |
| Bàn của phiên | `SessionTable` | Phiên & order | Mỗi lần gắn/bỏ một bàn khỏi phiên; giữ lịch sử chuyển, ghép bàn | BR-D01, BR-D03, BR-D05, BR-D09 |
| Order | `Order` | Phiên & order | Một lượt gọi, có mã chống trùng | BR-B04, BR-B06, BR-B07 |
| Dòng món | `OrderLine` | Phiên & order | Món, đơn vị bán, giá chốt lúc gọi và các số lượng; số lượng tính tiền = đã phục vụ − đã trả − được miễn; lần báo sẵn sàng gần nhất (`readyAt`, UC-B04) | BR-B02, BR-C01–C10, BR-E03 |
| Yêu cầu hủy | `CancelRequest` | Phiên & order | Yêu cầu hủy/đổi một phần dòng món; bếp/quầy báo số dừng được, quản ca duyệt khi cần | BR-C04, BR-C05, BR-F05 |
| Yêu cầu trả đồ | `ReturnRequest` | Phiên & order | Số chai/lon (dòng két: số chai) nhân viên ghi khách trả lại, chờ quầy bia xác nhận số thực nhận; xác nhận thì cộng vào số đã trả của dòng món. Thêm 11/12 cho UC-E01 bước 5–7 | BR-C08, BR-E02, BR-E04 |
| Phiếu bếp/quầy | `PrepTicket` | Điều phối bếp/quầy | Phiếu theo nơi làm; in lại không tạo order | BR-B05, BR-B06, BR-B08 |
| Hóa đơn | `Invoice` | Thanh toán | Nghĩa vụ thanh toán của một phần hoặc cả phiên; kiểu tách; giảm giá; `issuedAt` là lúc sang Đã thanh toán (chọn thuế suất); `basedOnLineVersion` là phiên bản dòng món lúc lập; Thất thu khi khách bỏ về | BR-E05–E10, BR-E12, BR-E13, BR-E16, BR-H02, BR-H06 |
| Dòng hóa đơn | `InvoiceLine` | Thanh toán | Phần số lượng của một dòng món thuộc hóa đơn (tách theo món) | BR-E07, BR-H06 |
| Giao dịch thanh toán | `Payment` | Thanh toán | Một lần thu theo một phương thức, gắn ca của người thu | BR-E09, BR-E11, BR-F06 |
| Thuế suất | `TaxRate` | Thanh toán | Thuế suất theo nhóm, có thời hạn hiệu lực | BR-H02, BR-H03 |
| Ca làm việc | `Shift` | Ca & đối soát | Ca của một nhân viên, khu vực phụ trách, quản ca chịu trách nhiệm | BR-F01–F04 |
| Biên bản bàn giao | `Handover` | Ca & đối soát | Bàn giao từ ca này sang ca khác hoặc quản ca; ảnh chụp việc dở, người nhận dự kiến, ghi chú | BR-F04, BR-F05 |
| Phần bổ sung biên bản | `HandoverAddendum` | Ca & đối soát | Nội dung bổ sung khi quản ca từ chối duyệt; biên bản gốc không sửa | UC-F02 A5 |
| Chốt ca thu ngân | `CashClosing` | Ca & đối soát | Tiền thực đếm, số theo sổ, chênh lệch | BR-F06–F09 |
| Tài khoản | `Account` | Tài khoản & phân quyền | Tài khoản, mật khẩu và PIN dạng băm, một vai trò, khóa tạm khi sai nhiều lần (schema) | BR-G01–G03 |
| Nhật ký thao tác | `AuditLog` | Nhật ký & báo cáo | Nhật ký chỉ ghi thêm, ghi riêng người thực hiện và người duyệt (schema) | BR-G04, BR-G05, BR-G10 |
| Tham số P | `Param` | Dùng chung (common) | Tham số P01–P20 (schema) | BR-G09 |

## Ghi chú nghiệp vụ

**Order chưa gửi (BR-B04, BR-C04).** Phục vụ tạo Order nháp (`createdBy`) và thêm dòng món ở trạng thái `NOT_SENT`, sửa, xóa tự do. Khi gửi, Order mới có `requestKey`, `sentAt`, `sentBy` và được tách thành 1–2 `PrepTicket` theo nơi làm; vì vậy ba thuộc tính này là `[0..1]`, một Order có 0..2 phiếu và một dòng món thuộc 0..1 phiếu (chưa gửi thì chưa có phiếu).

**Tách hóa đơn (BR-E07, BR-H06).** `Invoice.splitMode`:

| Giá trị | Ý nghĩa | `/amountDue` tính từ |
| --- | --- | --- |
| `NONE` | Một hóa đơn cho cả phiên | Các `InvoiceLine` (mọi dòng món của phiên) − giảm giá |
| `BY_ITEM` | Tách theo món | Các `InvoiceLine` của hóa đơn − giảm giá |
| `EQUAL` | Chia đều | `assignedAmount` (làm tròn 1.000đ, phần dư vào hóa đơn đầu) |
| `BY_AMOUNT` | Theo số tiền chỉ định | `assignedAmount` |

Với `EQUAL` và `BY_AMOUNT`, thuế của từng hóa đơn phân bổ theo tỷ lệ các nhóm thuế của phiên (BR-H06).

**Tầng Mở rộng không có trong mô hình** (CLAUDE.md: chỉ nêu trong báo cáo): tiền cọc và khấu trừ cọc, điều chỉnh/hoàn tiền sau thanh toán, hóa đơn điện tử, giới hạn số suất, tách phiên. Mô hình không có lớp, thuộc tính hay giá trị liệt kê nào cho các mục này.
