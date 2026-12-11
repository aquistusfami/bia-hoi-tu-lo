# Phân tích và thiết kế nhóm A+D – UC-A04 Đón khách, mở phiên, UC-D01 Chuyển bàn

Người phụ trách: TV2 · Việc 6 (issue #11 – Phân tích) và Việc 7 (issue #18 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm A, D, F) nằm tại [`nhom-adf.md`](nhom-adf.md). Hai use case chính ★ của nhóm A+D là UC-A04 và UC-D01 nên được phân tích. Tài liệu hiện có phân tích UC-A04; UC-D01 và mục 3–5 (Thiết kế, issue #18) bổ sung sau.

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-adf/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #11) | Hoạt động UC-A04 có làn bơi | [`act_a04.puml`](../uml/nhom-adf/act_a04.puml) |
| Phân tích (issue #11) | Tuần tự mức phân tích UC-A04, luồng chính | [`seq_analysis_a04.puml`](../uml/nhom-adf/seq_analysis_a04.puml) |
| Phân tích (issue #11) | Biểu đồ lớp tham gia (VOPC) UC-A04 | [`vopc_a04.puml`](../uml/nhom-adf/vopc_a04.puml) |

---

## 2. Phân tích use case UC-A04 Đón khách, mở phiên (Issue #11)

### 2.1 Tìm lớp phân tích (BCE)

Áp dụng quy tắc của mẫu: một lớp biên cho mỗi cặp tác nhân và use case, một lớp điều khiển cho mỗi use case, lớp thực thể lấy từ danh từ in đậm trong [`nhom-adf.md`](nhom-adf.md) và trùng tên lớp trong mô hình miền [`mo-hinh-mien.puml`](../uml/mo-hinh-mien.puml).

| Stereotype | Lớp phân tích | Use case | Lý do và phạm vi dữ liệu | Quy tắc liên quan |
| --- | --- | --- | --- | --- |
| `«boundary»` | `ReceiveGuestForm` | A04 | Giao diện sơ đồ bàn cho nhân viên phục vụ (thu ngân, quản ca có quyền tương tự): hiện bàn theo khu vực kèm trạng thái, nhận số khách và bàn đã chọn, hiện kết quả mở phiên | BR-A10, BR-A11 |
| `«boundary»` | `RealtimeGateway` | A04 | Giao tiếp với thiết bị khác để sơ đồ bàn cập nhật theo thời gian thực (yêu cầu đặc biệt của UC-A04); dùng chung cơ chế của TV3 | – |
| `«control»` | `ReceiveGuestController` | A04 | Điều phối luồng đón khách: lấy sơ đồ bàn, kiểm tra bàn, tạo phiên, gắn bàn, đổi trạng thái bàn, phát cập nhật | BR-A04, BR-A10, BR-D09, BR-G01 |
| `«entity»` | `Table` | A04 | Giữ `code`, `capacity` và `status` (Trống, Có khách, Chờ dọn, Ngừng sử dụng) | BR-A10 |
| `«entity»` | `Reservation` | A04 | Cho biết bàn nào đang giữ cho lượt đặt sắp tới (từ P04 trước giờ đặt); với khách đã đặt (A1, A2) chuyển sang Đã nhận khách | BR-A04, BR-A08, BR-A09 |
| `«entity»` | `ServiceSession` | A04 | Giữ `guestCount` (≥ 1), `openedAt`, `status`, `qrToken` và `assignedStaff` | BR-A10, BR-B12 |
| `«entity»` | `SessionTable` | A04 | Liên kết phiên với bàn (`attachedAt`, `detachedAt`); mỗi bàn tối đa một liên kết còn mở | BR-D09 |

### 2.2 Phân phối hành vi – biểu đồ tuần tự mức phân tích

Ở mức phân tích, các thông điệp viết dạng mô tả hành vi (bắt đầu bằng `//`), chưa gắn kiểu dữ liệu hay giao thức mạng.

- UC-A04 luồng chính (khách vãng lai): [`seq_analysis_a04.puml`](../uml/nhom-adf/seq_analysis_a04.puml). Biểu đồ hoạt động tương ứng: [`act_a04.puml`](../uml/nhom-adf/act_a04.puml).

Các nhánh thay thế (bám đúng [`nhom-adf.md`](nhom-adf.md) mục 4), số bước theo `seq_analysis_a04`:

- **A1 – Khách đã đặt bàn** (bước 1–5): `ReceiveGuestController` tìm `Reservation` theo tên, số điện thoại hoặc giờ, lấy các `Table` đang giữ; sau khi xác nhận vào bước 9. Ở bước 11–12, phiên nhận đủ các bàn giữ và `Reservation` sang Đã nhận khách (BR-A09).
- **A2 – Khách đặt đến sớm** (bước 9–10): bàn giữ đang có khách hoặc Chờ dọn nên `Table` báo không Trống; `ReceiveGuestController` đề xuất bàn Trống khác đủ sức chứa (BR-A08), quay lại bước 5.
- **A3 – Khách đông hơn sức chứa** (bước 5, 7): đề xuất thêm bàn Trống liền kề (BR-A11, BR-D03); bước 12 gắn nhiều `SessionTable` vào cùng một phiên. Không đủ bàn thì sang A4.
- **A4 – Hết bàn phù hợp** (bước 5): `ReceiveGuestController` báo khách chờ hoặc từ chối; không thực hiện bước 8–16, không có phiên mới.
- **A5 – Bàn vừa được người khác mở** (bước 9, 12): `Table` hoặc `SessionTable` từ chối vì bàn đã có phiên (BR-D09); `ReceiveGuestController` trả sơ đồ mới, quay lại bước 3 (lọc và chọn lại bàn), như `act_a04`.
- **A6 – Số khách không hợp lệ** (bước 8): `ReceiveGuestController` trả lỗi cho `ReceiveGuestForm`, quay lại bước 7 để nhập lại số khách; không tạo phiên (BR-A10).
- **A7 – Hủy**: nhân viên đóng `ReceiveGuestForm` trước bước 8, không ghi dữ liệu.

### 2.3 Trách nhiệm của lớp và ánh xạ thông điệp

Áp dụng nguyên tắc "dữ liệu đi cùng chức năng": kiểm tra trạng thái bàn đặt ở `Table` vì nó giữ trạng thái đó; kiểm tra bàn bị giữ đặt ở `Reservation` vì thông tin giữ bàn nằm ở đó; kiểm tra số khách và khởi tạo phiên đặt ở `ServiceSession`; controller chỉ điều phối. Cột thông điệp ghi số bước trong `seq_analysis_a04`.

| Lớp phân tích | Thông điệp trong biểu đồ tuần tự | Trách nhiệm | Quy tắc BR |
| --- | --- | --- | --- |
| `«boundary» ReceiveGuestForm` | 1, 6, 7, 16 | Hiển thị bàn theo khu vực kèm trạng thái; nhận số khách và bàn chọn; mở màn hình bàn của phiên | BR-A10, BR-A11 |
| `«control» ReceiveGuestController` | 2, 8, 15 | Lấy sơ đồ bàn; điều phối kiểm tra, tạo phiên, gắn bàn và đổi trạng thái trong một giao dịch; trả kết quả | BR-A04, BR-A10, BR-D09, BR-G01 |
| `«entity» Table` | 3, 9, 13 | Liệt kê theo khu vực; cho biết đang Trống hay không; chuyển sang Có khách | BR-A10 |
| `«entity» Reservation` | 4, 10 | Cho biết các bàn đang giữ cho lượt đặt sắp tới, kiểm các bàn chọn không bị giữ | BR-A04, BR-A08 |
| `«entity» ServiceSession` | 11 | Tạo phiên Đang phục vụ với số khách ≥ 1, nhân viên phụ trách, giờ máy chủ và mã QR ngẫu nhiên | BR-A10, BR-B12, BR-G10 |
| `«entity» SessionTable` | 12 | Gắn bàn vào phiên; từ chối nếu bàn đã thuộc phiên đang mở | BR-D09 |
| `«boundary» RealtimeGateway` | 14 | Phát trạng thái bàn mới tới sơ đồ bàn trên các thiết bị | – |

### 2.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ: [`vopc_a04.puml`](../uml/nhom-adf/vopc_a04.puml)

Cơ chế phân tích áp dụng cho các lớp thực thể:

| Lớp thực thể | Persistency | Security & RBAC | Bất biến / Nhật ký | Thời gian & Đồng thời |
| --- | --- | --- | --- | --- |
| `Table` | Có (module `catalog`) | Phục vụ, thu ngân, quản ca xem sơ đồ bàn (BR-G01) | – | Khóa hàng khi đổi trạng thái để hai thiết bị không mở trùng một bàn (A5) |
| `Reservation` | Có (module `reservation`) | Như `Table`; số điện thoại mã hóa (BR-G06) | Không xóa, chỉ đổi trạng thái (BR-A06) | Giữ bàn trong khoảng từ P04 trước giờ đặt (BR-A04) |
| `ServiceSession` | Có (module `session`) | Nhân viên phụ trách lấy từ token đăng nhập, không nhận từ giao diện (BR-G01) | `qrToken` ngẫu nhiên, không đoán được (BR-B12) | `openedAt` theo giờ máy chủ (BR-G10) |
| `SessionTable` | Có (module `session`) | Như `ServiceSession` | Không xóa, tháo bàn chỉ đặt `detachedAt` nên giữ lịch sử bàn của phiên | Chỉ mục duy nhất: một bàn thuộc tối đa một phiên đang mở, kiểm ở cơ sở dữ liệu (BR-D09) |

Ngoài bảng trên, `RealtimeGateway` dùng cơ chế **thông báo thời gian thực** (TV3): sơ đồ bàn trên các thiết bị cập nhật mà không cần tải lại, theo yêu cầu đặc biệt của UC-A04 (sơ đồ bàn cập nhật theo thời gian thực khi trạng thái bàn đổi).
