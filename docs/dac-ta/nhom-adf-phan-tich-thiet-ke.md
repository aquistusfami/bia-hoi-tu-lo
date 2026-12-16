# Phân tích và thiết kế nhóm A+D – UC-A04 Đón khách, mở phiên, UC-D01 Chuyển bàn

Người phụ trách: TV2 · Việc 6 (issue #11 – Phân tích) và Việc 7 (issue #18 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm A, D, F) nằm tại [`nhom-adf.md`](nhom-adf.md). Hai use case chính ★ của nhóm A+D là UC-A04 và UC-D01 nên được phân tích. Tài liệu gồm: phân tích UC-A04 (mục 2.1–2.4), phân tích UC-D01 (mục 2.5), thiết kế (mục 3–5, issue #18), phạm vi tích hợp (mục 6) và kịch bản kiểm thử nhóm A+D (mục 7).

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-adf/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #11) | Hoạt động UC-A04 có làn bơi | [`act_a04.puml`](../uml/nhom-adf/act_a04.puml) |
| Phân tích (issue #11) | Tuần tự mức phân tích UC-A04, luồng chính | [`seq_analysis_a04.puml`](../uml/nhom-adf/seq_analysis_a04.puml) |
| Phân tích (issue #11) | Biểu đồ lớp tham gia (VOPC) UC-A04 | [`vopc_a04.puml`](../uml/nhom-adf/vopc_a04.puml) |
| Phân tích (issue #11) | Tuần tự mức phân tích UC-D01, luồng chính | [`seq_analysis_d01.puml`](../uml/nhom-adf/seq_analysis_d01.puml) |
| Phân tích (issue #11) | Biểu đồ lớp tham gia (VOPC) UC-D01 | [`vopc_d01.puml`](../uml/nhom-adf/vopc_d01.puml) |
| Thiết kế (issue #18) | Tuần tự thiết kế UC-A04, luồng chính | [`seq_design_a04.puml`](../uml/nhom-adf/seq_design_a04.puml) |
| Thiết kế (issue #18) | Tuần tự thiết kế UC-D01, luồng chính | [`seq_design_d01.puml`](../uml/nhom-adf/seq_design_d01.puml) |
| Thiết kế (issue #18) | Biểu đồ lớp thiết kế (session, catalog) | [`class_design_session.puml`](../uml/nhom-adf/class_design_session.puml) |
| Thiết kế (issue #18) | Trạng thái Bàn | [`state_table.puml`](../uml/nhom-adf/state_table.puml) |
| Thiết kế (issue #18) | Trạng thái Phiên phục vụ | [`state_session.puml`](../uml/nhom-adf/state_session.puml) |
| Thiết kế (issue #18) | Trạng thái Đặt bàn (#139) | [`state_reservation.puml`](../uml/nhom-adf/state_reservation.puml) |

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

#### 2.5.1 Tìm lớp phân tích (BCE)

| Stereotype | Lớp phân tích | Lý do và phạm vi dữ liệu | Quy tắc liên quan |
| --- | --- | --- | --- |
| `«boundary»` | `TransferTableForm` | Màn hình chuyển bàn của phục vụ, thu ngân: hiện bàn đích hợp lệ, nhận bàn đích và lý do, xác nhận | BR-D01, BR-G05 |
| `«boundary»` | `RealtimeGateway` | Báo vị trí mới của phiên cho bếp/quầy | BR-D02 |
| `«control»` | `TransferTableController` | Điều phối chuyển bàn: kiểm tra phiên và bàn, đổi liên kết, đổi trạng thái bàn, ghi nhật ký, báo bếp/quầy | BR-D01, BR-D02, BR-D09, BR-G01 |
| `«entity»` | `ServiceSession` | Phiên được chuyển; không đóng; không tạo lại order | BR-D02 |
| `«entity»` | `SessionTable` | Tháo bàn nguồn (`detachedAt`), gắn bàn đích (`attachedAt`) | BR-D01, BR-D09 |
| `«entity»` | `Table` | Bàn đích sang Có khách, bàn nguồn sang Chờ dọn | BR-D01 |
| `«entity»` | `Reservation` | Loại bàn đích đang giữ cho lượt đặt sắp tới | BR-A04, BR-D01 |
| `«entity»` | `AuditLog` | Ghi người chuyển, giờ, thiết bị, bàn cũ và mới, lý do | BR-G05 |

#### 2.5.2 Biểu đồ tuần tự mức phân tích

UC-D01 luồng chính: [`seq_analysis_d01.puml`](../uml/nhom-adf/seq_analysis_d01.puml). Các nhánh thay thế (bám [`nhom-adf.md`](nhom-adf.md) mục 5), số bước theo `seq_analysis_d01`:

- **A1 – Không có bàn đích phù hợp** (bước 4): danh sách bàn đích rỗng, `TransferTableController` báo hết bàn, phiên ở lại bàn cũ.
- **A2 – Chọn bàn đang có khách** (bước 12): `Table` báo không Trống, từ chối, không gộp tự động (BR-D04).
- **A3 – Bàn đích đang giữ trả 409 và giao dịch hoàn tác (BR-A04).
- **A4 – Bàn đích vừa bị người khác dùng** (bước 12–13): `Table` hoặc `SessionTable` từ chối (BR-D09), quay lại bước 4.
- **A5 – Phiên nhiều bàn** (bước 11): chỉ tháo bàn nguồn đã chọn, các bàn khác của phiên giữ nguyên.
- **A6 – Phiên đã đóng hoặc bàn không thuộc phiên** (bước 10–11): từ chối, không đổi gì.
- **A7 – Hủy**: đóng form trước bước 9, không ghi dữ liệu.

#### 2.5.3 Trách nhiệm của lớp

| Lớp phân tích | Thông điệp | Trách nhiệm | Quy tắc BR |
| --- | --- | --- | --- |
| `«boundary» TransferTableForm` | 1, 7, 8, 19 | Hiện bàn đích hợp lệ; nhận bàn đích và lý do; cập nhật sơ đồ bàn | BR-D01, BR-G05 |
| `«control» TransferTableController` | 2, 6, 9, 18 | Điều phối trong một giao dịch; trả kết quả | BR-D01, BR-D02, BR-D09 |
| `«entity» ServiceSession` | 3, 10 | Cho biết phiên có đóng chưa | BR-D01 |
| `«entity» SessionTable` | 11, 13 | Cho biết bàn nguồn thuộc phiên; tháo và gắn bàn; chặn bàn thuộc hai phiên | BR-D09 |
| `«entity» Table` | 4, 12, 14 | Cho biết Trống hay không; đổi sang Có khách, Chờ dọn | BR-D01 |
| `«entity» Reservation` | 5 | Cho biết bàn đang giữ cho lượt đặt sắp tới | BR-A04 |
| `«entity» AuditLog` | 15 | Ghi nhật ký chỉ-ghi-thêm | BR-G05 |
| `«boundary» RealtimeGateway` | 16–17 | Đưa vị trí mới tới bếp/quầy | BR-D02 |

#### 2.5.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ: [`vopc_d01.puml`](../uml/nhom-adf/vopc_d01.puml). Cơ chế phân tích: **tính nguyên tử** (đổi liên kết bàn, trạng thái hai bàn và nhật ký cùng thành công hoặc cùng hủy), **đồng thời** (hai nhân viên cùng chuyển vào một bàn, BR-D09), **nhật ký** (BR-G05), **thời gian thực** (báo bếp/quầy, NFR01), **bảo mật** (BR-G01, BR-F01).

---

## 3. Nhận diện phần tử thiết kế (Issue #18)

Code lấy theo nhánh `main`; mọi tên lớp, route, thông điệp ở mục 3–5 đã đối chiếu với code.

### 3.1 Chỉ định phần tử thiết kế

| Phần tử phân tích | Phần tử thiết kế | Module | File |
| --- | --- | --- | --- |
| `ReceiveGuestForm` | trang sơ đồ bàn, hộp thoại đón khách (React) | frontend | PR #96, #97 |
| `ReceiveGuestController` | `SessionLifecycleController`, `TableController` | session, catalog | `session-lifecycle.controller.ts`, `table.controller.ts` |
| (logic UC-A04) | `SessionLifecycleService.open` | session | `session-lifecycle.service.ts` |
| `TransferTableForm` | hộp thoại chuyển bàn (React) | frontend | PR #96 |
| `TransferTableController` | `SessionTransferController` | session | `session-transfer.controller.ts` |
| (logic UC-D01) | `SessionTransferService.transfer` | session | `session-transfer.service.ts` |
| `Table` | `TableService`, `TableRepository` | catalog | `table.service.ts`, `table.repository.ts` |
| `ServiceSession`, `SessionTable` | `SessionLifecycleRepository`, `SessionTransferRepository`, `SessionClosingRepository` | session | `*.repository.ts` |
| `AuditLog` | `AuditService.record(entry, tx)` | audit | `audit.service.ts` |
| `RealtimeGateway` | `DomainEventBus` → `DispatchService.onTableChanged` → `RealtimeGateway.notifyStation` | common, dispatch | `domain-event.bus.ts`, `dispatch.service.ts` |
| `Reservation` | `ReservationModule` (UC-A01–A03, #139) | reservation | `reservation.module.ts` |

### 3.2 Giao diện module

**API nhóm A+D** (mọi route cần đăng nhập, có `@Can(...)`, đầu vào kiểm bằng Zod):

| Route | Use case | Quyền | Code |
| --- | --- | --- | --- |
| `GET /api/floor-plan` | UC-A04 bước 1–6: sơ đồ bàn | `TablePolicy.view` | `TableController.floorPlan` |
| `POST /api/sessions` | UC-A04 bước 7–16: mở phiên | `SessionLifecyclePolicy.open`: phục vụ, thu ngân | `SessionLifecycleController.open` |
| `POST /api/sessions/{sessionId}/transfer-table` | UC-D01 | `SessionLifecyclePolicy.transfer`: phục vụ, thu ngân | `SessionTransferController.transfer` |
| `POST /api/sessions/{sessionId}/close` | UC-F04 | `SessionLifecyclePolicy.close` | `SessionClosingController.close` |
| `POST /api/tables/{tableId}/cleaned` | UC-F05 | `SessionLifecyclePolicy.clean` | `SessionClosingController` |

Quản ca qua mọi quyền bằng `before()`. Đóng phiên thất thu (UC-F04 A3) do module thanh toán gọi `closeWrittenOff` trong cùng giao dịch (#106, #110).

**Các API bổ sung trên #139 và #140**. Phục vụ, thu ngân và quản ca có quyền thao tác.

| Route dưới /api | Use case | Module |
| --- | --- | --- |
| GET, POST /reservations · GET /reservations/available · GET /reservations/held-tables | UC-A01, A04 | reservation |
| PATCH /reservations/:id · POST /reservations/:id/cancel | UC-A02 | reservation |
| POST /reservations/:id/extend · POST /reservations/:id/no-show | UC-A03 | reservation |
| POST /sessions/from-reservation | UC-A04 | session |
| POST /sessions/:sessionId/attach-tables | UC-D02 | session-merge |
| GET /sessions/:sessionId/merge-preview · POST /sessions/:sessionId/merge | UC-D02 A1 | session-merge |

**Service gọi sang module khác** (truyền `tx` để chung giao dịch):

| Module | Phương thức | Mục đích | BR |
| --- | --- | --- | --- |
| reservation | `ReservationService.assertNotHeld(tableIds, tx)` | Chặn bàn giữ sau khi khóa bàn | BR-A04 |
| catalog | `TableService.occupy(tableIds, tx)` | Khóa hàng, mọi bàn phải Trống, sang Có khách | BR-A10, BR-D01 |
| catalog | `TableService.release(tableIds, tx)` | Có khách sang Chờ dọn | BR-D01, BR-E14 |
| catalog | `TableService.markCleaned(tableIds, tx)` | Chờ dọn về Trống | BR-F10 |
| common | `CurrentShift.require(staffId, tx)` | Phải đang trong ca, không thì 403 | BR-F01 |
| audit | `AuditService.record(entry, tx)` | Nhật ký chuyển bàn, dọn bàn | BR-G05 |
| common | `DomainEventBus.publish('session.table_changed', …)` | Báo sau khi giao dịch commit | BR-D02 |
| common | `ClockService.now()` | Giờ máy chủ | BR-G10 |

### 3.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency, tính nguyên tử | Repository; một giao dịch ở ranh giới use case, truyền `tx` | `prisma.$transaction(async (tx) => …)` trong `open`, `transfer`, `close` |
| Concurrency – hai nhân viên cùng chọn một bàn (BR-D09) | Khóa hàng bàn khi đổi trạng thái; chỉ mục duy nhất là chốt chặn cuối | `TableService.transition` khóa hàng; `session_table_open_table_key` (`UNIQUE(table_id) WHERE detached_at IS NULL`); `isUniqueViolation` → 409 |
| Mã QR không đoán được (BR-B12) | Sinh trong service, không nhận từ client | `randomBytes(24).toString('base64url')` |
| Chuyển bàn giữ nguyên order (BR-D02) | Chỉ đổi liên kết bàn, không đụng `OrderLine` | `SessionTransferRepository.moveTable` |
| Báo bếp/quầy (BR-D02) | Sự kiện miền phát **sau khi commit**, module dispatch lắng nghe | `DomainEventBus` → `DispatchService.onTableChanged` → `notifyStation('KITCHEN' \| 'BAR', 'ticket.table_changed', …)` |
| Lý do chuyển bàn (BR-G05) | Chọn từ danh sách; chọn "khác" phải ghi chú | `TRANSFER_REASON_LABELS`, Zod enum |
| Security (BR-G01, BR-F01) | Policy theo vai trò ở backend, kiểm ca | `@Can(SessionLifecyclePolicy, …)`, `CurrentShift.require` |
| Thời gian (BR-G10) | Giờ máy chủ | `ClockService.now()` |

Mẫu thiết kế: Façade (module chỉ lộ service export), Repository, tách Controller – Service, Observer nhẹ qua `DomainEventBus`.

---

## 4. Thiết kế use case (Issue #18)

### 4.1 UC-A04 luồng chính

Biểu đồ: [`seq_design_a04.puml`](../uml/nhom-adf/seq_design_a04.puml). Backend **không trả mã lỗi riêng**: mọi lỗi nghiệp vụ là ngoại lệ HTTP của NestJS kèm câu thông báo tiếng Việt.

| Tình huống | HTTP | Thông báo / nơi phát hiện | Luồng |
| --- | --- | --- | --- |
| Chưa nhận ca | 403 | `CurrentShift.require` (BR-F01) | – |
| Số khách không phải số nguyên ≥ 1 | 400 | Zod trong controller (BR-A10) | A6 |
| Không chọn bàn, hoặc quá 20 bàn | 400 | Zod trong controller | – |
| Có bàn không tồn tại | 404 | `TableService.transition` | – |
| Có bàn không Trống | 409 | `TableService.transition`, không bàn nào bị đổi (BR-A10) | A4 |
| Bàn vừa được người khác mở | 409 | "Bàn vừa được mở phiên bởi người khác, vui lòng chọn lại (BR-D09)" | A5 |

#139 kiểm tra bàn giữ trong giao dịch mở phiên. Khi nhận khách đặt, hệ thống khóa lượt BOOKED, chiếm đủ các bàn giữ, tạo phiên gắn reservationId và chuyển lượt sang CHECKED_IN (BR-A09).

### 4.2 UC-D01 luồng chính

Biểu đồ: [`seq_design_d01.puml`](../uml/nhom-adf/seq_design_d01.puml).

| Tình huống | HTTP | Thông báo / nơi phát hiện | Luồng |
| --- | --- | --- | --- |
| Chưa nhận ca | 403 | `CurrentShift.require` (BR-F01) | – |
| Bàn đích trùng bàn nguồn | 400 | "Bàn đích phải khác bàn nguồn" | – |
| Lý do "khác" không có ghi chú | 400 | "Chọn "khác" thì phải nhập ghi chú (BR-G05)" | – |
| Phiên không tồn tại | 404 | "Phiên phục vụ không tồn tại" | – |
| Phiên đã đóng | 409 | "Phiên đã đóng, không chuyển bàn được" | A6 |
| Bàn nguồn không thuộc phiên | 409 | "Bàn nguồn không thuộc phiên này" | A6 |
| Bàn đích không Trống | 409 | `TableService.transition` (BR-D01, không gộp tự động, BR-D04) | A2 |
| Bàn đích vừa bị người khác dùng | 409 | "Bàn đích vừa được người khác dùng, vui lòng chọn lại (BR-D09)" | A4 |

Order và `qrToken` giữ nguyên (BR-D02, BR-B12). Phiên Đã thanh toán vẫn chuyển được khi khách chưa rời (BR-D01). Sự kiện nội bộ là `session.table_changed`; `DispatchService` chuyển thành `ticket.table_changed` gửi tới bếp và quầy. Bàn đích đang giữ cho lượt đặt (A3) **chưa chặn được** vì chưa có `Reservation`.

---

## 5. Thiết kế lớp, trạng thái và dữ liệu (Issue #18)

### 5.1 Biểu đồ lớp thiết kế

[`class_design_session.puml`](../uml/nhom-adf/class_design_session.puml): các controller, service, repository của UC-A04, UC-D01, UC-F04, UC-F05 và các lớp dùng chung (`AuditService`, `DomainEventBus`, `DispatchService`).

### 5.2 Biểu đồ trạng thái

- Bàn: [`state_table.puml`](../uml/nhom-adf/state_table.puml). Tên trạng thái theo giao diện: Trống, Có khách, Chờ dọn, Ngừng sử dụng.
- Phiên phục vụ: [`state_session.puml`](../uml/nhom-adf/state_session.puml). Có chuyển `Đã thanh toán → Đang phục vụ` khi khách gọi thêm (BR-B01, BR-E14; `order.service.ts`, biến `returnToServing`).
- Đặt bàn: [`state_reservation.puml`](../uml/nhom-adf/state_reservation.puml), theo ReservationService (#139).

### 5.3 Ánh xạ CSDL

| Lớp | Bảng | Ràng buộc liên quan |
| --- | --- | --- |
| `Table` | `dining_table` | `code` duy nhất, `capacity` > 0, `status` |
| `ServiceSession` | `service_session` | `qr_token` duy nhất, `reservation_id` duy nhất, `guest_count` ≥ 1 |
| `SessionTable` | `session_table` | `UNIQUE(table_id) WHERE detached_at IS NULL` (BR-D09) |
| `Reservation` | `reservation` | `phone` mã hóa (BR-G06), `extended_until` |
| (giữ bàn) | `reservation_table` | khóa chính (`reservation_id`, `table_id`) |
| `AuditLog` | bảng nhật ký | chỉ ghi thêm (BR-G05) |

---

## 6. Phạm vi tích hợp ngày 16/12/2026

- Sơ đồ bàn và danh sách đặt bàn tải lại mỗi 15 giây. Sơ đồ loại bàn giữ khỏi danh sách mở, chuyển và ghép. Backend kiểm tra lại trong giao dịch.
- #139 xử lý đặt, sửa, hủy và nhận khách. Sau P01, nhân viên có thể gia hạn một lần hoặc xác nhận không đến. Số điện thoại được mã hóa khi lưu. Cần cấu hình PHONE_KEY cố định khi triển khai.
- #140 phân biệt thêm bàn trống với gộp phiên. SessionMergeService khóa hai phiên, kiểm tra xác nhận và hóa đơn, chuyển order, bàn và hóa đơn trong cùng giao dịch. Ngoài thanh toán dở, phiên có hóa đơn OPEN hoặc chuyển khoản chờ xác nhận cũng bị chặn. Phiên nguồn đóng với lý do MERGED.
- UC-D03 chỉ đặc tả. Kết quả trên main và bản tích hợp được ghi riêng trong [bảng kiểm thử](../06-kiem-thu.md).

## 7. Kiểm thử nhóm A+D (Issue #37)

Môi trường: `main` mới nhất, `docker compose up -d --build`, CSDL vừa seed. Tài khoản: `phucvu01`, `thungan01`, `quanca01`, mật khẩu `Bia@2026`; nhận ca trước khi thao tác (BR-F01). Mở mỗi vai ở một cửa sổ ẩn danh riêng. Điền kết quả vào bảng mục 3 của [`06-kiem-thu.md`](../06-kiem-thu.md): ngày chạy, mã commit của `main`, kết quả.

Gọi API: đăng nhập `POST /api/auth/login`, nhận ca `POST /api/shifts`, rồi các route ở mục 3.2.

| # | Kịch bản | Các bước | Kết quả mong đợi | BR | Tầng | Unit test đã có |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Khách đến trực tiếp khi còn bàn | `phucvu01` nhận ca → Đón khách → 4 khách → chọn một bàn Trống → xác nhận; thử số khách 0 | Phiên Đang phục vụ, 4 khách, người phụ trách là `phucvu01`, bàn sang Có khách; số khách 0 → 400 | BR-A10 | Bắt buộc | `session-lifecycle.service.spec.ts` |
| 2 | Khách đến khi hết bàn | Để mọi bàn phù hợp ở Có khách → Đón khách; gọi API với bàn có khách | Không chọn được bàn nào; API trả 409, không có phiên mới, trạng thái bàn không đổi | BR-A10, BR-D09 | Bắt buộc | `session-lifecycle.service.spec.ts`, `table.service.spec.ts` |
| 3 | Đoàn 30 người đặt nhiều bàn | Đặt bàn 30 khách, giữ nhiều bàn; đặt lượt trùng khung giờ; đoàn đến | Lượt trùng bị từ chối; phiên nhận đủ bàn giữ | BR-A01–A03, BR-A09 | Nên có | `reservation.service.spec.ts` |
| 4 | Đặt bàn đến muộn hoặc không đến | Tạo lượt tương lai rồi mô phỏng thời điểm quá P01 | Hệ thống báo; gia hạn một lần; Không đến thì bàn hết giữ | BR-A07 | Nên có | `reservation.service.spec.ts` |
| 5 | Khách thay đổi số người | (a) sửa lượt đặt vượt sức chứa; (b) khách đến đông hơn; (c) đang ngồi, thêm bàn | Từ chối nếu thiếu chỗ hoặc trùng lịch. Có thể ghép thêm bàn trống vào phiên | BR-A05, BR-A11, BR-D03 | Nên có | `reservation.service.spec.ts`, `session-group.service.spec.ts` |
| 14 | Chuyển bàn khi món đang chế biến | Mở phiên, gọi món gửi bếp, một món đang làm → Chuyển bàn tới bàn Trống; thử bàn có khách | Order giữ nguyên; bếp/quầy nhận `ticket.table_changed` với bàn mới; bàn cũ Chờ dọn; nhật ký có `SESSION_TABLE_TRANSFERRED`; bàn có khách → 409 | BR-D01, BR-D02 | Bắt buộc | `session-transfer.service.spec.ts` |
| 15 | Ghép nhiều bàn cho một đoàn | Phiên đang mở → thêm bàn Trống | Bàn thêm thuộc cùng phiên, không mở trùng | BR-D03, BR-D09 | Nên có | `session-group.service.spec.ts` |
| 16 | Hai nhóm đang ăn muốn gộp | Gộp hai phiên | Cần xác nhận, chặn thanh toán dở, giữ order và khoản thu | BR-D04–D06 | Nên có | `session-merge.service.spec.ts` |
| 17 | Một nhóm tách thành hai nhóm | Đối chiếu `nhom-adf.md` UC-D03, BR-D07, BR-D08 | Ghi `Chỉ đặc tả` | BR-D07, BR-D08 | Mở rộng | – |

Kịch bản 23 (đóng phiên thất thu) do TV4 chạy, TV2 hỗ trợ phần `closeWrittenOff` (PR #106). Kịch bản tầng Nên có mà code chưa vào `main` thì ghi `Chưa làm`, không ghi `Đạt`.

### 7.1 Kết quả nhóm A+D ngày 16/12/2026

Trên `main` tại `edf0320`, TV2 kiểm tra qua HTTP với PostgreSQL 17 và dữ liệu mẫu. Mở phiên 4 khách thành công, 0 khách trả 400. Khi hết bàn, mở trùng bàn có khách trả 409. Chuyển bàn A01 giữ nguyên order và dòng món đang chế biến, bàn cũ sang Chờ dọn. Các bước này chưa kiểm tra bàn giữ. Giữ kết luận KB1 **Không đạt** của TV5 tại #134 vì main thiếu BR-A04. KB17 chỉ đối chiếu UC-D03, BR-D07–08.

**Bản tích hợp** gồm #139 (`d2af6db`), #140 (`f3332ff`) và bản sửa TV2 trong nhánh này. Một bài E2E chạy liên tiếp cả tám kịch bản trên CSDL mới. Ngoài các bước đã kiểm tra trên main, mở phiên, chuyển và ghép vào bàn giữ đều trả 409. Kiểm thử React xác nhận khi bàn trống cuối cùng đang giữ, giao diện báo hết bàn phù hợp và khóa thao tác chọn bàn đó.

| Kịch bản | Kết quả trên bản tích hợp |
| --- | --- |
| 3 | Đặt 30 khách trên 8 bàn, trùng lịch trả 409. Nhận đủ bàn, trạng thái CHECKED_IN, không nhận lại. |
| 4 | Quá P01 có cảnh báo, chỉ gia hạn một lần. Hết hạn mới xác nhận NO_SHOW và mở lại bàn được. |
| 5 | PATCH từ chối vượt sức chứa (400) và trùng bàn (409), đổi 2 thành 3 khách thành công. Kiểm tra thêm bàn ở KB15. |
| 15 | Ghép 2 bàn cùng phiên, giữ order. Nếu một bàn đang giữ thì cả thao tác bị hủy. Không mở trùng bàn đã ghép. |
| 16 | Thiếu xác nhận trả 400, thanh toán dở trả 409. Khi gộp, chuyển bàn, order và hóa đơn, giữ giao dịch 50.000 đồng, đóng phiên nguồn với lý do MERGED. |

Chạy lại từ `backend` sau khi cài phụ thuộc và tạo Prisma Client. Dùng PostgreSQL 17 **riêng, trống** vì bài kiểm thử lấp đầy các bàn còn lại. Đặt `DATABASE_URL` trỏ tới CSDL tạm, đặt `SEED_PASSWORD` và `SEED_PIN`, chạy `npx prisma migrate deploy`, `npx prisma db seed`, rồi bật `TV2_ISOLATED=1` cho `npm run test:e2e -- tv2`. Mã nguồn ở [tv2.e2e-spec.ts](../../backend/test/tv2.e2e-spec.ts).

**Giới hạn kiểm thử**

KB14 kiểm tra lệnh gửi qua RealtimeGateway, chưa quan sát hai thiết bị thật. KB5 chưa xác nhận gợi ý bàn liền kề trên giao diện. KB16 dùng hóa đơn và khoản thu dựng sẵn để kiểm tra chuyển dữ liệu. Sau khi nhóm gộp PR, chạy lại trên main để cập nhật mục 3.
