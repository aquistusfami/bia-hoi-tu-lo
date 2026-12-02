# Ghi chú mô hình miền

Đi kèm `mo-hinh-mien.puml` (việc 3). Biểu đồ không chứa chú thích; ký hiệu và module của từng lớp ghi ở đây, dùng được cho báo cáo.

## Cấu trúc file

- **Trang 1:** toàn bộ mô hình miền trong một hình: 24 lớp, thuộc tính, liên kết, bội số.
- **Trang 2:** giá trị của các kiểu liệt kê dùng ở trang 1 (`TableStatus`, `OrderLineStatus`…).

**Cách đặt tên** (CLAUDE.md, Quy ước "tên lớp/biến/bảng: tiếng Anh"): tên lớp, thuộc tính, nhãn liên kết và giá trị liệt kê viết tiếng Anh, vì chúng thành tên model, trường quan hệ, cột và enum trong Prisma. Biểu đồ không có tiêu đề; chú thích hình trong báo cáo viết tiếng Việt. Nghĩa tiếng Việt của từng lớp ở bảng cuối file.

## Ký hiệu

| Ký hiệu | Ý nghĩa |
| --- | --- |
| Đường nối liền, có thể kèm nhãn ở giữa (vd. `holds`, `staff`) | Liên kết: hai lớp tồn tại độc lập; nhãn là tên liên kết |
| Hình thoi đặc | Hợp thành: phần không tồn tại nếu thiếu toàn thể (Dòng món thuộc Order) |
| Đường nét đứt nối vào giữa một liên kết | Lớp kết hợp: liên kết nhiều–nhiều có dữ liệu riêng (SessionTable, InvoiceLine) |
| `1`, `0..1`, `*`, `1..*` | Bội số: đúng một, không hoặc một, nhiều, ít nhất một |
| `/tên` | Thuộc tính suy diễn: tính ra từ thuộc tính khác, không nhập |
| `[0..1]` | Thuộc tính có thể trống |
| `tên : Lớp` (vd. `assignedStaff : Account`) | Thuộc tính có kiểu là một lớp: tương đương một liên kết tới lớp đó (UML gọi chung là property). Dùng cho các tham chiếu tới `Account` (ai thực hiện), `Approval` (ai duyệt) và `OrderLine` (đổi món) để sơ đồ không có hàng chục đường cùng dồn vào hai lớp này |

Mức khái niệm: không có phương thức, kiểu dữ liệu nguyên thủy, khóa chính/ngoại. Những thứ này thêm ở thiết kế (06/12) và ERD (05/12).

Các thuộc tính tham chiếu viết dạng `tên : Lớp`:

| Lớp | Thuộc tính | Quy tắc |
| --- | --- | --- |
| `ServiceSession` | `assignedStaff : Account` | BR-A10, BR-F02 |
| `Order` | `sentBy : Account` | BR-B05 |
| `OrderLine` | `replaces : OrderLine [0..1]`, `waiverApprovals : Approval [*]` | BR-C05, BR-C10 |
| `CancelRequest` | `requestedBy : Account`, `confirmedBy : Account [0..1]`, `approval : Approval [0..1]` | BR-C04, BR-C06 |
| `Invoice` | `discountApproval : Approval [0..1]` | BR-E13 |
| `Handover`, `CashClosing` | `approval : Approval [0..1]` | BR-F05, BR-F07 |
| `AuditLogEntry` | `performedBy : Account` | BR-G05 |

## Danh sách lớp

Module theo `kien-truc-goi.puml`. Lớp có dấu * chưa có trong bảng ánh xạ thuật ngữ của CLAUDE.md, cần TV1 duyệt rồi bổ sung.

