# Phân tích và thiết kế nhóm A+D – UC-A04 Đón khách, mở phiên, UC-D01 Chuyển bàn

Người phụ trách: TV2 · Việc 6 (issue #11 – Phân tích) và Việc 7 (issue #18 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm A, D, F) nằm tại [`nhom-adf.md`](nhom-adf.md). Hai use case chính ★ của nhóm A+D là UC-A04 và UC-D01 nên được phân tích. Tài liệu gồm: phân tích UC-A04 và UC-D01 (mục 2, issue #11), thiết kế (mục 3–5, issue #18), điểm cần chốt (mục 6) và kịch bản kiểm thử nhóm A+D (mục 7, issue #37).

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-adf/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #11) | Hoạt động UC-A04 có làn bơi | [`act_a04.puml`](../uml/nhom-adf/act_a04.puml) |
| Phân tích (issue #11) | Tuần tự mức phân tích UC-A04, luồng chính | [`seq_analysis_a04.puml`](../uml/nhom-adf/seq_analysis_a04.puml) |
| Phân tích (issue #11) | Biểu đồ lớp tham gia (VOPC) UC-A04 | [`vopc_a04.puml`](../uml/nhom-adf/vopc_a04.puml) |
| Phân tích (issue #11) | Tuần tự mức phân tích UC-D01, luồng chính | [`seq_analysis_d01.puml`](../uml/nhom-adf/seq_analysis_d01.puml) |
| Phân tích (issue #11) | Biểu đồ lớp tham gia (VOPC) UC-D01 | [`vopc_d01.puml`](../uml/nhom-adf/vopc_d01.puml) |
| Thiết kế (issue #18) | Tuần tự mức thiết kế UC-A04 | [`seq_design_a04.puml`](../uml/nhom-adf/seq_design_a04.puml) |
| Thiết kế (issue #18) | Tuần tự mức thiết kế UC-D01 | [`seq_design_d01.puml`](../uml/nhom-adf/seq_design_d01.puml) |
| Thiết kế (issue #18) | Trạng thái Bàn | [`state_table.puml`](../uml/nhom-adf/state_table.puml) |
| Thiết kế (issue #18) | Trạng thái Lượt đặt bàn | [`state_reservation.puml`](../uml/nhom-adf/state_reservation.puml) |
| Thiết kế (issue #18) | Trạng thái Phiên phục vụ | [`state_session.puml`](../uml/nhom-adf/state_session.puml) |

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

### 2.5 Phân tích use case UC-D01 Chuyển bàn (Issue #11)

**Tìm lớp phân tích (BCE)**

| Stereotype | Lớp phân tích | Lý do |
| --- | --- | --- |
| `«boundary»` | `TransferForm` | Màn hình chuyển bàn: hiện bàn đích hợp lệ, chọn bàn đích và lý do |
| `«boundary»` | `StationScreen` | Màn hình bếp/quầy nhận vị trí mới của các dòng món đang làm (BR-D02) |
| `«control»` | `TransferController` | Điều phối chuyển bàn |
| `«entity»` | `ServiceSession` | Phiên được chuyển (không tạo lại order) |
| `«entity»` | `SessionTable` | Bỏ bàn nguồn, gắn bàn đích; giữ lịch sử |
| `«entity»` | `Table` | Bàn đích sang Có khách, bàn nguồn sang Chờ dọn (BR-D01) |
| `«entity»` | `Reservation` | Loại bàn đích đang giữ cho lượt đặt sắp tới |
| `«entity»` | `OrderLine` (Dòng món) | Dòng chưa phục vụ cần báo vị trí mới |
| `«entity»` | `AuditLog` (Nhật ký thao tác) | Ghi người chuyển, giờ, bàn cũ/mới, lý do (BR-G05) |

**Biểu đồ tuần tự mức phân tích:** [`seq_analysis_d01.puml`](../uml/nhom-adf/seq_analysis_d01.puml). Luồng A2, A3 (bàn có khách, bàn đang giữ): từ chối ở thông báo 9 hoặc 5. Luồng A5 (phiên nhiều bàn): thông báo 11 chỉ bỏ bàn nguồn đã chọn, các bàn còn lại giữ nguyên.

**Trách nhiệm của lớp**

| Lớp | Trách nhiệm |
| --- | --- |
| `«boundary» TransferForm` | hiện danh sách bàn đích, nhận bàn đích và lý do |
| `«boundary» StationScreen` | hiện bàn mới của các món đang làm |
| `«control» TransferController` | lấy bàn đích hợp lệ, thực hiện chuyển trong một giao dịch, báo bếp/quầy, ghi nhật ký |
| `«entity» Table` | cho biết còn Trống không; đổi sang Có khách / Chờ dọn |
| `«entity» Reservation` | cho biết có giữ bàn trong khoảng [bây giờ, bây giờ + P04) không |
| `«entity» SessionTable` | gắn bàn, bỏ bàn (đặt `detachedAt`), bảo đảm mỗi bàn tối đa một phiên mở (BR-D09) |

**Biểu đồ lớp tham gia (VOPC):** [`vopc_d01.puml`](../uml/nhom-adf/vopc_d01.puml)

**Cơ chế phân tích bổ sung cho UC-D01**

| Cơ chế | Giải thích |
| --- | --- |
| Concurrency | hai nhân viên cùng chọn một bàn đích: chỉ một người thành công (BR-D09) |
| Audit | nhật ký chỉ ghi thêm, ghi người chuyển, giờ, bàn cũ/mới, lý do (BR-G05) |
| Security | chỉ vai trò phục vụ, thu ngân, quản ca; kiểm ở backend (BR-G01); phải đang trong ca (BR-F01) |
| Real-time | sơ đồ bàn và bếp/quầy cập nhật ≤ 2 giây (NFR01) |

## 3. Nhận diện phần tử thiết kế (việc 7)

> Route, tên phương thức và policy dưới đây đã được đối chiếu với code trên `main` sau khi PR #76–#81 được merge. Phần chưa có code (module đặt bàn, ghép bàn, gợi ý bàn theo số khách, `transfer-targets`) ghi rõ là dự kiến.

### 3.1 Chỉ định phần tử thiết kế

| Phần tử phân tích | Phần tử thiết kế | Module |
| --- | --- | --- |
| ReceiveGuestForm | `FloorPage` (React): sơ đồ bàn, hộp thoại đón khách | frontend |
| TransferForm | `TransferDialog` (React) | frontend |
| ReceiveGuestController, TransferController | `SessionController` (REST) | session |
| (logic use case) | `SessionService.open`, `transferTable` | session |
| Table | `TableRepository` (đã có `table.repository.ts`) | catalog |
| Reservation | `ReservationService.findHeldTables`, `markCheckedIn` | reservation |
| ServiceSession, SessionTable | `SessionRepository` | session |
| AuditLog | `AuditService.record(entry, tx)` | audit |
| StationScreen | `RealtimeGateway.notifyRole` | common |

### 3.2 Giao diện module

**API module `session` (phần TV2)** — mọi route cần đăng nhập và có `@Can(SessionLifecyclePolicy, …)`, đầu vào kiểm bằng Zod:

| Route | Use case | Quyền |
| --- | --- | --- |
| `GET /api/floor-plan` | UC-A04 bước 1–3: sơ đồ bàn (gợi ý bàn theo số khách: dự kiến) | phục vụ, thu ngân |
| `POST /api/sessions` | UC-A04 bước 4–8 (`reservationId` tùy chọn cho A1) | phục vụ, thu ngân |
| `GET /api/sessions/{id}/transfer-targets` *(dự kiến, chưa có code)* | UC-D01 bước 1–2 | phục vụ, thu ngân |
| `POST /api/sessions/{id}/transfer-table` | UC-D01 bước 3–7 (body: `fromTableId`, `toTableId`, `reason`) | phục vụ, thu ngân |
| `POST /api/sessions/{id}/close` | UC-F04 kết thúc phiên | quản ca, phục vụ, thu ngân |
| `POST /api/tables/{id}/cleaned` | UC-F05 dọn bàn xong | quản ca, phục vụ, thu ngân |
| `POST /api/sessions/{id}/tables` | UC-D02 ghép thêm bàn (Nên có, #36) | phục vụ, thu ngân |
| `POST /api/sessions/merge` | UC-D02 A1 gộp phiên, cần PIN quản ca (BR-D04) | phục vụ, thu ngân |

**API module `reservation` (Nên có, #33):**

| Route | Use case |
| --- | --- |
| `GET`, `POST /api/reservations` | UC-A01 |
| `PATCH /api/reservations/{id}`, `POST /api/reservations/{id}/cancel` | UC-A02 |
| `POST /api/reservations/{id}/no-show`, `POST /api/reservations/{id}/extend` | UC-A03 |

**Service gọi sang module khác** (truyền `tx`):

| Module | Phương thức | Mục đích | BR |
| --- | --- | --- | --- |
| catalog | `TableService.occupy(tableIds, tx)` | đổi bàn sang Đang dùng, trả mã bàn | BR-A10, BR-D09 |
| catalog | `TableService.release(tableIds, tx)`, `markCleaned(tableIds, tx)` | trả bàn về Cần dọn / Trống | BR-D01 |
| reservation | `findHeldTables(from, to)` *(dự kiến)* | các bàn bị giữ trong khoảng thời gian | BR-A04 |
| reservation | `markCheckedIn(reservationId, tx)` *(dự kiến)* | Đã nhận khách | BR-A09 |
| common | `CurrentShift.require(staffId, tx?)` | kiểm đang trong ca | BR-F01 |
| audit | `record(entry, tx)` | nhật ký mở phiên, chuyển bàn | BR-G05 |
| common | `RealtimeGateway.notifyRole`, `broadcast` | bếp/quầy, sơ đồ bàn | NFR01 |
| session (nội bộ) | `OrderLineService.listUnservedLines(sessionId, tx)` *(dự kiến)* | dòng cần báo vị trí mới | BR-D02 |

`ReservationModule` hiện còn rỗng trên `main` (`backend/src/reservation/reservation.module.ts`): UC-A01–A03 chưa có code; `session` chỉ gọi `ReservationService` qua service được export, không đọc bảng `reservation` trực tiếp (quy ước module).

### 3.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency, tính nguyên tử | một giao dịch ở ranh giới use case, truyền `tx` xuống repository và service khác | `prisma.$transaction(async (tx) => …)`; kiểu `DbTx` |
| Concurrency – hai nhân viên chọn cùng bàn (BR-D09) | khóa hàng bàn trước khi kiểm; ràng buộc CSDL làm chốt chặn cuối | `SELECT … FOR UPDATE` trên `dining_table`; chỉ mục duy nhất từng phần `session_table_open_table_key` (`UNIQUE(table_id) WHERE detached_at IS NULL`), bắt `P2002` → 409 `TABLE_TAKEN` |
| Bàn giữ cho lượt đặt (BR-A04) | tính theo giờ máy chủ | bàn bị giữ nếu có lượt `BOOKED` với `arrivalTime` ≤ now + P04 và now < `arrivalTime` + P02 + P03 (hoặc `extendedUntil`); P lấy từ `ParamService` |
| Chống đặt trùng khung giờ (BR-A03) | kiểm trong giao dịch sau khi khóa các bàn | hai lượt chồng nhau nếu `a.arrival < b.arrival + (P02+P03)` và `b.arrival < a.arrival + (P02+P03)` |
| Security (BR-G01, BR-F01) | policy theo vai trò ở backend | `@Can(SessionPolicy, 'open' \| 'transfer')`, `CurrentShift.require` |
| Thời gian (BR-G10) | giờ máy chủ được tiêm | `ClockService.now()` |
| Thời gian thực | đẩy thay đổi qua WebSocket | `RealtimeGateway` |
| Nhật ký (BR-G05) | ghi trong cùng giao dịch | `AuditService.record(entry, tx)` |

Mẫu thiết kế áp dụng: Façade (mỗi module chỉ lộ service export), Repository, tách Controller – Service theo MVC.

## 4. Thiết kế use case (việc 7)

### 4.1 UC-A04 luồng chính

Biểu đồ: [`uml/nhom-adf/seq_design_a04.puml`](../uml/nhom-adf/seq_design_a04.puml).

- Lỗi nghiệp vụ trả về: 409 `TABLE_NOT_AVAILABLE` (bàn không Trống, BR-A10), 409 `TABLE_HELD` (bàn giữ cho lượt đặt, BR-A04), 409 `TABLE_TAKEN` (người khác vừa mở, BR-D09, luồng A5), 400 (số khách < 1, BR-A10, luồng A6), 403 (chưa nhận ca, BR-F01).
- Luồng A1 (khách đã đặt): `POST /api/sessions` kèm `reservationId`; phiên nhận **đủ** các bàn giữ (BR-A09), `markCheckedIn` trong cùng giao dịch.
- Luồng A3 (đoàn đông): chọn nhiều bàn ngay trong `tableIds` (BR-A11, BR-D03).

### 4.2 UC-D01 luồng chính

Biểu đồ: [`uml/nhom-adf/seq_design_d01.puml`](../uml/nhom-adf/seq_design_d01.puml).

- Lỗi nghiệp vụ: 409 `TABLE_NOT_AVAILABLE` (bàn đích có khách, không gộp tự động, BR-D04, luồng A2), 409 `TABLE_HELD` (A3), 409 `TABLE_TAKEN` (A4), 409 `SESSION_CLOSED` (A6).
- Order không bị tạo lại; `qrToken` giữ nguyên (BR-D02, BR-B12). Bếp/quầy nhận sự kiện `session.moved` kèm danh sách dòng chưa phục vụ.
- Phiên ở trạng thái Đã thanh toán vẫn chuyển được khi khách chưa rời, phiên giữ nguyên trạng thái (BR-D01).

## 5. Thiết kế lớp, trạng thái và dữ liệu (việc 7)

### 5.1 Biểu đồ trạng thái

- Bàn: [`uml/nhom-adf/state_table.puml`](../uml/nhom-adf/state_table.puml)
- Đặt bàn: [`uml/nhom-adf/state_reservation.puml`](../uml/nhom-adf/state_reservation.puml)
- Phiên (phần mở, chuyển/ghép bàn, kết thúc): [`uml/nhom-adf/state_session.puml`](../uml/nhom-adf/state_session.puml)

### 5.2 Ánh xạ CSDL

| Lớp | Bảng | Ràng buộc liên quan |
| --- | --- | --- |
| Table | `dining_table` | `code` duy nhất, `capacity > 0` |
| Reservation | `reservation` | `phone` mã hóa (BR-G06), xóa sau P12 (BR-G07), `extended_until` |
| (liên kết giữ bàn) | `reservation_table` | khóa chính (`reservation_id`, `table_id`) |
| ServiceSession | `service_session` | `reservation_id` duy nhất, `qr_token` duy nhất |
| SessionTable | `session_table` | `UNIQUE(table_id) WHERE detached_at IS NULL` (BR-D09) |

BR-A03 (không giữ trùng khung giờ) **không** có ràng buộc CSDL tương đương vì khung giờ tính từ tham số P02, P03: kiểm ở tầng ứng dụng trong giao dịch có khóa hàng bàn (mục 3.3).

## 6. Điểm cần chốt (thiết kế)

1. **Đối chiếu với PR #76–#81:** đã đối chiếu route, tên phương thức, policy mục 3–4 với code trên `main`; chỉ còn phần đặt bàn, ghép bàn là dự kiến.
2. **Bàn Chờ dọn có mở phiên được không?** BR-A10 chỉ cho mở phiên trên bàn Trống, nên khách vãng lai phải chờ dọn xong; xác nhận với nhóm, không đổi tự ý.
3. **Gộp phiên cần PIN quản ca hay chỉ xác nhận hai nhóm?** BR-D04 nói "xác nhận của nhân viên và đại diện hai nhóm", không nhắc PIN; chốt trước khi cài #36.
4. **Gia hạn giữ bàn:** lưu `extendedUntil` (đã có trong `schema.prisma`); chỉ một lần (BR-A07).
5. **Khung giờ giữ bàn:** dùng chung công thức [giờ đến, giờ đến + P02 + P03) ở cả UC-A01, UC-A02 và `findHeldTables` để hai chỗ không lệch.

## 7. Kiểm thử nhóm A+D (việc 13, #37)

Môi trường: `main` mới nhất sau khi các PR đã merge, `docker compose up -d --build`, CSDL vừa seed. Tài khoản: `phucvu01`, `thungan01`, `quanca01`, mật khẩu `Bia@2026`; nhận ca trước khi thao tác (BR-F01). Mở mỗi vai ở một cửa sổ ẩn danh riêng.

Điền kết quả vào bảng mục 3 của `docs/06-kiem-thu.md` (cột Ngày, Commit, Kết quả, Ghi chú).

| # | Kịch bản | Các bước | Kết quả mong đợi | BR | Tầng |
| --- | --- | --- | --- | --- | --- |
| 1 | Khách đến trực tiếp khi còn bàn | `phucvu01` nhận ca → Đón khách → nhập 4 khách → chọn một bàn Trống → xác nhận | Phiên Đang phục vụ, số khách 4, người phụ trách là `phucvu01`, bàn sang Có khách, sơ đồ ở cửa sổ khác tự cập nhật. Thử số khách 0 → báo lỗi | BR-A04, BR-A10 | Bắt buộc |
| 2 | Khách đến khi hết bàn | Để mọi bàn phù hợp ở Có khách (hoặc đang giữ) → Đón khách | Không bàn nào chọn được, báo khách chờ hoặc từ chối, không có phiên mới. Gọi trực tiếp API với bàn có khách → 409 | BR-A04, BR-A11, BR-D09 | Bắt buộc |
| 3 | Đoàn 30 người đặt nhiều bàn | Đặt bàn 30 khách, chọn nhiều bàn (tổng sức chứa ≥ 30); đặt lượt thứ hai trùng bàn và khung giờ; khi đoàn đến, đón khách chọn lượt đặt | Lượt thứ hai bị từ chối (hoặc đề xuất bàn/giờ khác); phiên nhận đủ bàn giữ, lượt đặt sang Đã nhận khách | BR-A01–A03, BR-A09 | Nên có (cần #33) |
| 4 | Đặt bàn đến muộn hoặc không đến | Đặt bàn giờ đã qua + P01; mở danh sách đặt | Hệ thống báo; Gia hạn một lần được, lần hai chỉ còn Không đến; Không đến → bàn xếp được cho khách vãng lai | BR-A07 | Nên có (cần #33) |
| 5 | Khách thay đổi số người | (a) sửa lượt đặt tăng số khách vượt sức chứa; (b) khách đến đông hơn bàn đã giữ; (c) phiên đang ngồi, ghép thêm bàn Trống | (a) bị từ chối, đề xuất bàn/giờ khác; (b), (c) thêm bàn Trống vào phiên, mọi bàn Có khách, dùng chung order và hóa đơn | BR-A05, BR-A11, BR-D03 | Nên có (cần #33, #36) |
| 14 | Chuyển bàn khi món đang chế biến | Mở phiên, gọi 2 món gửi bếp, một món đang làm → Chuyển bàn tới bàn Trống; thử chuyển tới bàn có khách, bàn đang giữ | Chuyển được tới bàn Trống: order giữ nguyên, bếp/quầy thấy bàn mới, bàn cũ Chờ dọn, nhật ký có bản ghi. Hai trường hợp kia bị từ chối | BR-D01, BR-D02 | Bắt buộc |
| 15 | Ghép nhiều bàn cho một đoàn | Phiên đang mở → Ghép bàn, chọn 2 bàn Trống; thử bàn đang có khách; mở hai cửa sổ cùng ghép một bàn | Bàn Trống thêm vào phiên, mọi bàn Có khách; bàn có khách bị từ chối; chỉ một cửa sổ thành công | BR-D03, BR-D09 | Nên có (cần #36) |
| 16 | Hai nhóm đang ăn muốn gộp | Hai phiên đang phục vụ, có order → Gộp phiên; lặp lại khi một phiên có hóa đơn đang thanh toán dở | Gộp thành công khi hai nhóm xác nhận: order và khoản đã trả sang phiên còn lại, phiên bị gộp đóng "đã gộp". Hóa đơn dở → từ chối | BR-D04–D06 | Nên có (cần #36) |
| 17 | Một nhóm tách thành hai nhóm | Chỉ đối chiếu `nhom-adf.md` mục UC-D03 và BR-D07, BR-D08 | Ghi `Chỉ đặc tả` | BR-D07, BR-D08 | Mở rộng |

Kịch bản 23 (đóng phiên thất thu) do TV4 chạy, TV2 hỗ trợ phần đóng phiên (UC-F04).
Kịch bản nào thuộc tầng Nên có mà code chưa merge thì ghi `Chưa làm`, không ghi `Đạt`.
