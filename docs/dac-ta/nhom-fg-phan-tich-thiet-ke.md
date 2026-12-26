# Phân tích và thiết kế nhóm F+G – UC-F02 Bàn giao, kết thúc ca

Người phụ trách: TV1 · Việc 6 (issue #10 – Phân tích) và Việc 7 (issue #17 – Thiết kế) · Theo mục 2–5 của [`04-mau-use-case-dang-nhap.md`](../04-mau-use-case-dang-nhap.md).

Mục 1 (đặc tả use case nhóm F+G) nằm tại [`nhom-fg.md`](nhom-fg.md). Tài liệu này thực hiện đầy đủ **Phân tích** rồi **Thiết kế** cho use case chính **UC-F02 ★ Bàn giao, kết thúc ca (NV17)**; **UC-F01 (Nhận ca, nhận khu vực)** chỉ được bổ sung tại điểm nối nhận bàn giao (bước 8 UC-F01 và luồng A8 UC-F02). Các phương án dự kiến ở dưới ghi lại giai đoạn thiết kế. Phần đối chiếu sau đây mô tả bản cài đặt ngày 13/12/2026.

### Đối chiếu với mã nguồn và kiểm thử ngày 13/12

| Nghiệp vụ | Cách thực hiện trong mã nguồn |
| --- | --- |
| Nhận ca | `ShiftService.receive` khóa khu vực, xác nhận đủ các biên bản và chuyển người phụ trách phiên trong cùng giao dịch. |
| Gửi bàn giao | `HandoverService.preview` và `submit` dùng `SessionService.getOpenWorkForStaff` và `InvoiceService.getUnsettledForSessions`. Khi mã băm thay đổi, máy chủ trả 409 cùng bản xem trước mới. |
| Nhận và duyệt | `ShiftRepository` quản lý cả ca và biên bản. Người nhận có thể nhận khi mở ca hoặc qua `HandoverService.confirm`. Quản ca gọi `approve` hoặc `reject`. Duyệt tại chỗ dùng `CredentialsService.verifySupervisorPin(supervisorId, pin, action, device?)`. |
| Chốt ca thu ngân | `CashClosingService.preview` và `detail` kết hợp `PaymentService.getShiftLedger` theo mã ca và `AuditService.itemAdjustments` theo thời gian ca tại quán. Chỉ lấy các sự kiện CANCEL_CONFIRMED, CANCEL_APPROVED và ITEM_WAIVED. Người xem chỉ nhận thông tin phục vụ đối soát, lý do được che số điện thoại. |
| Phạm vi | Chưa triển khai thu hộ của phục vụ, đăng nhập nhanh bằng PIN hay tự khóa thiết bị. Đăng nhập dùng mật khẩu. PIN quản ca dùng để duyệt. |

Mô hình lưu trữ hiện hành nằm trong [schema Prisma](../../backend/prisma/schema.prisma). Xem [kết quả nghiệm thu](../06-kiem-thu.md) và [bài kiểm thử liên hoàn](../../backend/test/shift.e2e-spec.ts).

Danh mục biểu đồ PlantUML (tại `docs/uml/nhom-fg/`, dùng chung `!include ../mau-dang-nhap/style.iuml`):

| Giai đoạn | Biểu đồ | File |
| --- | --- | --- |
| Phân tích (issue #10) | Tuần tự mức phân tích UC-F02 | [`seq-analysis-ban-giao.puml`](../uml/nhom-fg/seq-analysis-ban-giao.puml) |
| Phân tích (issue #10) | Biểu đồ lớp tham gia (VOPC) UC-F02 | [`vopc-ban-giao.puml`](../uml/nhom-fg/vopc-ban-giao.puml) |
| Thiết kế (issue #17) | Tuần tự thiết kế UC-F02 (lập, gửi, nhận bàn giao) | [`seq-design-ban-giao-gui-nhan.puml`](../uml/nhom-fg/seq-design-ban-giao-gui-nhan.puml) |
| Thiết kế (issue #17) | Tuần tự thiết kế UC-F02 (duyệt, PIN, từ chối & bổ sung) | [`seq-design-ban-giao-duyet.puml`](../uml/nhom-fg/seq-design-ban-giao-duyet.puml) |
| Thiết kế (issue #17) | Biểu đồ lớp thiết kế module `shift` | [`class-design-shift.puml`](../uml/nhom-fg/class-design-shift.puml) |
| Thiết kế (issue #17) | Biểu đồ trạng thái Ca (`Shift`) | [`state-shift.puml`](../uml/nhom-fg/state-shift.puml) |

---

## 2. Phân tích use case UC-F02 (Issue #10)

### 2.1 Tìm lớp phân tích (BCE)

Áp dụng quy tắc phân tích biên / điều khiển / thực thể (BCE) từ đặc tả UC-F02 tại [`nhom-fg.md`](nhom-fg.md) và mô hình miền [`mo-hinh-mien.puml`](../uml/mo-hinh-mien.puml):

| Stereotype | Lớp phân tích | Lý do và phạm vi dữ liệu | Quy tắc liên quan |
| --- | --- | --- | --- |
| `«boundary»` | `ShiftHandoverForm` | Giao diện cho nhân viên lập/gửi biên bản bàn giao, nhập tiền thu hộ và ghi chú, đính kèm phần bổ sung (A5); đồng thời hiển thị biên bản để người nhận xác nhận (UC-F01 bước 8 hoặc A8) | BR-F04, BR-F05 |
| `«boundary»` | `SupervisorApprovalForm` | Giao diện cho quản ca xem biên bản chờ nhận/chờ duyệt, xác nhận nhận thay (A4), duyệt hoặc từ chối kết thúc ca (A5), hoặc nhập PIN trên thiết bị nhân viên (A6 / UC-G04) | BR-F04, BR-G04 |
| `«control»` | `ShiftHandoverController` | Điều phối toàn bộ luồng lập biên bản, gửi bàn giao, xác nhận nhận bàn giao, chuyển phụ trách phiên, duyệt/từ chối và đính kèm bổ sung | BR-F02–F05, BR-F09, BR-G01 |
| `«entity»` | `Shift` | Giữ trạng thái ca (`OPEN`, `HANDED_OVER`, `CLOSED`), mốc bắt đầu/kết thúc, nhân viên (`staff`), quản ca (`supervisor`) và danh sách khu vực (`Area`) | BR-F01, BR-F03, BR-F09, BR-G10 |
| `«entity»` | `Handover` | Giữ biên bản bàn giao bất biến sau khi xác nhận: thời điểm lập, dữ liệu tổng hợp việc dở, khoản thu hộ, chênh lệch tiền mặt, ghi chú, ca nhận (`toShift`), thời điểm xác nhận (`confirmedAt`), người duyệt (`approvedBy`) | BR-F04, BR-F05 |
| `«entity»` | `HandoverAddendum` | Giữ phần bổ sung đính kèm biên bản khi quản ca từ chối duyệt (A5), đảm bảo không sửa nội dung biên bản gốc đã xác nhận | UC-F02 A5 |
| `«entity»` | `ServiceSession` | Đại diện các phiên đang mở trong khu vực (cùng dữ liệu order, dòng món, hóa đơn chưa trả liên quan) để tổng hợp biên bản và chuyển người phụ trách (`assignedStaff`); tuyệt đối không đóng phiên hay sửa order/hóa đơn | BR-F02, BR-F03, BR-F05 |
| `«entity»` | `Account` | Giữ thông tin tài khoản nhân viên, người nhận và quản ca (`role`, `status`, `pinHash`) để kiểm tra hợp lệ và xác thực PIN quản ca | BR-G01–G04 |
| `«entity»` | `AuditLog` | Nhật ký chỉ ghi thêm lưu người thực hiện (`actor`), người duyệt (`approver`), thời điểm, giá trị trước/sau và lý do từ chối/duyệt | BR-G04, BR-G05, BR-G10 |

### 2.2 Phân phối hành vi – biểu đồ tuần tự mức phân tích

Ở mức phân tích, các thông điệp viết dạng mô tả hành vi (bắt đầu bằng `//`), chưa gắn kiểu dữ liệu hay giao thức mạng.

Biểu đồ: [`uml/nhom-fg/seq-analysis-ban-giao.puml`](../uml/nhom-fg/seq-analysis-ban-giao.puml)

Các nhánh thay thế ở mức phân tích (bám đúng [`nhom-fg.md`](nhom-fg.md)):

- **A1 – Không còn việc dở**: sau bước 5 dữ liệu tổng hợp trống và không có khoản thu hộ, `ShiftHandoverController` không bắt buộc chọn người nhận, chuyển `Shift` sang `HANDED_OVER` rồi chờ quản ca duyệt (bước 17).
- **A2 – Có thu hộ**: tại bước 7–9, nhân viên nhập tiền mặt thực có; `Handover` tính `cashDifference = actualCash - collectedOnBehalf` và lưu vào biên bản.
- **A3 – Thu ngân kết thúc ca**: tại bước 2, nếu UC-F03 (tầng Nên có) đã cài thì chuyển sang UC-F03; khi chưa cài, thu ngân đi tiếp luồng chính như nhân viên khác, không bị chặn.
- **A4 – Người nhận chưa xác nhận / quản ca nhận thay**: giữa bước 11 và 12, khu vực ở trạng thái "chờ bàn giao" và quản ca tạm chịu trách nhiệm các phiên mở; quản ca có thể gửi thông điệp xác nhận nhận thay qua `SupervisorApprovalForm`.
- **A5 – Quản ca từ chối duyệt**: tại bước 18, quản ca từ chối kèm lý do; `Shift` giữ nguyên `HANDED_OVER`, ghi `AuditLog`. Nhân viên tạo `HandoverAddendum` đính kèm biên bản gốc (không sửa `Handover` đã xác nhận) rồi quay lại bước 17.
- **A6 – Duyệt bằng PIN quản ca (UC-G04)**: tại bước 17–18, quản ca nhập PIN trên thiết bị nhân viên; `Account` kiểm tra vai trò `QUAN_CA`, trạng thái hoạt động và PIN băm; `AuditLog` ghi riêng `actor` và `approver` (BR-G04).
- **A7 – Hủy trước khi gửi**: nhân viên đóng `ShiftHandoverForm` trước bước 8; `Shift` giữ `OPEN`, không ghi dữ liệu.
- **A8 – Người nhận đang có ca mở**: tại bước 12–15, người nhận xác nhận ngay trong ca `OPEN` hiện tại; `Shift` của người nhận nhận thêm các khu vực bàn giao, `Handover` ghi `toShift` và `confirmedAt`, `ServiceSession` đổi `assignedStaff` (BR-F02).

### 2.3 Trách nhiệm của lớp và ánh xạ thông điệp

Áp dụng nguyên tắc "dữ liệu đi cùng chức năng": quy tắc chuyển trạng thái ca đặt ở `Shift`, tính chênh lệch thu hộ và trạng thái xác nhận đặt ở `Handover`, chuyển phụ trách phiên đặt ở `ServiceSession`.

| Lớp phân tích | Thông điệp trong biểu đồ tuần tự | Trách nhiệm | Quy tắc BR |
| --- | --- | --- | --- |
| `«boundary» ShiftHandoverForm` | 1, 6, 7, 11, 12, 16 | Hiển thị biên bản tổng hợp; nhận người nhận, tiền thu hộ, ghi chú và nội dung bổ sung (A5); hiển thị biên bản chờ nhận và kết quả xác nhận | BR-F04, BR-F05 |
| `«boundary» SupervisorApprovalForm` | 17, 22 | Hiển thị danh sách biên bản chờ nhận/chờ duyệt; tiếp nhận thao tác nhận thay (A4), duyệt, từ chối kèm lý do (A5), hoặc nhập PIN quản ca (A6) | BR-F04, BR-G04 |
| `«control» ShiftHandoverController` | 2, 8, 13, 18 | Kiểm tra tiền điều kiện ca Mở và nhánh A3; điều phối tổng hợp biên bản, gửi bàn giao, xác nhận nhận bàn giao (UC-F01/A8/A4), duyệt/từ chối và đính kèm bổ sung | BR-F02–F05, BR-F09, BR-G01 |
| `«entity» Shift` | 3, 10, 20 | Cung cấp thông tin ca Mở và khu vực; chuyển `OPEN → HANDED_OVER` (ghi giờ kết thúc), chuyển `HANDED_OVER → CLOSED`; gắn thêm khu vực cho ca nhận (A8) | BR-F01, BR-F03, BR-F09, BR-G10 |
| `«entity» Handover` | 9, 14, 19 | Lưu ảnh chụp việc dở, tính chênh lệch thu hộ (A2), ghi ca nhận và mốc `confirmedAt`, ghi `approvedBy`; giữ bất biến sau khi xác nhận | BR-F04, BR-F05 |
| `«entity» HandoverAddendum` | (luồng A5) | Lưu nội dung bổ sung đính kèm vào biên bản gốc cùng người viết và thời điểm | UC-F02 A5 |
| `«entity» ServiceSession` | 4, 15 | Tổng hợp bàn đang phục vụ, order chờ, món sẵn sàng, yêu cầu hủy, hóa đơn chưa trả; chuyển `assignedStaff` sang người nhận mà không đóng phiên hay đổi order/hóa đơn | BR-F02, BR-F03, BR-F05 |
| `«entity» Account` | (luồng A4, A6) | Kiểm tra tài khoản người nhận/quản ca đang `ACTIVE`, đúng vai trò `QUAN_CA` và xác thực PIN băm khi duyệt tại chỗ | BR-G01–G04 |
| `«entity» AuditLog` | 21 | Ghi nhận bất biến mọi sự kiện gửi bàn giao, xác nhận nhận, duyệt chốt ca, từ chối duyệt và bổ sung đính kèm với riêng `actor` và `approver` | BR-G04, BR-G05, BR-G10 |

### 2.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ: [`uml/nhom-fg/vopc-ban-giao.puml`](../uml/nhom-fg/vopc-ban-giao.puml)

Cơ chế phân tích áp dụng cho các lớp thực thể:

| Lớp thực thể | Persistency | Security & RBAC | Bất biến / Nhật ký | Thời gian & Đồng thời |
| --- | --- | --- | --- | --- |
| `Shift` | Có (PostgreSQL) | Kiểm quyền ở backend theo vai trò (BR-G01) | Ca `CLOSED` không sửa (BR-F09) | `startedAt`/`endedAt` theo giờ máy chủ (BR-G10); mỗi nhân viên tối đa 1 ca `OPEN` |
| `Handover` | Có (PostgreSQL) | Chỉ người giao, người nhận hoặc `QUAN_CA` xem/thao tác | Không sửa sau khi `confirmedAt` có giá trị; bổ sung qua `HandoverAddendum` | Giao dịch nguyên tử khi xác nhận và chuyển phụ trách phiên |
| `HandoverAddendum` | Có (PostgreSQL) | Người giao hoặc `QUAN_CA` đính kèm khi ca ở `HANDED_OVER` | Chỉ ghi thêm (append-only) | `createdAt` theo giờ máy chủ (BR-G10) |
| `ServiceSession` | Có (module `session`) | Gọi qua service của `session`, không chạm bảng trực tiếp | Không đóng phiên, không đổi order/hóa đơn (BR-F03) | Chỉ cập nhật `assignedStaff` (BR-F02) |
| `Account` | Có (module `auth`) | Không lộ `passwordHash`/`pinHash`; khóa tạm theo P11 (BR-G03) | Đăng nhập/PIN sai ghi nhật ký | Kiểm tra trạng thái `ACTIVE` mỗi thao tác |
| `AuditLog` | Có (module `audit`) | Chỉ `QUAN_CA` xem (UC-G05) | Chỉ ghi thêm, có trigger CSDL chặn UPDATE/DELETE (BR-G05) | `at` theo giờ máy chủ (BR-G10) |

---

## 3. Nhận diện phần tử thiết kế (Issue #17)

### 3.1 Chỉ định phần tử thiết kế

Chuyển đổi lớp phân tích BCE sang kiến trúc thực tế **React (Vite) + NestJS modular monolith + Prisma/PostgreSQL** theo [`docs/uml/kien-truc-goi.puml`](../uml/kien-truc-goi.puml) và mã nguồn sẵn có trong `backend/src/`:

| Lớp phân tích | Phần tử thiết kế | Module / Gói | Ghi chú |
| --- | --- | --- | --- |
| `ShiftHandoverForm` | `ShiftHandoverPage` | `ui` (React) | Màn hình lập/gửi biên bản, xác nhận bàn giao (UC-F01 / A8), nhập bổ sung A5 |
| `SupervisorApprovalForm` | `ShiftHandoverPage` (khối quản ca) + `PinApprovalModal` | `ui` (React) | Duyệt trực tiếp trên máy quản ca hoặc hộp PIN quản ca (UC-G04 / A6) |
| `ShiftHandoverController` | `ShiftController`, `ShiftPolicy`, `HandoverService`, `ShiftService` | `shift` (NestJS) | Tách HTTP + kiểm quyền (`ShiftController`, `ShiftPolicy`) khỏi nghiệp vụ (`HandoverService`); `ShiftService` xử lý phần UC-F01 và gọi một chiều sang `HandoverService` |
| `Shift`, `Handover`, `HandoverAddendum` | Thực thể `Shift`, `Handover`, `HandoverAddendum`, enum `ShiftStatus` + `ShiftRepository`, `HandoverRepository` | `shift` (NestJS) | Chỉ repository của module `shift` truy cập bảng của `shift` qua `PrismaService` |
| `ServiceSession` (tổng hợp & chuyển phụ trách) | `SessionService` (service export từ module `session`) | `session` | `shift` chỉ gọi service, không đọc/ghi trực tiếp bảng `service_session`, `order`, `order_line` |
| (hóa đơn chưa trả & thu hộ) | `PaymentService` (service export từ module `payment`) | `payment` | Đọc tổng hợp hóa đơn chưa trả và khoản đã thu hộ trong ca |
| (thông tin khu vực) | `CatalogService` (service export từ module `catalog`) | `catalog` | Đọc tên/danh sách khu vực bàn giao |
| `Account` (PIN quản ca) | `CredentialsService` (đã có tại `backend/src/auth/credentials.service.ts`) | `auth` | Mở rộng phương thức `verifySupervisorPin(...)` cho UC-G04 / A6; dùng `Role.QUAN_CA` sẵn có, không tạo role mới |
| `AuditLog` | `AuditService` (đã có tại `backend/src/audit/audit.service.ts`) | `audit` | Gọi `record(entry: AuditEntry)` sẵn có |
| (giờ máy chủ, tham số P) | `ClockService`, `ParamService` (đã có tại `backend/src/common/`) | `common` | Gọi `clock.now()` (BR-G10) và `params.get(code)` |

### 3.2 Giao diện module và hợp đồng gọi chéo

Đúng theo đồ thị phụ thuộc một chiều của [`kien-truc-goi.puml`](../uml/kien-truc-goi.puml): `shift ..> session`, `shift ..> payment`, `shift ..> catalog`, `shift ..> auth`, `shift ..> audit`, `shift ..> common`. Không tồn tại vòng phụ thuộc giữa các module và không tồn tại vòng phụ thuộc nội bộ trong `shift` (`ShiftController → ShiftService → HandoverService`, `HandoverService → ShiftRepository / HandoverRepository`).

**Cơ chế truyền ngữ cảnh giao dịch (`tx?: DbTx`, hợp đồng dự kiến cần phối hợp):** trong mã nền hiện tại, `PrismaService` và `AuditService` dùng kết nối mặc định, không tự tham gia vào giao dịch do module `shift` mở. Để bảo đảm tính nguyên tử xuyên repository và service liên module mà không tạo giao dịch lồng độc lập bên trong service được gọi, thiết kế đề xuất kiểu bí danh `DbTx = Prisma.TransactionClient` và tham số tùy chọn `tx?: DbTx` ở các phương thức tham gia giao dịch (mặc định dùng `this.prisma` nếu không truyền `tx`; khi có `tx` thì thực thi trực tiếp trên `tx`, tuyệt đối không mở `$transaction` mới). Toàn bộ tham số `tx?` ở service ngoài `shift` là **hợp đồng dự kiến cần phối hợp**, chưa sửa code nền ở bước này.

| Module đích | Service / Phương thức gọi từ `shift` | Mục đích | Quy tắc BR |
| --- | --- | --- | --- |
| `session` | `SessionService.getOpenWorkForStaff(staffId, areaIds, tx?)` *(dự kiến)* | Đọc lại bàn đang phục vụ, order chờ làm, món sẵn sàng chưa mang ra, yêu cầu đổi/hủy chờ xử lý (cả lúc preview lẫn trong `tx` khi POST) | BR-F05 |
| `session` | `SessionService.transferAssignedStaff(areaIds, toStaffId, handedOver, tx?)` *(đã cài, `backend/src/session/session.service.ts`; `handedOver` gồm người giao và mã phiên trong từng biên bản, để chuyển cả phiên ở khu vực khác; nhận khu vực trống thì danh sách này rỗng)* | Chuyển phụ trách các phiên đang mở sang người nhận trong cùng `tx` xác nhận bàn giao; không đóng phiên, không sửa order | BR-F02, BR-F03 |
| `payment` | `PaymentService.getUnpaidInvoicesForSessions(sessionIds, tx?)` *(dự kiến)* | Đọc lại hóa đơn chưa thanh toán trong các phiên bàn giao; không đổi hóa đơn | BR-F03, BR-F05 |
| `payment` | `InvoiceService.getUnsettledForSessions(sessionIds, tx?)` | Đọc hóa đơn chưa trả xong và phần chuyển khoản dư còn Chờ hoàn của các phiên trong khu vực bàn giao (UC-E02 A1); không đổi hóa đơn, giao dịch. Phần dư của thu ngân trong ca đi theo chốt ca (UC-F03) | BR-E09, BR-F05 |
| `payment` | `PaymentService.getCollectedOnBehalf(shiftId, staffId, tx?)` *(dự kiến)* | Đọc lại tổng khoản nhân viên đã thu hộ theo sổ trong ca tại thời điểm POST (A2) | BR-F05 |
| `catalog` | `CatalogService.findAreasByIds(areaIds)` | Hiển thị tên khu vực trong biên bản và trạng thái khu vực chờ bàn giao | BR-F02 |
| `auth` | `CredentialsService.verifySupervisorPin(username, pin, device?)` *(dự kiến)* | Xác thực tài khoản `QUAN_CA` đang `ACTIVE` và PIN băm khi duyệt tại chỗ (A6 / UC-G04), áp khóa tạm P11 khi sai; chạy **ngoài** `tx` chốt ca để lần sai PIN vẫn lưu | BR-G01–G04 |
| `audit` | `AuditService.record(entry: AuditEntry, tx?)` *(đã cài `tx?`)* | Ghi nhật ký chỉ ghi thêm trong cùng `tx` với thao tác nghiệp vụ (gửi bàn giao, xác nhận nhận, chốt ca, từ chối duyệt, bổ sung đính kèm) | BR-G04, BR-G05 |
| `common` | `ClockService.now()` | Lấy mốc `endedAt`, `confirmedAt`, `createdAt` theo đồng hồ máy chủ | BR-G10 |

### 3.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt (NestJS / Prisma / PostgreSQL) |
| --- | --- | --- |
| Persistency & tính nguyên tử | Repository pattern (`ShiftRepository`, `HandoverRepository`); mở một `PrismaService.$transaction` ở ranh giới use case (`submitHandover`, `receiveShift`/`confirmHandover`, `approveClosure`, `rejectClosure`, `addAddendum`) và truyền `tx: DbTx` xuống mọi repository/service liên quan | Prisma Client (`Prisma.TransactionClient`); không mở `$transaction` độc lập bên trong service con; lỗi ở bất kỳ bước nào sẽ hoàn tác toàn bộ giao dịch |
| Chống dữ liệu preview cũ & tranh chấp đồng thời | (1) `submitHandover`: khóa hàng ca `OPEN` (`findOpenByStaffIdForUpdate` / `SELECT ... FOR UPDATE`), đọc lại việc dở và thu hộ hiện tại trong `tx`, so `previewHash` để báo `409 Conflict` kèm dữ liệu mới nếu đã thay đổi giữa GET và POST.<br>(2) `confirmHandover`: khóa hàng ca nhận trước (`findByIdForUpdate(targetShiftId, tx)`) rồi mới kiểm tra `targetShift.status == OPEN` và giữ khóa tới commit (chặn `submitHandover` đồng thời trên ca nhận ở thiết bị khác); sau đó cập nhật có điều kiện `claimConfirmation` (`UPDATE handover SET to_shift_id = ..., confirmed_at = ... WHERE id = ... AND confirmed_at IS NULL`) đảm bảo đúng 1 người nhận thắng khi người nhận dự kiến và quản ca nhận thay (A4) đồng thời (cùng người nhận retry trả kết quả cũ không ghi lặp, người nhận khác nhận `409 Conflict`).<br>(3) `approveClosure`: khóa hàng ca giao (`findByIdForUpdate`) trước khi duyệt.<br>(4) **Thứ tự khóa chống deadlock**: mọi luồng (`receiveShift`, `confirmHandover`, `submitHandover`, `approveClosure`) đều khóa hàng **`shift` trước, `handover` sau** (nếu cần khóa nhiều hơn một hàng `shift` thì theo `shift.id` tăng dần; riêng `fromShift` ở `confirmHandover` chỉ đọc vì ca `HANDED_OVER` không thể đóng trước khi `confirmedAt != null`). | PostgreSQL row-level lock (`FOR UPDATE`) + conditional `UPDATE ... WHERE confirmed_at IS NULL`; partial unique index trên `shift(staff_id) WHERE status = 'OPEN'` |
| Security & RBAC | Policy theo vai trò, kiểm tra ở backend mọi endpoint (BR-G01); duyệt tại chỗ bằng PIN trong cùng request | `@Can(ShiftPolicy, '...')` theo mẫu `AccountPolicy` (`backend/src/auth/role.policy.ts`); `QUAN_CA` qua `before()`; xác thực đầu vào bằng Zod |
| Bất biến biên bản & ca chốt | Không cung cấp thao tác UPDATE nội dung biên bản sau `confirmedAt`; bổ sung A5 lưu bản ghi con riêng | `HandoverRepository.appendAddendum(addendum, tx)` chỉ `INSERT` vào `handover_addendum`; kiểm tra `shift.status === 'CLOSED'` chặn mọi thay đổi (BR-F09) |
| Nhật ký thao tác | Ghi tập trung qua `AuditService.record(entry, tx?)`, tách `actorId` và `approverId` | Bảng `audit_log` đã có trong `backend/prisma/schema.prisma` kèm trigger `audit_log_append_only` (BR-G05) |
| Thời gian hệ thống | Tiêm `ClockService`, không gọi `new Date()` trực tiếp trong nghiệp vụ | `ClockService` sẵn có tại `backend/src/common/clock.service.ts` (BR-G10) |

---

## 4. Thiết kế use case – Biểu đồ tuần tự thiết kế (Issue #17)

Biểu đồ tuần tự thiết kế được tách làm hai phần tương ứng hai giai đoạn nghiệp vụ để đảm bảo rõ ràng cho từng nhánh ngoại lệ.

### 4.1 Giai đoạn lập, gửi và xác nhận nhận bàn giao

Biểu đồ: [`uml/nhom-fg/seq-design-ban-giao-gui-nhan.puml`](../uml/nhom-fg/seq-design-ban-giao-gui-nhan.puml)

Ánh xạ thông điệp thiết kế ↔ trách nhiệm và quy tắc BR:

| Bước / Thông điệp | Lớp / Service nhận | Quy tắc & xử lý |
| --- | --- | --- |
| 2–7: `GET /shifts/current/handover-preview` → `buildPreview` | `ShiftController`, `HandoverService`, `ShiftRepository`, `SessionService`, `PaymentService` | Chỉ dùng để hiển thị trước biên bản (BR-F05) kèm `previewHash`; backend không tin `snapshot` hay `collectedOnBehalf` do client gửi lại khi POST. **A3**: thu ngân chỉ chuyển sang UC-F03 khi F03 đã cài; chưa cài thì đi tiếp bình thường. |
| 9–19: `POST /shifts/current/handover` → `submitHandover` (trong 1 `tx`) | `ShiftController`, `HandoverService`, `ShiftRepository`, `SessionService`, `PaymentService`, `HandoverRepository`, `ClockService`, `AuditService` | Mở `tx`, khóa hàng ca `OPEN` bằng `findOpenByStaffIdForUpdate(actor.id, tx)` để chặn chuyển trạng thái ca đồng thời; đọc lại việc dở (`SessionService`) và hóa đơn/thu hộ hiện tại (`PaymentService`) trong `tx`. Nếu `freshHash != input.expectedPreviewHash` (dữ liệu thay đổi giữa GET và POST), trả `409 Conflict` kèm `freshSnapshot` để nhân viên xem và xác nhận lại. Đánh giá **A1** (không việc dở và `freshCollected == 0`), **BR-F04** (kiểm tra người nhận) và **A2** (`cashDifference = actualCash - freshCollected`) hoàn toàn theo dữ liệu hiện tại tại thời điểm POST. Gọi `shift.markHandedOver(now)` rồi `save(shift, tx)`, tạo `Handover` (nếu không phải A1) và `AuditService.record(..., tx)` trong cùng `tx`. Phiên, order, hóa đơn giữ nguyên (BR-F03). |
| 20a–23a: `POST /shifts/receive` → `receiveShift` → `confirmHandover(..., tx)` | `ShiftController`, `ShiftService`, `HandoverService` | **Điểm nối UC-F01 bước 8**: `ShiftService.receiveShift` mở một `tx` duy nhất, tạo ca `OPEN` mới và truyền `tx` xuống `HandoverService.confirmHandover` (không mở `tx` độc lập bên trong). |
| 20b–22b / 20c–22c: `POST /handovers/:id/confirm` (`takeOver = false \| true`) | `ShiftController`, `HandoverService` | **A8 – Người nhận đang có ca mở** (`takeOver = false`) hoặc **A4 – Quản ca nhận thay** (`takeOver = true`): `HandoverService.confirmHandover` tự mở `tx` khi không được truyền `tx`. |
| 24–29: khóa `targetShift` + kiểm tra guard + `claimConfirmation(id, targetShiftId, confirmedAt, tx)` | `HandoverService`, `ShiftRepository`, `HandoverRepository`, `ClockService` | Khóa hàng ca nhận bằng `findByIdForUpdate(targetShiftId, tx)` trước khi kiểm tra `OPEN` và giữ tới commit (chặn người nhận đồng thời kết thúc ca ở thiết bị khác; tuân thủ thứ tự khóa `shift → handover` tránh deadlock). Đọc `handover` và `fromShift`, kiểm tra đủ guard: `targetShift.status == OPEN` thuộc `receiver.id`, `fromShift.status == HANDED_OVER`, `receiver.id == intendedReceiverId` hoặc (`takeOver && receiver.role == QUAN_CA`). Chạy cập nhật có điều kiện `UPDATE handover SET to_shift_id, confirmed_at WHERE id = :id AND confirmed_at IS NULL` để đảm bảo **đúng một** người nhận thành công khi người nhận dự kiến và quản ca nhận thay (A4) thao tác đồng thời. |
| 30a–30d: ghi nguyên tử hoặc xử lý retry/xung đột | `ShiftRepository`, `SessionService`, `AuditService`, `HandoverRepository` | Nếu `claimConfirmation` thắng (`claimed != null`): `attachAreas(targetShiftId, areaIds, tx)` + `transferAssignedStaff(areaIds, receiver.id, handedOver, tx)` (BR-F02, BR-F03) + `AuditService.record(..., tx)` trong **cùng `tx`** (lỗi bất kỳ bước nào thì hoàn tác toàn bộ). Nếu `claimed == null`: đọc lại `existing`; cùng người nhận (retry) trả `existing` mà không ghi lặp/không ghi lại nhật ký; người nhận khác trả `409 Conflict` và hoàn tác `tx`. |

### 4.2 Giai đoạn quản ca duyệt, từ chối và bổ sung đính kèm

Biểu đồ: [`uml/nhom-fg/seq-design-ban-giao-duyet.puml`](../uml/nhom-fg/seq-design-ban-giao-duyet.puml)

Ánh xạ thông điệp thiết kế ↔ trách nhiệm và quy tắc BR:

| Bước / Thông điệp | Lớp / Service nhận | Quy tắc & xử lý |
| --- | --- | --- |
| 1a–4a: `POST /shifts/:id/approve` (kèm `SupervisorPinInput`) → `verifySupervisorPin` | `PinApprovalModal`, `ShiftController`, `HandoverService`, `CredentialsService` | **A6 – Duyệt bằng PIN quản ca (UC-G04)**: xác thực ở backend trong cùng request (BR-G01), chạy **ngoài** `tx` chốt ca để lần sai PIN vẫn ghi nhận `failedAttempts` và khóa tạm theo P11 (BR-G03) ngay cả khi duyệt thất bại. |
| 1b–3b, 5–11: `approveClosure` (trong 1 `tx`) → `findByIdForUpdate` → `markApproved` → `shift.close()` → `save(shift, tx)` → `record(..., tx)` | `HandoverService`, `ShiftRepository`, `HandoverRepository`, `AuditService` | Khóa hàng ca bằng `findByIdForUpdate(shiftId, tx)`; kiểm tra `shift.status == HANDED_OVER` và (A1 không có biên bản hoặc `handover.isConfirmed()`). Cập nhật `markApproved` (nếu có biên bản), gọi `shift.close()` rồi `save(shift, tx)`, ghi `AuditLog` với `actorId` và `approverId` tách biệt (BR-G04, BR-F09) trong cùng `tx`. |
| 12–16: `POST /shifts/:id/reject (reason)` → `rejectClosure` (trong 1 `tx`) | `ShiftController`, `HandoverService`, `ShiftRepository`, `AuditService` | **A5 – Quản ca từ chối duyệt**: bắt buộc có lý do; ghi `AuditLog` (`SHIFT_CLOSURE_REJECTED`, truyền `tx`), ca giữ nguyên `HANDED_OVER` (không quay về `OPEN`, không xóa/sửa biên bản). |
| 17–24: `POST /handovers/:id/addenda (content)` → `addAddendum` → `appendAddendum(addendum, tx)` | `ShiftController`, `HandoverService`, `HandoverRepository`, `ClockService`, `AuditService` | **A5 – Lập phần bổ sung đính kèm**: biên bản gốc đã xác nhận bất biến; khởi tạo đối tượng `HandoverAddendum` với `createdAt = clock.now()`, gọi `appendAddendum(addendum, tx)` và `AuditService.record(..., tx)` trong cùng `tx`, sau đó quản ca duyệt lại từ bước 1. |

---

## 5. Thiết kế lớp, trạng thái và dữ liệu (Issue #17)

### 5.1 Biểu đồ lớp thiết kế module `shift`

Biểu đồ: [`uml/nhom-fg/class-design-shift.puml`](../uml/nhom-fg/class-design-shift.puml)

Nguyên tắc thiết kế tuân thủ trong biểu đồ:

- **Không tạo role mới**: toàn bộ quyền quản lý/quản ca dùng `Role.QUAN_CA` sẵn có trong `backend/prisma/schema.prisma`.
- **Kiểm quyền tập trung**: `ShiftPolicy` đi đúng mẫu `AccountPolicy` (`backend/src/auth/role.policy.ts`); mọi route trên `ShiftController` gắn `@Can(ShiftPolicy, ...)`.
- **Độc lập module**: `HandoverService` chỉ phụ thuộc giao diện service của `session`, `payment`, `catalog`, `auth`, `audit`, `common`; không import repository hay model bảng của module khác.
- **Không vòng phụ thuộc nội bộ**: `ShiftService` gọi `HandoverService` khi nhận ca mới có biên bản chờ (UC-F01 bước 8, truyền `tx`); `HandoverService` gọi thẳng `ShiftRepository.attachAreas(...)` cho luồng A8/A4 thay vì gọi ngược `ShiftService`.
- **Khớp chữ ký và nullability**: các trường có thể trống trên `Shift` (`endedAt : Date | null`) và `Handover` (`toShiftId`, `intendedReceiverId`, `cashDifference`, `note`, `confirmedAt`, `approvedById` đều `| null`) cùng kiểu trả về của repository (`Promise<Shift | null>`, `Promise<Handover | null>`) được khai báo tường minh; các phương thức thay đổi trạng thái `Shift.markHandedOver(endedAt)` và `Shift.close()` trả `void` nên luôn gọi trước rồi mới gọi `ShiftRepository.save(shift, tx)`; `HandoverRepository.appendAddendum(addendum, tx?)` thống nhất nhận đối tượng `HandoverAddendum`.

### 5.2 Biểu đồ trạng thái Ca (`Shift`)

Biểu đồ: [`uml/nhom-fg/state-shift.puml`](../uml/nhom-fg/state-shift.puml)

Trạng thái dùng đúng 3 giá trị của `ShiftStatus` trong [`mo-hinh-mien.puml`](../uml/mo-hinh-mien.puml): `OPEN`, `HANDED_OVER`, `CLOSED`.

| Trạng thái đầu | Sự kiện / Thao tác | Điều kiện canh (Guard) | Hành động (Action) | Trạng thái đích | BR |
| --- | --- | --- | --- | --- | --- |
| `[*]` | `receiveShift()` | Có quản ca đang `OPEN` hoặc `actor.role == QUAN_CA` | `startedAt = clock.now()`, gắn khu vực (UC-F01) | `OPEN` | BR-F01, BR-G10 |
| `OPEN` | `cancelHandover()` | A7: hủy trước khi gửi bàn giao | Không thay đổi dữ liệu | `OPEN` | UC-F02 A7 |
| `OPEN` | `confirmHandover()` | A8: người nhận đang có ca mở; `claimConfirmation` thắng (`confirmedAt == null`) | Gắn thêm khu vực vào ca hiện tại, chuyển phụ trách phiên trong cùng `tx` | `OPEN` | BR-F02, UC-F02 A8 |
| `OPEN` | `submitHandover()` | Đọc lại dữ liệu tại POST khớp `previewHash`; còn việc dở/thu hộ và có người nhận hợp lệ | Lưu `Handover`, `endedAt = clock.now()`, không đổi phiên/order/hóa đơn (cùng `tx`) | `HANDED_OVER` | BR-F03, BR-F04, BR-F05 |
| `OPEN` | `submitHandover()` | A1: đọc lại tại POST không còn việc dở và `collectedOnBehalf == 0` | `endedAt = clock.now()` (cùng `tx`) | `HANDED_OVER` | BR-F03, UC-F02 A1 |
| `HANDED_OVER` | `confirmHandover()` | Người nhận hợp lệ (UC-F01 / A8) hoặc quản ca nhận thay (A4); `confirmedAt == null` | `claimConfirmation`, gắn khu vực, chuyển phụ trách phiên, ghi `AuditLog` trong cùng `tx` (cùng người nhận retry: idempotent; người khác: `409 Conflict`) | `HANDED_OVER` | BR-F02, BR-F05 |
| `HANDED_OVER` | `rejectClosure(reason)` | A5: quản ca từ chối duyệt kèm lý do | Ghi `AuditLog`, không sửa biên bản gốc | `HANDED_OVER` | UC-F02 A5, BR-G05 |
| `HANDED_OVER` | `addAddendum(content)` | A5: nhân viên bổ sung sau khi bị từ chối | Thêm `HandoverAddendum`, giữ nguyên `Handover` gốc | `HANDED_OVER` | UC-F02 A5 |
| `HANDED_OVER` | `approveClosure()` | A1 hoặc `handover.confirmedAt != null`; quản ca duyệt trực tiếp hoặc PIN UC-G04 (A6) | Ghi `approvedBy`, ghi `AuditLog` (riêng `actorId`/`approverId`) | `CLOSED` | BR-F09, BR-G04 |
| `CLOSED` | (mọi thao tác sửa) | Bị chặn | Sai sót phát hiện sau ghi điều chỉnh vào ca hiện tại | `CLOSED` | BR-F09 |

*(Ghi chú phạm vi: riêng UC-F03 Chốt ca thu ngân thuộc tầng Nên có cho phép ca thu ngân quay về `OPEN` khi quản ca từ chối để đếm lại tiền; UC-F02 tầng Bắt buộc luôn giữ `HANDED_OVER` khi từ chối duyệt theo A5.)*

### 5.3 Ánh xạ dữ liệu dự kiến cho module `shift`

Tài liệu này **chưa thêm migration** và **chưa sửa `backend/prisma/schema.prisma`** (để TV5 tổng hợp ERD chung ở việc 8). Bảng dưới là ánh xạ dự kiến thuộc quyền sở hữu của module `shift`:

| Bảng dự kiến | Cột chính | Ràng buộc & Ghi chú |
| --- | --- | --- |
| `shift` | `id (PK)`, `staff_id (FK → account)`, `supervisor_id (FK → account)`, `started_at`, `ended_at (NULL)`, `status (ShiftStatus)` | Partial unique index trên `(staff_id) WHERE status = 'OPEN'` đảm bảo mỗi nhân viên tối đa 1 ca mở |
| `shift_area` | `shift_id (FK → shift)`, `area_id (FK → area)`, `assigned_at` | Ánh xạ liên kết `Shift covers Area`; hỗ trợ thêm khu vực trong luồng A8 và UC-F01 A6 |
| `handover` | `id (PK)`, `from_shift_id (FK → shift)`, `to_shift_id (FK → shift, NULL)`, `intended_receiver_id (FK → account, NULL)`, `created_at`, `collected_on_behalf`, `cash_difference (NULL)`, `note (NULL)`, `snapshot (JSONB)`, `confirmed_at (NULL)`, `approved_by_id (FK → account, NULL)` | Sau khi `confirmed_at IS NOT NULL`, chỉ cho cập nhật `approved_by_id`; không sửa nội dung biên bản hay `snapshot` |
| `handover_addendum` | `id (PK)`, `handover_id (FK → handover)`, `author_id (FK → account)`, `content`, `created_at` | Chỉ `INSERT` (append-only) cho luồng A5 |

---

## 6. Điểm cần nhóm chốt trước khi làm ERD (việc 8) và cài đặt (issue #22)

Cập nhật 07/12: TV1 chốt cả 4 điểm, ghi ở cuối từng điểm.

1. **Cập nhật mô hình miền / ERD chung (TV5 + TV1)**: `docs/uml/mo-hinh-mien.puml` hiện có `Handover` với 5 thuộc tính lõi (`createdAt`, `collectedOnBehalf`, `cashDifference`, `confirmedAt`, `approvedBy`). Để cài đủ UC-F02 A5 và bước 3–4 trong `nhom-fg.md`, cần thống nhất bổ sung `intendedReceiver`, `note`, `snapshot` trên `Handover` và thực thể `HandoverAddendum` vào ERD chung (việc 8). **Đã xong** ở #56: schema và mô hình miền có `intendedReceiver`, `note`, `snapshot` trên `Handover` và `HandoverAddendum`.
2. **Hợp đồng service liên module và tham số giao dịch `tx?: DbTx`**: chốt chữ ký chính thức có hỗ trợ `tx?: DbTx` (`Prisma.TransactionClient`) cho `SessionService.getOpenWorkForStaff`, `SessionService.transferAssignedStaff` (TV2/TV3), `PaymentService.getUnpaidInvoicesForSessions`, `PaymentService.getCollectedOnBehalf` (TV4), `AuditService.record(entry, tx?)` (mở rộng từ `backend/src/audit/audit.service.ts` hiện có) và `CatalogService.findAreasByIds` (TV2) để các thao tác ghi đa module dùng chung một giao dịch CSDL, không mở `$transaction` độc lập bên trong service con. **Đã chốt:** đồng ý, thành quy ước chung (CLAUDE.md, quy ước code backend): mọi hàm service có ghi dữ liệu nhận `tx?: Prisma.TransactionClient` làm tham số cuối; có `tx` thì không tự mở `$transaction`.
3. **Mở rộng `CredentialsService` cho UC-G04 (A6)**: `backend/src/auth/credentials.service.ts` hiện mới cài đăng nhập bằng mật khẩu; cần thống nhất thêm phương thức `verifySupervisorPin(username, pin, device?)` dùng chung cơ chế băm `PasswordHasher` và khóa tạm `P11` (chạy ngoài `tx` chốt ca để không bị hoàn tác bộ đếm sai PIN). **Đã chốt:** đồng ý.
4. **Chuyển hướng thu ngân khi cài UC-F03 (A3)**: trong tầng Bắt buộc (chưa cài UC-F03), thu ngân kết thúc ca theo luồng chính UC-F02; khi cài UC-F03 (tầng Nên có), cần thống nhất cách bật nhánh chuyển hướng (kiểm tra đăng ký module hoặc tham số cấu hình). **Đã chốt:** không làm cơ chế bật/tắt. Chưa cài UC-F03 thì không có nhánh này; khi cài UC-F03 thì sửa luồng UC-F02 trong code, không thêm tham số cấu hình.