| Lớp | Tên | Module | Ý nghĩa | Quy tắc |
| --- | --- | --- | --- | --- |
| Khu vực | `Area` | Danh mục | Nhóm bàn do một nhân viên phụ trách trong ca | BR-F02 |
| Bàn | `Table` | Danh mục | Bàn vật lý, sức chứa, trạng thái hiện tại | BR-A10, BR-D09, BR-F10 |
| Món * | `MenuItem` | Danh mục | Món, nơi làm (bếp/quầy), cờ bia rượu, hết món | BR-B03, BR-B05, BR-H01 |
| Đơn vị bán | `SaleUnit` | Danh mục | Cốc, ca, chai, két…; giá; giá hoàn mỗi chai cho két | BR-B02, BR-E04 |
| Nhóm thuế * | `TaxGroup` | Danh mục | Nhóm thuế của món | BR-H01 |
| Tham số chính sách * | `PolicyParameter` | Danh mục | Tham số P01–P19, có ngày hiệu lực | BR-G09, BR-H13 |
| Lượt đặt bàn | `Reservation` | Đặt bàn | Lịch hẹn giữ một hoặc nhiều bàn | BR-A01–A07 |
| Phiên phục vụ | `ServiceSession` | Phiên & order | Một lượt khách ngồi: nhiều bàn, nhiều order, nhiều hóa đơn; mã QR | BR-A09–A11, BR-B12, BR-E14 |
| Bàn của phiên * | `SessionTable` | Phiên & order | Mỗi lần gắn/bỏ một bàn khỏi phiên; giữ lịch sử chuyển, ghép bàn | BR-D01, BR-D03, BR-D09 |
| Order | `Order` | Phiên & order | Một lượt gọi, có mã chống trùng | BR-B04, BR-B06, BR-B07 |
| Dòng món | `OrderLine` | Phiên & order | Món, đơn vị bán, giá chốt lúc gọi và các số lượng; số lượng tính tiền = đã phục vụ − đã trả − được miễn | BR-B02, BR-C01–C10, BR-E03 |
| Yêu cầu hủy * | `CancelRequest` | Phiên & order | Yêu cầu hủy/đổi một phần dòng món; bếp/quầy báo số dừng được, quản ca duyệt khi cần | BR-C04, BR-C05 |
| Phiếu bếp/quầy * | `PrepTicket` | Điều phối bếp/quầy | Phiếu theo nơi làm; in lại không tạo order | BR-B05, BR-B06, BR-B08 |
| Hóa đơn | `Invoice` | Thanh toán | Nghĩa vụ thanh toán của một phần hoặc cả phiên; giảm giá | BR-E05–E10, BR-E12, BR-E13 |
| Dòng hóa đơn * | `InvoiceLine` | Thanh toán | Phần số lượng của một dòng món thuộc hóa đơn (tách theo món) | BR-E07, BR-H06 |
| Giao dịch thanh toán | `Payment` | Thanh toán | Một lần thu theo một phương thức, gắn ca của người thu | BR-E09, BR-E11, BR-F06 |
| Thuế suất * | `TaxRate` | Thanh toán | Thuế suất theo nhóm, có thời hạn hiệu lực | BR-H02, BR-H03 |
| Ca làm việc | `Shift` | Ca & đối soát | Ca của một nhân viên, khu vực phụ trách, quản ca chịu trách nhiệm | BR-F01–F04 |
| Biên bản bàn giao * | `Handover` | Ca & đối soát | Bàn giao từ ca này sang ca khác hoặc quản ca | BR-F05 |
| Chốt ca thu ngân * | `CashClosing` | Ca & đối soát | Tiền thực đếm, số theo sổ, chênh lệch | BR-F06–F09 |
| Tài khoản * | `Account` | Tài khoản & phân quyền | Tài khoản, mật khẩu và PIN dạng băm | BR-G02, BR-G03 |
| Vai trò * | `Role` | Tài khoản & phân quyền | Vai trò; một người có thể kiêm nhiều vai | BR-G01 |
| Phê duyệt * | `Approval` | Tài khoản & phân quyền | Phê duyệt bằng PIN quản ca cho: hủy món đã làm, miễn tiền, giảm giá vượt P05, bàn giao, chênh lệch chốt ca; người duyệt khác người đề nghị | BR-C04, BR-C10, BR-E13, BR-F07, BR-G04 |
| Nhật ký thao tác * | `AuditLogEntry` | Nhật ký & báo cáo | Nhật ký chỉ ghi thêm | BR-G05, BR-G10 |

Chưa đưa vào (tầng Mở rộng, chỉ nêu trong báo cáo): tiền cọc, chứng từ điều chỉnh, hóa đơn điện tử.
