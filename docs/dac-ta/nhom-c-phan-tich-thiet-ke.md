# Phân tích và thiết kế nhóm C – UC-C01 Phục vụ món, UC-C02 Đổi, hủy món, xử lý sự cố món

Người phụ trách: TV5 · Việc 6 (issue #14 – Phân tích) và Việc 7 (issue #21 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm C) nằm tại [`nhom-c.md`](nhom-c.md). Cả hai use case của nhóm đều là use case chính ★ nên đều được phân tích và thiết kế. Mục 2 là phân tích (issue #14); mục 3–5 là thiết kế (issue #21, cập nhật 10/12/2026).

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-c/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C01, luồng chính | [`seq_analysis_c01.puml`](../uml/nhom-c/seq_analysis_c01.puml) |
| Phân tích (issue #14) | Biểu đồ lớp tham gia (VOPC) UC-C01 | [`vopc_c01.puml`](../uml/nhom-c/vopc_c01.puml) |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C02, luồng chính (gồm nhánh đổi món) | [`seq_analysis_c02.puml`](../uml/nhom-c/seq_analysis_c02.puml) |
| Phân tích (issue #14) | Tuần tự mức phân tích UC-C02, luồng A3.2 (không dừng được, quản ca duyệt) | [`seq_analysis_c02_a3.puml`](../uml/nhom-c/seq_analysis_c02_a3.puml) |
| Phân tích (issue #14) | Biểu đồ lớp tham gia (VOPC) UC-C02 | [`vopc_c02.puml`](../uml/nhom-c/vopc_c02.puml) |
| Thiết kế (issue #21) | Tuần tự thiết kế UC-C01 | [`seq_design_c01.puml`](../uml/nhom-c/seq_design_c01.puml) |
| Thiết kế (issue #21) | Tuần tự thiết kế UC-C02: gửi yêu cầu, bếp/quầy trả lời, khách quyết định | [`seq_design_c02.puml`](../uml/nhom-c/seq_design_c02.puml) |
| Thiết kế (issue #21) | Tuần tự thiết kế UC-C02: quản ca duyệt bằng PIN, miễn tiền | [`seq_design_c02_approval.puml`](../uml/nhom-c/seq_design_c02_approval.puml) |
| Thiết kế (issue #21) | Tuần tự thiết kế UC-C02: liên kết món thay, chuyển món mang nhầm | [`seq_design_c02_link.puml`](../uml/nhom-c/seq_design_c02_link.puml) |
| Thiết kế (issue #21) | Lớp thiết kế nhóm C | [`class_design_c01.puml`](../uml/nhom-c/class_design_c01.puml), [`class_design_c02.puml`](../uml/nhom-c/class_design_c02.puml) |
| Thiết kế (issue #21) | Trạng thái Dòng món (việc dùng chung của TV5) | [`state_order_line.puml`](../uml/nhom-c/state_order_line.puml) |
| Thiết kế (issue #21) | Trạng thái Yêu cầu hủy | [`state_cancel_request.puml`](../uml/nhom-c/state_cancel_request.puml) |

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

## 3. Nhận diện phần tử thiết kế (Issue #21)

Áp mục 3 của mẫu vào kiến trúc đã chốt (React + NestJS modular monolith + Prisma, [`kien-truc-goi.puml`](../uml/kien-truc-goi.puml)). Bảng `order_line`, `cancel_request` thuộc module `session`; nhóm C thêm file mới vào module này, không sửa thân hàm của TV3 (gọi order, bếp/quầy) hay TV2 (mở, đóng, chuyển phiên).

### 3.1 Chỉ định phần tử thiết kế

| Lớp phân tích | Phần tử thiết kế | Module / gói |
| --- | --- | --- |
| `ServeForm` | Khối `ServePanel` trên màn hình bàn của phục vụ | ui (React) |
| `CancelItemForm` | Khối `CancelItemForm` trên màn hình bàn (hủy, đổi, hộp PIN quản ca của UC-G04) | ui (React) |
| `PrepCancelScreen` | Khối `StationCancelPanel` trên màn hình bếp/quầy (UC-B02) | ui (React) |
| `RealtimeGateway` | `RealtimeGateway` (#71): `notifyStation`, `notifyUser`, `notifyQr`, `emitToRooms` | common |
| `ServeController` | `ServeController` (REST) + `ServeService` + `ServiceLinePolicy.serve` | session |
| `CancelItemController` | `CancelRequestController` (REST) + `CancelRequestService` + `ServiceLinePolicy.cancel`; route bếp/quầy cũng ở `CancelRequestController`, quyền `DispatchPolicy.operateStation` (không sửa `StationController` của TV3) | session |
| (kiểm tra số lượng, chuyển trạng thái của `OrderLine`) | Hàm thuần, không đọc CSDL, test bằng Vitest: `line-quantities.ts` (phục vụ), `cancel-quantities.ts` (hủy, miễn tiền; tách file để không đụng phần trả đồ của UC-E01) | session |
| `OrderLine` | Model Prisma `OrderLine`; đọc, khóa hàng qua `OrderRepository.findLineWithOrderForUpdate` (TV3); ghi số lượng qua `ServiceLineRepository.updateQuantities` (phục vụ), `updateCounts` (hủy, miễn tiền), khóa lạc quan theo `version` | session |
| `CancelRequest` | Model Prisma `CancelRequest` + `CancelRequestRepository` | session |
| `ServiceSession` | `SessionRepository.bumpLineVersion` (TV3) | session |
| `Order` | Đổi món, làm lại: dòng mới gọi qua UC-B01 (`draft-lines`, `orders/submit`), sau đó liên kết bằng `POST /api/order-lines/{id}/replaces` | session (TV3, TV5) |
| `AuditLog` | `AuditService.record(entry, tx)` | audit |
| (phê duyệt UC-G04) | `CredentialsService.verifySupervisorPin(supervisorId, pin, action, device)` (#74) | auth |
| (khóa dòng đã thu tiền, BR-E08) | Lớp trừu tượng `BilledLineGuard` trong `common`, `payment` cài đặt (cùng cách `CurrentShift`, chốt ở #66) | common, payment |

### 3.2 Giao diện module

**API** (mọi route cần đăng nhập và có `@Can`; đầu vào kiểm bằng Zod; quản ca qua mọi quyền bằng `before()`):

| Route | Use case | Quyền |
| --- | --- | --- |
| `GET /api/sessions/{id}/serve-lines` | C01 bước 2–3 | `ServiceLinePolicy.serve`: phục vụ |
| `POST /api/order-lines/{id}/serve` `{quantity, version}` | C01 bước 4–7, A1, A2, A5 | `serve` |
| `GET /api/sessions/{id}/cancel-requests` | C02: xem yêu cầu của phiên | `ServiceLinePolicy.cancel`: phục vụ, thu ngân |
| `POST /api/order-lines/{id}/cancel-requests` `{quantity, reason, note?, version}` | C02 bước 1–4, A4, A6 | `cancel` |
| `POST /api/cancel-requests/{id}/decision` `{keep}` | C02 A3.1, A3.2 | `cancel` |
| `POST /api/cancel-requests/{id}/approval` `{supervisorId, pin, approved}` | C02 A3.2, A4, A5 + UC-G04 | `cancel` (PIN quản ca kiểm trong yêu cầu) |
| `POST /api/order-lines/{id}/waive` `{quantity, reason, supervisorId, pin, version}` | C02 A7, A8 + UC-G04 | `cancel` (PIN quản ca) |
| `POST /api/order-lines/{id}/replaces` `{replacesId}` | C02 bước 7, A7, A8: liên kết dòng mới với dòng cũ (BR-C05) | `cancel` |
| `POST /api/order-lines/{id}/misserved-transfer` `{targetSessionId, quantity, version, note?}` | C02 A8: chuyển phần đã dùng sang phiên bàn nhận nhầm (BR-C09) | `cancel` (không cần PIN) |
| `GET /api/stations/{station}/cancel-requests` | C02 bước 4 phía bếp/quầy | `DispatchPolicy.operateStation`: bếp, quầy bia |
| `POST /api/cancel-requests/{id}/station-response` `{stoppableQty, finished}` | C02 bước 5, A2, A3, A5 | `operateStation`, đúng trạm của món |

Theo ma trận phân quyền (`docs/02` mục G): "Phục vụ món" – phục vụ, quản ca; "Hủy món chưa làm" – phục vụ, thu ngân, quản ca, bếp/quầy xác nhận; "Hủy món đã làm, miễn tiền" – quản ca duyệt. Lý do (`reason`) là một trong sáu giá trị của BR-C06, Zod kiểm; chọn "khác" thì bắt buộc `note`.

**Gọi sang module khác:**

| Module | Phương thức | Mục đích | BR |
| --- | --- | --- | --- |
| common (shift cài) | `CurrentShift.require(staffId, tx)` | Tiền điều kiện: đang trong ca | BR-F01 |
| common (payment cài) | `BilledLineGuard.lockedLineIds(lineIds, tx)` *(đề xuất)* | Dòng thuộc hóa đơn đã có giao dịch thành công thì không hủy, không miễn tiền | BR-E08 |
| auth | `CredentialsService.verifySupervisorPin(...)` (#74) | Duyệt hủy món đã làm, miễn tiền | BR-G03, BR-G04 |
| audit | `AuditService.record(entry, tx)` | Nhật ký mọi hủy, đổi, miễn tiền | BR-G04, BR-G05 |
| common | `DomainEventBus.publish('cancel.requested' / 'cancel.resolved', …)` (đã có trong `domain-event.bus.ts`, #71) | Báo bếp/quầy, báo kết quả | BR-C04 |
| common | `RealtimeGateway.notifyStation`, `notifyUser`, `notifyRole`, `notifyQr`, `emitToRoom` | Báo trạm, người gửi yêu cầu, quản ca; cập nhật màn hình phục vụ, trang QR | BR-B09, BR-B12 |

**Nhóm C export cho module khác:** `CancelRequestService.findPendingForStation` (dispatch). Biên bản bàn giao (UC-F02, BR-F05) đếm `cancel_request` ở `PENDING`, `AWAITING_APPROVAL` trong `SessionService.getOpenWorkForStaff` của TV1 (#73), cùng module `session`.

### 3.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency, tính nguyên tử | Một giao dịch ở ranh giới thao tác: ghi `order_line`, `cancel_request`, `line_version`, `audit_log` cùng nhau | `prisma.$transaction(async (tx) => …)`, truyền `tx` xuống repository và `AuditService` |
| Đồng thời – hai thiết bị cùng sửa một dòng (C01 A5) | Khóa bi quan trong giao dịch + khóa lạc quan theo phiên bản client đã xem | `SELECT … FOR UPDATE` (`findLineWithOrderForUpdate`); `updateMany WHERE id = ? AND version = ?`, `count = 0` hoặc `version` khác → 409 `LINE_CHANGED`, form tải lại |
| Ràng buộc số lượng (BR-C01, BR-C07, BR-E03) | Kiểm trong `LineQuantities` trước khi ghi; CSDL chặn lần cuối | CHECK `order_line_qty_check`, `qty_cancelled ≤ qty_ordered`, `qty_returned + qty_waived ≤ qty_served` (`docs/05` mục 4) |
| Tạm tính hết hiệu lực (BR-E05) | Mọi thao tác đổi số lượng của dòng tăng `lineVersion` của phiên trong cùng giao dịch | `SessionRepository.bumpLineVersion(sessionId, tx)` |
| Phê duyệt (UC-G04, BR-G04) | PIN quản ca kiểm trong cùng yêu cầu, ngoài giao dịch của thao tác gốc để lần sai vẫn được lưu | `verifySupervisorPin` (#74); nhật ký ghi `actorId` (người đề nghị) và `approverId` riêng |
| Security (BR-G01) | Policy theo vai trò ở backend; bếp/quầy chỉ trả lời yêu cầu của trạm mình | `@Can(ServiceLinePolicy, 'serve' / 'cancel')`, `@Can(DispatchPolicy, 'operateStation')` |
| Thời gian (BR-G10) | Giờ máy chủ | `ClockService.now()` cho `resolvedAt`, nhật ký |
| Thời gian thực (NFR02) | Sau commit, session đẩy tới trạm, phòng phiên, người yêu cầu, quản ca và trang QR; vẫn phát sự kiện miền cho module khác | `RealtimeGateway`: `cancel.requested` (trạm), `cancel.updated` (phòng `session:{id}`, trạm), `cancel.resolved` (người gửi), `cancel.awaiting_approval` (vai QUAN_CA), `line.waived` (phòng phiên), `line.status_changed` (QR); `DomainEventBus.publish('cancel.requested' / 'cancel.resolved')`. Không tạo `CancelRelay` trong dispatch vì phải sửa `dispatch.module.ts` của TV3 |

Mẫu thiết kế: Façade (module chỉ lộ service), Repository, tách Controller – Service; quy tắc số lượng gom vào hàm thuần `LineQuantities` (giống `BillingCalculator` của TV4) để kiểm thử không cần CSDL; Observer qua `DomainEventBus` để `session` không phụ thuộc `dispatch`.

## 4. Thiết kế use case (Issue #21)

Thông báo mức phân tích (mục 2.2) thành lời gọi có tham số và kiểu trả về. Khối `group tx` chạy trong một giao dịch CSDL.

### 4.1 UC-C01 Phục vụ món

Biểu đồ: [`seq_design_c01.puml`](../uml/nhom-c/seq_design_c01.puml)

| Thông báo | Xử lý, quy tắc |
| --- | --- |
| 4–6 | Dòng chờ phục vụ là dòng có `qtyServable = min(qtyPrepared, qtyOrdered − qtyCancelled) − qtyServed > 0`. Lấy `min` vì `qtyPrepared` không giảm khi hủy món đã làm (BR-C01 bản chốt #55) |
| 12 | Chưa nhận ca: 403 (BR-F01) |
| 13 | Khóa hàng dòng món; phiên phải Đang phục vụ hoặc Chờ thanh toán; `version` khác: 409 `LINE_CHANGED` (A5) |
| 14 | `quantity` nguyên, `1 ≤ quantity ≤ qtyServable`, sai thì 400 (A2). Đủ số còn hiệu lực thì Đã phục vụ (BR-C02), chưa đủ giữ trạng thái (A1) |
| 15–16 | Ghi số lượng, `version + 1`; tăng `lineVersion` vì số tính tiền đổi (BR-E05). Phục vụ không thuộc danh sách phải ghi nhật ký của BR-G05 nên không ghi `AuditLog` |
| 17–18 | Sau commit: cập nhật màn hình phục vụ của phiên, sơ đồ bàn và trang QR (BR-B12) |

### 4.2 UC-C02 Đổi, hủy món

Biểu đồ: [`seq_design_c02.puml`](../uml/nhom-c/seq_design_c02.puml), [`seq_design_c02_approval.puml`](../uml/nhom-c/seq_design_c02_approval.puml)

| Thông báo | Xử lý, quy tắc |
| --- | --- |
| (c02) 4 | Dòng Chưa gửi: 400 `LINE_NOT_SENT`, sửa/xóa trên order nháp của UC-B01 (A1, BR-B04). Dòng đang có yêu cầu `PENDING` hoặc `AWAITING_APPROVAL`: 409 `CANCEL_PENDING` (mỗi dòng một lượt hủy tại một thời điểm, để không phải giữ chỗ số lượng giữa các yêu cầu) |
| (c02) 5 | Dòng thuộc hóa đơn đã có giao dịch thành công: 409 `LINE_BILLED` (BR-E08) |
| (c02) 6–8 | Tách số lượng theo BR-C04 ("dòng nhiều phần: phần chưa làm hủy ngay, phần đang làm theo nhánh Đang làm"): phần chưa làm thành một yêu cầu `PENDING` gửi bếp/quầy; phần đã làm chưa phục vụ thành một yêu cầu `AWAITING_APPROVAL` (A4). Phần đã phục vụ không hủy được: lỗi thì miễn tiền (A7), chai/lon chưa mở thì trả theo UC-E01 (BR-C08) |
| (c02) 10–12 | Sau commit phát `cancel.requested` lên `DomainEventBus` và gọi `RealtimeGateway.notifyStation` tới trạm làm món |
| (c02) 20–25 | Bếp/quầy nhập số còn dừng được `stoppableQty` (0…quantity). Phần dừng được hủy ngay. Bằng `quantity` → Chấp nhận; báo vừa làm xong → Chờ quản ca duyệt (A5); còn lại giữ Chờ xác nhận với `stoppableQty` đã ghi, chờ khách quyết định (A3) |
| (c02) 34–37 | Khách giữ món → Từ chối (A3.1); vẫn hủy → Chờ quản ca duyệt (A3.2) |
| (approval) 4 | PIN quản ca kiểm trước giao dịch; sai PIN 401, quản ca bị khóa, chưa nhận ca 403 (UC-G04) |
| (approval) 8–12 | Duyệt: hủy phần còn lại `quantity − (stoppableQty ?? 0)`, không tính tiền; không duyệt: món tiếp tục làm và tính tiền. Nhật ký ghi riêng người đề nghị và người duyệt (BR-G04) |
| (approval) 24 | Miễn tiền chỉ trên phần đã phục vụ chưa trả, chưa miễn (BR-E03, BR-C10) |
| (approval) 30 | Làm lại (A7), làm lại cho phiên đúng (A8), đổi món (bước 7): gọi dòng mới theo UC-B01 rồi liên kết với dòng gốc bằng `LineReplacementService.link`. Bàn nhận nhầm đã dùng và đồng ý trả (A8): `LineReplacementService.transferMisserved` trong một giao dịch: cộng số được miễn của dòng gốc, thêm order đã gửi ở phiên kia gồm dòng Đã phục vụ cùng giá, `replacesId` trỏ dòng gốc, tăng `lineVersion` hai phiên, nhật ký `ITEM_MISSERVED_TRANSFERRED` (BR-C05, BR-C09, BR-E05) |

Yêu cầu chưa xử lý (`PENDING`, `AWAITING_APPROVAL`) không có hạn: quản ca chưa có mặt thì yêu cầu nằm trong biên bản bàn giao ca (A9, BR-F05).

## 5. Thiết kế lớp và dữ liệu (Issue #21)

### 5.1 Biểu đồ lớp thiết kế

Biểu đồ: [`class_design_c01.puml`](../uml/nhom-c/class_design_c01.puml), [`class_design_c02.puml`](../uml/nhom-c/class_design_c02.puml)

- Trách nhiệm của `OrderLine` ở mục 2.3 ("kiểm tra số phục vụ", "tự sang Đã phục vụ", "cộng số đã hủy, số được miễn") chuyển vào `LineQuantities` vì model Prisma chỉ là dữ liệu. `CancelRequest` chuyển trạng thái trong `CancelRequestService`, theo đúng biểu đồ 5.3.
- `session` không gọi service của `dispatch`: yêu cầu hủy tới trạm bằng `RealtimeGateway` (common); route bếp/quầy trả lời đặt ở `CancelRequestController` của session, chỉ dùng lớp quyền `DispatchPolicy.operateStation`, service kiểm thêm đúng trạm của món (BR-G01).
- `session` không đọc bảng của `payment`: kiểm BR-E08 qua `BilledLineGuard` đặt ở `common`, `payment` cài đặt, như `CurrentShift`.

### 5.2 Biểu đồ trạng thái Dòng món

Biểu đồ: [`state_order_line.puml`](../uml/nhom-c/state_order_line.puml). Việc dùng chung của TV5 (`docs/03`), gom các chuyển trạng thái của UC-B01, UC-B02 (TV3), UC-C01, UC-C02 (TV5), UC-E01 (TV4).

| Trạng thái đầu | Sự kiện | Điều kiện | Hành động | Trạng thái đích | BR |
| --- | --- | --- | --- | --- | --- |
| – | Thêm dòng vào order nháp | Món còn bán, chưa hết | Giá chốt lúc gọi | Chưa gửi | BR-B02, BR-B03 |
| Chưa gửi | Sửa / xóa | – | Sửa, xóa tự do | Chưa gửi / (xóa) | BR-B04 |
| Chưa gửi | Gửi order | Đã đọc lại, có mã chống trùng | `qtySent = qtyOrdered`, `lineVersion++` | Đã gửi | BR-B04–B06 |
| Đã gửi | Bếp/quầy bắt đầu | – | – | Đang làm | BR-B08 |
| Đã gửi, Đang làm | Bếp/quầy báo xong | `qtyPrepared` đủ số còn hiệu lực | `qtyPrepared += n` | Sẵn sàng | BR-B08, BR-B09 |
| Đang làm | Bếp/quầy báo xong một phần | chưa đủ | `qtyPrepared += n` | Đang làm | BR-B08 |
| Đang làm, Sẵn sàng | Báo xong nhầm `n` phần | Không có yêu cầu hủy đang mở, `1 ≤ n ≤ qtyPrepared − qtyServed`, `qtyPrepared` không vượt số còn hiệu lực | `qtyPrepared -= n`, báo phục vụ và ghi nhật ký | Đang làm | BR-B08, BR-C01, BR-G05 |
| Đang làm, Sẵn sàng | Phục vụ `n` | `n ≤ qtyServable` | `qtyServed += n` | giữ, hoặc Đã phục vụ khi đủ số còn hiệu lực | BR-C01, BR-C02 |
| Đã gửi, Đang làm, Sẵn sàng | Hủy được chấp nhận / duyệt | – | `qtyCancelled += n`; `nextStatus()` | Đã hủy / Đã phục vụ / Sẵn sàng / giữ | BR-C04, BR-C07 |
| Đã phục vụ | Miễn tiền | Quản ca duyệt | `qtyWaived += n` | Đã phục vụ | BR-C10, BR-E03 |
| Đã phục vụ | Trả đồ | Quầy bia xác nhận, `qtyReturned = qtyServed` | – | Đã trả | BR-C08 (UC-E01) |

### 5.3 Biểu đồ trạng thái Yêu cầu hủy

Biểu đồ: [`state_cancel_request.puml`](../uml/nhom-c/state_cancel_request.puml)

Enum `CancelRequestStatus` đã có đủ sáu giá trị. Hai bước con của Chờ xác nhận (chờ bếp/quầy, chờ khách quyết định) phân biệt bằng `stoppableQty` null hay đã ghi, nên không cần thêm giá trị enum hay cột.

| Trạng thái đầu | Sự kiện | Trạng thái đích | Ghi |
| --- | --- | --- | --- |
| – | Gửi yêu cầu, phần chưa làm | Chờ xác nhận | `requestedBy`, `reason`, `quantity` |
| – | Gửi yêu cầu, phần đã làm (A4) | Chờ quản ca duyệt | như trên |
| Chờ xác nhận | Bếp/quầy: dừng được hết | Chấp nhận | `confirmedBy`, `stoppableQty`, `resolvedAt` |
| Chờ xác nhận | Bếp/quầy: dừng được một phần hoặc không (A3) | Chờ xác nhận (chờ khách) | `confirmedBy`, `stoppableQty` |
| Chờ xác nhận | Bếp/quầy: vừa làm xong (A5) | Chờ quản ca duyệt | `confirmedBy`, `stoppableQty` |
| Chờ xác nhận (chờ khách) | Khách giữ món / vẫn hủy | Từ chối / Chờ quản ca duyệt | `resolvedAt` khi Từ chối |
| Chờ quản ca duyệt | Quản ca duyệt / không duyệt bằng PIN | Đã duyệt / Không duyệt | `approvedBy`, `resolvedAt` |

### 5.4 Ánh xạ CSDL

Không thêm bảng hay cột: `order_line`, `cancel_request` đã có trong migration `20261205120000_domain_model` (`docs/05` mục 3). Cột dùng: `order_line.qty_served`, `qty_cancelled`, `qty_waived`, `status`, `version`, `replaces_id`; `cancel_request.quantity`, `reason`, `status`, `stoppable_qty`, `requested_by_id`, `confirmed_by_id`, `approved_by_id`, `created_at`, `resolved_at`; `service_session.line_version`. Ràng buộc CSDL chặn lần cuối: `order_line_qty_check`, `cancel_request_quantity_check`, khóa ngoại `RESTRICT` trên chuỗi phiên → order → dòng món → yêu cầu hủy (BR-C07). Mã nhật ký: `CANCEL_REQUESTED`, `CANCEL_CONFIRMED`, `CANCEL_KEPT`, `CANCEL_ESCALATED`, `CANCEL_APPROVED`, `CANCEL_DENIED`, `ITEM_WAIVED`; báo cáo chốt ca (BR-F08, #74) đọc `CANCEL_CONFIRMED`, `CANCEL_APPROVED` (hủy món) và `ITEM_WAIVED` (miễn tiền).

## 6. Trả đồ chai/lon/két (UC-E01 bước 4–7, chốt 11/12)

UC-E01 do TV4 đặc tả (`nhom-eh.md`); phần ghi đồ trả và quầy bia xác nhận (BR-C08) do TV5 thiết kế, cài trong module `session`. TV4 gắn giao diện vào trang thanh toán và chặn tạm tính khi còn yêu cầu chờ.

### 6.1 Vì sao có bảng `return_request`

BR-C08 chỉ đòi quầy bia xác nhận trước khi ghi số đã trả; lịch sử đã có nhật ký (BR-G05). Nhưng đặc tả UC-E01 có trạng thái chờ giữa hai người: nhân viên ghi rồi gửi quầy (bước 5–6), quầy nhận số khác (A4), trong lúc chờ chưa lập tạm tính và nhân viên được rút yêu cầu (A5). Hai thiết bị phải cùng thấy yêu cầu đang chờ, nên cần một bảng tối thiểu: một hàng cho mỗi dòng món được trả, không thêm cột vào `order_line`.

| Trạng thái | Sự kiện | Trạng thái đích | Ghi |
| --- | --- | --- | --- |
| – | Phục vụ, thu ngân gửi số trả | Chờ xác nhận (`PENDING`) | `quantity`, `requestedBy` |
| Chờ xác nhận | Quầy bia xác nhận số thực nhận (0..`quantity`) | Đã xác nhận (`CONFIRMED`) | `confirmedQty`, `confirmedBy`, `resolvedAt`; cộng vào dòng món |
| Chờ xác nhận | Khách giữ lại đồ (A5) | Đã rút (`WITHDRAWN`) | `resolvedAt` |

Ràng buộc CSDL (migration `20261211011836_return_request`): CHECK theo trạng thái viết bằng CASE, CHECK số lượng, unique một phần mỗi dòng món tối đa một yêu cầu `PENDING` (`docs/05` mục 4).

### 6.2 API

| Route | Bước | Quyền (`ReturnPolicy`) | Lỗi |
| --- | --- | --- | --- |
| `GET /api/sessions/{id}/returnable-lines` | 4: mọi dòng đã phục vụ còn phải trả tiền; `returnable` theo cờ của đơn vị bán, `sentAt` là giờ gửi lượt gọi (in trên phiếu kiểm đồ), kèm số còn trả được (trừ số đang chờ), yêu cầu đang chờ | `check`: phục vụ, thu ngân | 404 phiên |
| `POST /api/sessions/{id}/return-requests` `{lines:[{orderLineId, quantity, version}]}` | 5–6, A3 | `check` | 400 `RETURN_NOT_ALLOWED` (P07), `INVALID_RETURN_QUANTITY` (A3), `LINE_NOT_IN_SESSION`; 409 `LINE_CHANGED`, `RETURN_PENDING`, `SESSION_NOT_OPEN`; 403 chưa nhận ca |
| `POST /api/sessions/{id}/items-checked` `{lineVersion?, supervisorId?, pin?}` | 5, 7, A10: kiểm đồ xong (BR-E02); thu ngân phải gửi PIN quản ca (UC-G04) | `check` | 404 phiên; 409 `SESSION_NOT_AWAITING_PAYMENT`, `UNSERVED_LINES`, `RETURN_PENDING`, `LINES_CHANGED` (món đã đổi sau khi đọc danh sách); 403 chưa nhận ca, `SUPERVISOR_REQUIRED`; 401 sai PIN |
| `POST /api/return-requests/{id}/withdraw` | A5 | `check` | 409 `RETURN_NOT_PENDING` |
| `GET /api/return-requests/pending` | 6: màn quầy bia | `confirm`: quầy bia | |
| `POST /api/return-requests/{id}/confirm` `{confirmedQty}` | 7, A4 | `confirm` | 400 `INVALID_RETURN_QUANTITY`; 409 `RETURN_NOT_PENDING`, `SESSION_NOT_OPEN`, `LINE_CHANGED` |

Quản ca có mọi quyền qua `before()`. Cùng mẫu `ServeService`: một giao dịch mỗi thao tác, khóa dòng bằng `OrderRepository.findLineWithOrderForUpdate` (thứ tự khóa dòng món → yêu cầu), sự kiện realtime phát sau commit.

Khi quầy bia xác nhận: `applyReturn` (hàm thuần trong `LineQuantities`) cộng `qtyReturned` (đơn vị thường) hoặc `bottlesReturned` (két bán giá riêng, BR-E04), dòng Đã phục vụ không còn số tính tiền thì sang Đã trả; `version` dòng + 1; `SessionRepository.bumpLineVersion` (BR-E05) nên tạm tính cũ hết hiệu lực. Nhận 0 thì chỉ đóng yêu cầu, không đổi dòng. Gửi và rút yêu cầu không đổi số tính tiền nên không tăng `lineVersion`. `BillingCalculator` của TV4 đã trừ đúng hai cột này, không phải sửa.

Nhật ký (BR-G05): `ITEMS_CHECKED` (thu ngân kiểm hộ thì quản ca là `approverId`), `RETURN_REQUESTED`, `RETURN_WITHDRAWN` (người thao tác); `RETURN_CONFIRMED` ghi người ghi là `actorId`, quầy bia là `approverId` (BR-G04), kèm số lượng trước/sau. Sự kiện: `return.requested` tới `station:BAR`; `return.changed` tới `session:{id}`; `return.resolved` tới người ghi và `station:BAR`; dòng đổi trạng thái thì `line.status_changed` tới trang QR (BR-B12); kiểm đồ xong thì `session.items_checked` tới thu ngân, quản ca.

### 6.3 Ba mặc định khi quy tắc chưa nói rõ

1. **Nhận biết đồ được trả (P07).** Đơn vị bán có cờ `returnable` (migration `20261225180000_returnable_unit_prebill_print`). Migration bật cờ cho chai, lon, đơn vị có `bottlesPerUnit` và hai món đóng gói đang bán (khăn lạnh, rượu chai); đơn vị mới do quản ca bật ở màn Thực đơn. Trước 25/12/2026 chương trình nhận biết bằng tên đơn vị nên gói lạc, khăn chưa bóc không trả được. Két có giá hoàn (`refundPerBottle`) trả theo chai, cùng điều kiện với `BillingCalculator`; két không khai giá hoàn trả theo két.
2. **Trả đồ chặn dòng đã thu tiền (BR-E15; sửa 15/12 theo audit N3).** Bản đầu cho rằng BR-E08 chỉ cấm hủy, miễn tiền nên trả đồ không kiểm `BilledLineGuard`. Audit 14/12 cho thấy khách trả xong, gọi thêm (phiên quay về Đang phục vụ, BR-B01) rồi trả lon thì hóa đơn Đã thanh toán bị tính lại số tiền, trái BR-E15. Nay ghi yêu cầu và quầy xác nhận đều gọi `BilledLineGuard`: dòng thuộc hóa đơn Trả một phần hoặc Đã thanh toán thì 409 `LINE_BILLED` (quầy vẫn ghi nhận 0 được để đóng yêu cầu), danh sách kiểm đồ bỏ các dòng này. Kiểm đồ vẫn làm trước tạm tính (BR-E02). Phiên đã thanh toán hoặc đã đóng vẫn bị chặn (409 `SESSION_NOT_OPEN`).
3. **BR-E02 "bắt buộc kiểm đồ" chặn ở cả giao diện và máy chủ.** Phiên lưu người và giờ kiểm đồ (`itemsCheckedById`, `itemsCheckedAt`, thêm 25/12) để thu ngân ở máy khác không phải kiểm lại; gửi order, nhận món mang nhầm và gộp phiên xóa hai cột này. `ReturnEntryPanel` (`frontend/src/Returns.tsx`) gọi `onChecked` khi phiên không còn món phải trả tiền (A2), khi bấm "Đã kiểm đồ", hoặc khi mọi yêu cầu đã gửi được quầy xử lý (hai trường hợp sau gọi `items-checked` trước); trang thanh toán chỉ mở nút Tạm tính sau `onChecked`. Backend chặn tạm tính, lập, tách, gộp hóa đơn khi còn yêu cầu chờ (`ReturnRequestService.hasPending`, A5: 409 `RETURN_PENDING`) và khi chưa kiểm đồ mà còn món phải trả (`needsCheck`: 409 `ITEMS_NOT_CHECKED`). Xác nhận một chuyển khoản đang chờ vẫn ghi được, món gọi thêm chưa kiểm thì để ngoài hóa đơn đó, kiểm xong mới vào hóa đơn mới. Đóng phiên thất thu (UC-F04) không qua kiểm đồ vì khách đã bỏ về.

### 6.4 Phần của TV4

- `invoice.service.ts` `prebill` (và lập hóa đơn nếu cần): `hasPending(sessionId, tx)` trả true thì 409 "Chờ quầy bia xác nhận đồ trả" (A5). `SessionModule` đã export `ReturnRequestService`; nối qua một port trong `payment/ports.ts`.
- `PaymentPage`: thêm một dòng `<ReturnEntryPanel sessionId={id} onChecked={() => setChecked(true)} />`, nút Tạm tính chỉ bật khi `checked`.
- `nhom-eh-phan-tich-thiet-ke.md` mục 9 điểm 2: `ReturnRequest` đã chốt theo mục này.

---

## Điểm cần nhóm chốt

Điểm 1–4 đặt ra trước khi thiết kế (cập nhật 10/12):

1. **Ranh giới module session ↔ dispatch, tên sự kiện:** **đã có**. TV3 đã khai báo `cancel.requested`, `cancel.resolved` trong `DomainEventMap` (#71). Nhóm C phát hai sự kiện này và tự đẩy tới trạm bằng `RealtimeGateway` (không tạo `CancelRelay`, vì phải đăng ký trong `dispatch.module.ts` của TV3).
2. **Dữ liệu cho biên bản bàn giao (BR-F05):** **đã có**. TV1 đếm `cancel_request` ở `PENDING`, `AWAITING_APPROVAL` trong `SessionService.getOpenWorkForStaff` (#73, chưa merge).
3. **Phiếu tạm tính hết hiệu lực (BR-E05):** đã chốt ở #52; nhóm C tăng `lineVersion` ở mọi thao tác đổi số lượng, kể cả phục vụ (mục 4.1).
4. **BR-C01 khi hủy món đã làm:** đã chốt (a) ở #55.

Điểm mới khi thiết kế, cần chốt trước khi cài:

5. **Kiểm BR-E08 (TV4):** `session` cần biết dòng món đã thuộc hóa đơn có giao dịch thành công. Đề xuất lớp trừu tượng `BilledLineGuard.lockedLineIds(orderLineIds, tx?)` trong `common`, `payment` cài đặt bằng `invoice_line` ⨝ `invoice` (`status` là `PARTIALLY_PAID`, `PAID`). Chưa có bản cài đặt thì mặc định không khóa dòng nào. **Đã cài (UC-C02):** `common/billed-line.guard.ts` có `BilledLineGuard` và bản mặc định `NoBilledLineGuard`, đăng ký trong `SessionModule`; TV4 thay `useClass` bằng bản thật.
6. **`replacesId` (đã cài 13/12, #100):** không sửa `OrderService.addDraftLine`; dòng mới gọi như thường rồi liên kết bằng route riêng của nhóm C. Chuyển phần đã dùng sang bàn nhận nhầm không cần PIN quản ca vì BR-C09 chỉ bắt duyệt khi miễn tiền (bàn nhầm không đồng ý trả); đây là mặc định suy từ quy tắc.
7. **Mã nhật ký (TV1, #74):** dùng các mã ở mục 5.4 cho báo cáo chốt ca (BR-F08).
