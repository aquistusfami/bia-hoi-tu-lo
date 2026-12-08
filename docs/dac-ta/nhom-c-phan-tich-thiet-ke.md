# Phân tích và thiết kế nhóm C – UC-C01 Phục vụ món, UC-C02 Đổi, hủy món, xử lý sự cố món

Người phụ trách: TV5 · Việc 6 (issue #14 – Phân tích) và Việc 7 (issue #21 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm C) nằm tại [`nhom-c.md`](nhom-c.md). Cả hai use case của nhóm đều là use case chính ★ nên đều được phân tích. Tài liệu hiện có mục 2 (Phân tích, issue #14); mục 3–5 (Thiết kế, issue #21, hạn 06/12) bổ sung sau.

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-c/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C01, luồng chính | [`seq_analysis_c01.puml`](../uml/nhom-c/seq_analysis_c01.puml) |
| Phân tích (issue #14) | Biểu đồ lớp tham gia (VOPC) UC-C01 | [`vopc_c01.puml`](../uml/nhom-c/vopc_c01.puml) |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C02, luồng chính (gồm nhánh đổi món) | [`seq_analysis_c02.puml`](../uml/nhom-c/seq_analysis_c02.puml) |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C02, luồng A3.2 (không dừng được, quản ca duyệt) | [`seq_analysis_c02_a3.puml`](../uml/nhom-c/seq_analysis_c02_a3.puml) |
| Phân tích (issue #14) | Biểu đồ lớp tham gia (VOPC) UC-C02 | [`vopc_c02.puml`](../uml/nhom-c/vopc_c02.puml) |

---

## 2. Phân tích use case UC-C01, UC-C02 (Issue #14)

### 2.1 Tìm lớp phân tích (BCE)

Áp dụng quy tắc của mẫu: một lớp biên cho mỗi cặp tác nhân và use case, một lớp điều khiển cho mỗi use case, lớp thực thể lấy từ danh từ in đậm trong [`nhom-c.md`](nhom-c.md) và trùng tên lớp trong mô hình miền [`mo-hinh-mien.puml`](../uml/mo-hinh-mien.puml).

| Stereotype | Lớp phân tích | Use case | Lý do và phạm vi dữ liệu | Quy tắc liên quan |
| --- | --- | --- | --- | --- |
| `«boundary»` | `ServeForm` | C01 | Giao diện cho nhân viên phục vụ: hiện dòng món còn phần đã chuẩn bị chưa phục vụ, nhận số lượng vừa mang ra | BR-C01, BR-C02 |
| `«boundary»` | `CancelItemForm` | C02 | Giao diện cho nhân viên (phục vụ, thu ngân, quản ca): chọn dòng món, số lượng, lý do, món mới; báo bếp/quầy không dừng được để hỏi khách; hiện kết quả | BR-C04, BR-C06 |
| `«boundary»` | `PrepCancelScreen` | C02 | Giao diện cho tác nhân phụ bếp, quầy bia: hiện yêu cầu hủy, nhận xác nhận dừng được (kèm số lượng) hoặc báo không dừng được | BR-C04 |
| `«boundary»` | `RealtimeGateway` | C01, C02 | Giao tiếp với thiết bị khác (màn hình phục vụ, sơ đồ bàn, bếp/quầy, trang QR) để cập nhật theo thời gian thực; dùng chung cơ chế của issue #16 (TV3) | BR-B09, BR-B12 |
| `«control»` | `ServeController` | C01 | Điều phối luồng Phục vụ món | BR-C01, BR-C02, BR-G01 |
| `«control»` | `CancelItemController` | C02 | Điều phối luồng Đổi, hủy món: gửi yêu cầu tới bếp/quầy, xử lý xác nhận hoặc từ chối dừng, chuyển chờ quản ca duyệt, áp kết quả duyệt | BR-C03–C07, BR-C10, BR-G01 |
| `«entity»` | `ServiceSession` | C01 | Giữ trạng thái phiên (`status`), nhân viên phụ trách (`assignedStaff`) và biết các dòng món của phiên | BR-B09 |
| `«entity»` | `OrderLine` | C01, C02 | Giữ trạng thái và các số lượng (`qtyOrdered`, `qtyPrepared`, `qtyServed`, `qtyCancelled`, `qtyWaived`) cùng liên kết `replaces` tới dòng cũ khi đổi món | BR-C01–C05, BR-C07 |
| `«entity»` | `CancelRequest` | C02 | Giữ `quantity`, `reason`, `status`, `requestedBy`, `confirmedBy`, `approvedBy` của một yêu cầu hủy | BR-C04, BR-C06, BR-G04 |
| `«entity»` | `Order` | C02 | Nhận dòng món mới khi đổi món; order chưa gửi (chưa có `sentAt`) | BR-B04, BR-C05 |
| `«entity»` | `AuditLog` | C02 | Nhật ký chỉ ghi thêm: `actor`, `approver`, thời điểm, trước/sau, lý do của mọi hủy, đổi, miễn tiền | BR-G04, BR-G05, BR-G10 |

Phê duyệt bằng PIN là use case riêng UC-G04 (TV1), nối với UC-C02 bằng «extend» tại hai điểm mở rộng *hủy món đã làm* và *miễn tiền*. Lớp biên và lớp xác thực PIN của phần duyệt thuộc UC-G04, nên biểu đồ tuần tự chỉ ghi `ref` tới UC-G04.

### 2.2 Phân phối hành vi – biểu đồ tuần tự mức phân tích

Ở mức phân tích, các thông điệp viết dạng mô tả hành vi (bắt đầu bằng `//`), chưa gắn kiểu dữ liệu hay giao thức mạng.

- UC-C01 luồng chính: [`seq_analysis_c01.puml`](../uml/nhom-c/seq_analysis_c01.puml). Bước 1 của đặc tả (bếp/quầy báo món xong) thuộc UC-B02 nên biểu đồ bắt đầu từ lúc nhân viên mở phiên.
- UC-C02 luồng chính (dòng Đã gửi, bếp/quầy chưa làm), gồm nhánh đổi món: [`seq_analysis_c02.puml`](../uml/nhom-c/seq_analysis_c02.puml).
- UC-C02 luồng A3.2 (đang làm, không dừng được, khách vẫn hủy; kịch bản 9): [`seq_analysis_c02_a3.puml`](../uml/nhom-c/seq_analysis_c02_a3.puml).

Các nhánh thay thế khác ở mức phân tích (bám đúng [`nhom-c.md`](nhom-c.md)):

- **C01 A1 – Phục vụ một phần**: tại bước 10 (C01), `OrderLine` cộng số vừa phục vụ nhưng chưa đủ số còn hiệu lực nên giữ Sẵn sàng.
- **C01 A2 – Vượt số đã chuẩn bị**: tại bước 9 (C01), `OrderLine` báo không hợp lệ, `ServeController` trả lỗi cho `ServeForm`, quay lại bước 7.
- **C01 A5 – Dữ liệu đã thay đổi**: tại bước 9 (C01), dòng món vừa bị hủy hoặc phiên vừa chuyển bàn; `ServeController` trả danh sách mới, quay lại bước 5.
- **C02 A1 – Dòng chưa gửi**: tại bước 4 (C02), `OrderLine` ở Chưa gửi nên sửa hoặc xóa ngay trên order chưa gửi, không tạo `CancelRequest`.
- **C02 A2 – Đang làm, dừng được**: bước 8–9 (C02) gửi số lượng dừng được; bước 11 cộng đúng số đó.
- **C02 A3 – Chỉ dừng được một phần**: bước 9 (A3) kèm số dừng được; phần đó xử lý ngay như bước 10–12 (C02), phần còn lại đi tiếp bước 10 (A3).
- **C02 A3.1 – Khách giữ món**: thay bước 12–14 (A3), `CancelRequest` (phần không dừng được) chuyển Từ chối, ghi nhật ký; `OrderLine` không đổi, món tiếp tục làm và tính tiền.
- **C02 A3.2 – Khách vẫn đổi**: sau khi quản ca duyệt (bước 15–17, A3), thêm dòng món mới liên kết dòng cũ vào order chưa gửi như bước 13 (C02).
- **C02 A4 – Sẵn sàng trở đi**: tại bước 5 (C02), `CancelRequest` tạo thẳng ở Chờ quản ca duyệt, không gửi bếp/quầy (bỏ bước 6–10 của C02), rồi vào `ref` UC-G04 và bước 15 trở đi của A3.
- **C02 A5 – Bếp/quầy từ chối vì vừa làm xong**: bước 8 (A3) bếp/quầy báo đã làm xong; bỏ bước 10–13, đi thẳng bước 14 (A3) chuyển Chờ quản ca duyệt.
- **C02 A6 – Hết món**: yêu cầu hủy xuất phát từ danh sách dòng bị ảnh hưởng của UC-B03 (BR-B10), sau đó như luồng chính với lý do "hết món".
- **C02 A7 – Món lỗi chất lượng**: miễn tiền thay bước "cộng số đã hủy" bằng "cộng số được miễn" (`qtyWaived`) sau khi quản ca duyệt qua UC-G04; làm lại thêm dòng món mới như nhánh đổi món (bước 13).
- **C02 A8 – Mang nhầm bàn**: thêm dòng món mới liên kết dòng gốc (`replaces`) ở phiên đúng hoặc phiên của bàn kia, như nhánh đổi món.
- **C02 A9 – Quản ca chưa có mặt**: `CancelRequest` giữ Chờ quản ca duyệt; yêu cầu chưa xử lý được đọc ra khi lập biên bản bàn giao ca (UC-F02, BR-F05).
- **C02 A10 – Hủy thao tác**: nhân viên đóng `CancelItemForm` trước bước 3 (C02), không ghi dữ liệu.

### 2.3 Trách nhiệm của lớp và ánh xạ thông điệp

Áp dụng nguyên tắc "dữ liệu đi cùng chức năng": kiểm tra số lượng và chuyển trạng thái dòng món đặt ở `OrderLine` vì nó giữ các số lượng đó; chuyển trạng thái yêu cầu hủy đặt ở `CancelRequest`; controller chỉ điều phối. Cột thông điệp ghi số bước theo từng biểu đồ: (C01) `seq_analysis_c01`, (C02) `seq_analysis_c02`, (A3) `seq_analysis_c02_a3`.

| Lớp phân tích | Thông điệp trong biểu đồ tuần tự | Trách nhiệm | Quy tắc BR |
| --- | --- | --- | --- |
| `«boundary» ServeForm` | (C01) 1, 5, 7, 12 | Hiển thị dòng món chờ phục vụ và số đang chờ; nhận số lượng vừa phục vụ; cập nhật danh sách | BR-C01 |
| `«boundary» CancelItemForm` | (C02) 1, 2, 15; (A3) 10, 12, 18 | Nhận dòng món, số lượng, lý do, món mới; báo không dừng được để hỏi khách; hiện kết quả, mở order chưa gửi khi đổi món | BR-C04, BR-C06 |
| `«boundary» PrepCancelScreen` | (C02) 6, 8; (A3) 8 | Hiển thị yêu cầu hủy cho bếp/quầy; nhận xác nhận dừng được (kèm số lượng) hoặc báo không dừng được | BR-C04 |
| `«boundary» RealtimeGateway` | (C01) 11; (C02) 14 | Phát cập nhật của phiên tới màn hình phục vụ, sơ đồ bàn, bếp/quầy, trang QR | BR-B09, BR-B12 |
| `«control» ServeController` | (C01) 2, 8 | Lấy dòng món chờ phục vụ; ghi nhận phục vụ | BR-C01, BR-C02, BR-G01 |
| `«control» CancelItemController` | (C02) 3, 9; (A3) 9, 13 | Nhận yêu cầu hủy; gửi tới trạm làm món; xử lý xác nhận hoặc từ chối dừng; chuyển chờ quản ca duyệt; áp kết quả duyệt; ghi nhật ký | BR-C03–C07, BR-G01 |
| `«entity» ServiceSession` | (C01) 3, 4 | Cho biết phiên đang phục vụ hoặc chờ thanh toán; liệt kê dòng món còn phần đã chuẩn bị chưa phục vụ | BR-B09 |
| `«entity» OrderLine` | (C01) 9, 10; (C02) 4, 11; (A3) 16 | Kiểm tra số phục vụ không vượt số đã chuẩn bị; ghi nhận đã phục vụ và tự sang Đã phục vụ khi đủ; cho biết trạng thái và số còn hủy được; cộng số đã hủy và tự sang Đã hủy khi hủy hết; cộng số được miễn (A7) | BR-C01, BR-C02, BR-C04, BR-C07, BR-C10 |
| `«entity» CancelRequest` | (C02) 5, 10; (A3) 14, 15, 15' | Lưu yêu cầu; chuyển trạng thái Chờ xác nhận → Chấp nhận / Từ chối / Chờ quản ca duyệt, rồi Chờ quản ca duyệt → Đã duyệt / Không duyệt (`CancelRequestStatus` trong mô hình miền); ghi người xác nhận, người duyệt | BR-C04, BR-G04 |
| `«entity» Order` | (C02) 13 | Thêm dòng món mới liên kết dòng cũ (`replaces`) vào order chưa gửi | BR-B04, BR-C05 |
| `«entity» AuditLog` | (C02) 12; (A3) 17, 16' | Ghi bất biến mọi hủy, đổi, miễn tiền, từ chối duyệt với riêng `actor` và `approver` | BR-G04, BR-G05, BR-G10 |

### 2.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ: [`vopc_c01.puml`](../uml/nhom-c/vopc_c01.puml), [`vopc_c02.puml`](../uml/nhom-c/vopc_c02.puml)

Cơ chế phân tích áp dụng cho các lớp thực thể:

| Lớp thực thể | Persistency | Security & RBAC | Bất biến / Nhật ký | Thời gian & Đồng thời |
| --- | --- | --- | --- | --- |
| `ServiceSession` | Có (module `session`) | Kiểm quyền ở backend theo vai trò (BR-G01) | – | Chỉ đọc trong nhóm C |
| `OrderLine` | Có (module `session`) | Phục vụ, thu ngân, quản ca theo ma trận nhóm G (BR-G01) | Không xóa dòng đã gửi, hủy chỉ đổi số lượng và trạng thái (BR-C07) | Cập nhật số lượng cùng `CancelRequest` và `AuditLog` trong một giao dịch; hai thiết bị cùng thao tác thì người sau nhận dữ liệu mới (C01 A5) |
| `CancelRequest` | Có (module `session`) | Duyệt hủy món đã làm, miễn tiền bằng PIN quản ca (UC-G04, BR-G04) | Yêu cầu bị từ chối vẫn lưu (hậu điều kiện thất bại UC-C02) | Giữ Chờ quản ca duyệt qua bàn giao ca (A9) |
| `Order` | Có (module `session`) | Như `OrderLine` | Dòng mới khi đổi món đi qua đọc lại và gửi (BR-B04) | – |
| `AuditLog` | Có (module `audit`) | Chỉ `QUAN_CA` xem (UC-G05) | Chỉ ghi thêm, trigger CSDL chặn UPDATE/DELETE (BR-G05) | `at` theo giờ máy chủ (BR-G10) |

Ngoài bảng trên, `RealtimeGateway` dùng cơ chế **thông báo thời gian thực** (issue #16, TV3): bếp/quầy thấy yêu cầu hủy và phục vụ thấy kết quả mà không cần tải lại (NFR02).

---

## Điểm cần nhóm chốt trước khi thiết kế (việc 7, issue #21)

1. **Ranh giới module session ↔ dispatch** (theo [`kien-truc-goi.puml`](../uml/kien-truc-goi.puml)): `OrderLine`, `CancelRequest` thuộc module `session`; màn hình bếp/quầy thuộc module `dispatch`, và `dispatch` phụ thuộc một chiều vào `session`. Vì vậy yêu cầu hủy đi từ `session` tới bếp/quầy qua bus sự kiện (như "order đã gửi"), còn xác nhận của bếp/quầy quay về bằng cách `dispatch` gọi service của `session`; không truy cập repository chéo module. Cần chốt tên sự kiện cùng TV3.
2. **Dữ liệu cho biên bản bàn giao ca (BR-F05)**: biên bản phải liệt kê "yêu cầu đổi/hủy chưa xử lý", tức các `CancelRequest` còn Chờ xác nhận hoặc Chờ quản ca duyệt (UC-C02 A9). Module `shift` đọc dữ liệu này qua service của `session` (`shift ..> session`), nên khi thiết kế cần chốt hàm đọc cùng TV1 (UC-F02).
3. **Phiếu tạm tính hết hiệu lực khi dòng món thay đổi (BR-E05)**: đã chốt ở #52, `payment` không nghe sự kiện. Mọi thao tác làm đổi dòng món (hủy, đổi, trả đồ) tăng `ServiceSession.lineVersion` trong cùng giao dịch; `payment` tự so phiên bản này khi xem tạm tính hoặc thu tiền. Nhóm C không gọi sang `payment`.
4. **BR-C01 khi hủy món đã làm** (review PR #55): BR-C01 ghi `số đã phục vụ ≤ số đã chuẩn bị ≤ số đã gọi − số đã hủy`. Khi quản ca duyệt hủy món đã làm (A3.2, A4, A5), số đã hủy tăng còn số đã chuẩn bị giữ nguyên, nên vế sau bị vi phạm. Ví dụ: gọi 2, làm xong 2, hủy 1 được duyệt → còn hiệu lực 1 nhưng đã chuẩn bị 2. Hai hướng:
   - (a) Giữ `qtyPrepared` là số bếp/quầy thực làm (biết được hao hụt); BR-C01 sửa thành `số đã phục vụ ≤ số đã chuẩn bị` và `số đã phục vụ + số đã hủy ≤ số đã gọi`. Bước 9 (C01) kiểm tra số phục vụ không vượt `min(qtyPrepared, qtyOrdered − qtyCancelled) − qtyServed`.
   - (b) Giữ nguyên câu chữ BR-C01, thêm ngoại lệ cho phần đã làm rồi bị hủy.
   TV5 đề xuất (a), vì món đã phục vụ thì không hủy (A4) nên vế `phục vụ + hủy ≤ gọi` luôn đúng và kiểm được bằng CHECK trong CSDL.
   **Đã chốt (a)** (TV1, review #55), giữ thêm vế `số đã chuẩn bị ≤ số đã gọi`; BR-C01 trong `docs/02` và CHECK `order_line_qty_check` (#56) đã cập nhật.
