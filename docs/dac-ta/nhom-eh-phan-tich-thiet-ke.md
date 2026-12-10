## 5. Phân tích use case UC-E01, UC-E02

Theo mục 2 của mẫu Đăng nhập: một lớp biên cho mỗi cặp tác nhân/use case, một lớp điều khiển cho mỗi use case, lớp thực thể lấy từ danh từ in đậm trong luồng sự kiện. Tên lớp thực thể theo mô hình miền (`docs/uml/mo-hinh-mien.md`).

### 5.1 Tìm lớp phân tích

**UC-E01 Kiểm đồ, lập tạm tính**

| Stereotype | Lớp | Lý do |
| --- | --- | --- |
| «boundary» | CheckoutForm | Màn hình phiên của phục vụ, thu ngân: yêu cầu thanh toán, nhập đồ trả, xem/in phiếu tạm tính |
| «boundary» | ReturnConfirmScreen | Màn hình quầy bia: nhận yêu cầu, xác nhận số đồ trả thực nhận |
| «control» | PreBillController | Điều phối kiểm đồ và lập tạm tính |
| «entity» | ServiceSession (Phiên phục vụ) | Trạng thái phiên |
| «entity» | OrderLine (Dòng món) | Các số lượng, đơn giá chốt; số lượng tính tiền, thành tiền |
| «entity» | SaleUnit (Đơn vị bán) | Số chai mỗi đơn vị, giá hoàn mỗi chai của két |
| «entity» | ReturnRequest (Yêu cầu trả đồ) * | Số đồ trả nhân viên ghi, số quầy xác nhận, người ghi, người xác nhận |
| «entity» | Invoice (Hóa đơn) | Giảm giá, số đã thu nếu phiên đã có hóa đơn Mở |
| «entity» | TaxRate (Thuế suất) | Thuế suất theo nhóm, thời hạn hiệu lực (thuế tham khảo) |

**UC-E02 Thanh toán**

| Stereotype | Lớp | Lý do |
| --- | --- | --- |
| «boundary» | PaymentForm | Màn hình thu ngân: hóa đơn, còn phải trả, phương thức, tiền đưa, mã QR, xác nhận tiền về |
| «boundary» | InvoicePrinter | Giao tiếp máy in hóa đơn |
| «boundary» | ManagerAlert | Báo quản ca: chuyển khoản quá P08, tiền chuyển dư cần hoàn |
| «control» | PaymentController | Điều phối thanh toán |
| «entity» | ServiceSession | Trạng thái phiên |
| «entity» | Invoice | Trạng thái, phiên bản, số phải trả, số đã thu, thuế chốt |
| «entity» | InvoiceLine (Dòng hóa đơn) | Phần số lượng của dòng món thuộc hóa đơn |
| «entity» | OrderLine | Thành tiền của dòng món |
| «entity» | Payment (Giao dịch thanh toán) | Phương thức, số thực nhận, phần phân bổ, phần dư, trạng thái |
| «entity» | Shift (Ca làm việc) | Ca đang mở của người thu (BR-F01, BR-F06) |
| «entity» | TaxRate | Thuế suất tại thời điểm lập hóa đơn (BR-H02) |

\* `ReturnRequest` chưa có trong mô hình miền (đề xuất, chưa chốt); cần vì có trạng thái chờ quầy bia xác nhận giữa hai tác nhân (UC-E01 A5). Phiếu tạm tính không thành lớp thực thể (mục 4, điểm 1).

### 5.2 Biểu đồ tuần tự luồng chính (mức phân tích)

Thông báo viết dạng mô tả (bắt đầu bằng //), chưa có kiểu dữ liệu.

- UC-E01: [`uml/nhom-eh/seq_analysis_e01.puml`](../uml/nhom-eh/seq_analysis_e01.puml). Luồng A1 (còn món chưa phục vụ): sau thông báo 4 có dòng chưa phục vụ, PreBillController trả danh sách đó cho CheckoutForm và dừng, chưa lập tạm tính. Phiếu tạm tính ghi phiên bản dòng món lúc lập (thông báo 25–26, xem 5.4).
- UC-E02 (tiền mặt): [`uml/nhom-eh/seq_analysis_e02.puml`](../uml/nhom-eh/seq_analysis_e02.puml). Luồng A6 (hai thu ngân): ở thông báo 15 phiên bản hóa đơn đã đổi, PaymentController từ chối, không tạo giao dịch, PaymentForm tải lại hóa đơn. Luồng A7 (dòng món đổi khi đang thanh toán): ở thông báo 16 phiên bản dòng món khác phiên bản đã dùng trên hóa đơn, PaymentController từ chối, tính lại hóa đơn như thông báo 6–8 rồi PaymentForm hiện số mới.
- UC-E02 A1 (chuyển khoản): [`uml/nhom-eh/seq_analysis_e02_a1.puml`](../uml/nhom-eh/seq_analysis_e02_a1.puml).

### 5.3 Trách nhiệm của lớp

Nguyên tắc "dữ liệu đi cùng chức năng": tính thành tiền đặt ở OrderLine vì nó giữ số lượng và đơn giá; kiểm tra phiên bản, ghi phân bổ, chốt thuế đặt ở Invoice vì nó giữ phiên bản, dòng hóa đơn và giảm giá; tách phần phân bổ và phần dư đặt ở Payment vì nó giữ số thực nhận.

| Lớp | Trách nhiệm |
| --- | --- |
| «boundary» CheckoutForm | nhận yêu cầu thanh toán, nhập đồ trả, hiển thị danh sách kiểm đồ và phiếu tạm tính |
| «boundary» ReturnConfirmScreen | hiện yêu cầu trả, nhận số quầy bia thực nhận |
| «boundary» PaymentForm | hiện hóa đơn, nhận phương thức và tiền đưa, kiểm tra đủ tiền, tính tiền thối, hiện mã QR, nhận xác nhận tiền về |
| «boundary» InvoicePrinter | in hóa đơn |
| «boundary» ManagerAlert | đưa cảnh báo tới quản ca |
| «control» PreBillController | chuyển phiên sang Chờ thanh toán, điều phối kiểm đồ, gửi và nhận xác nhận đồ trả, lập tạm tính |
| «control» PaymentController | lập hoặc mở hóa đơn, tính lại khi phiên bản dòng món đổi, ghi giao dịch, xác nhận chuyển khoản, kiểm tra chuyển khoản quá P08 |
| «entity» ServiceSession | cho biết trạng thái, chuyển Chờ thanh toán / Đã thanh toán, giữ và tăng phiên bản dòng món |
| «entity» OrderLine | kiểm tra số trả hợp lệ, cộng số đã trả (đơn vị thường: `qtyReturned`; két: `bottlesReturned`), tính số lượng tính tiền và thành tiền |
| «entity» SaleUnit | cho biết loại được trả, số chai mỗi đơn vị, giá hoàn mỗi chai |
| «entity» ReturnRequest | lưu số ghi, số xác nhận, người ghi, người xác nhận |
| «entity» Invoice | tính số phải trả, kiểm tra phiên bản hóa đơn và phiên bản dòng món đã dùng, ghi phần phân bổ, chuyển trạng thái, chốt thuế từng nhóm |
| «entity» InvoiceLine | lưu phần số lượng của dòng món, cho biết thành tiền |
| «entity» Payment | lưu giao dịch, xác nhận, tách phần phân bổ và phần dư, đánh dấu thất bại |
| «entity» Shift | cho biết ca đang mở của nhân viên |
| «entity» TaxRate | cho biết mức áp dụng tại một thời điểm |

### 5.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ:
[`uml/nhom-eh/vopc_e01.puml`](../uml/nhom-eh/vopc_e01.puml),
[`uml/nhom-eh/vopc_e02.puml`](../uml/nhom-eh/vopc_e02.puml)

| Lớp | Persistency | Security | Concurrency | Thời gian thực |
| --- | --- | --- | --- | --- |
| ServiceSession | Có | Có (kiểm quyền theo vai trò, BR-G01) | Có (phiên bản dòng món, BR-E05) | – |
| OrderLine | Có | Có | Có | – |
| ReturnRequest | Có | Có (chỉ quầy bia, quản ca xác nhận) | – | Có (đẩy tới quầy bia) |
| Invoice | Có | Có | Có (khóa lạc quan, BR-E12) | – |
| Payment | Có | Có (không lưu số thẻ, tài khoản, BR-G08) | Có (mã chống trùng `requestKey`*, BR-E12) | Có (báo quá P08, tiền dư) |
| Shift | Có | Có | – | – |
| TaxRate | Có | Có (chỉ quản ca sửa, BR-H13) | – | – |

Ghi giao dịch, ghi phần phân bổ, chuyển trạng thái hóa đơn và phiên (UC-E02, thông báo 14–23) thực hiện trong một giao dịch CSDL.

#### Cơ chế phiên bản dòng món (BR-E05, #52)

`Invoice.version` (khóa lạc quan, BR-E12) chỉ đổi khi chính hóa đơn được ghi, nên không phát hiện được dòng món của phiên đã đổi (gọi thêm, hủy, đổi, miễn tiền, trả đồ) sau khi lập tạm tính hay hóa đơn. Hai phiên bản có vai trò khác nhau, không thay thế nhau:

| Phiên bản | Ở đâu | Tăng khi | Dùng để |
| --- | --- | --- | --- |
| `ServiceSession.lineVersion` (đã có trong schema) | Phiên | Mọi thay đổi dòng món của phiên làm đổi số lượng tính tiền hoặc đơn giá (UC-B01, hủy/đổi món, miễn tiền, xác nhận trả đồ – UC-E01 thông báo 19) | Vô hiệu tạm tính, phát hiện hóa đơn lập theo số cũ |
| `Invoice.version` | Hóa đơn | Mỗi lần ghi hóa đơn (lập lại dòng hóa đơn, ghi phân bổ, đổi trạng thái) | Chặn hai thu ngân ghi đè nhau (A6) |

1. **Tạm tính:** phiếu ghi `lineVersion` lúc lập (UC-E01 thông báo 25–26). Màn hình so với `lineVersion` hiện tại của phiên; khác thì đánh dấu phiếu "hết hiệu lực" (UC-E01 A7, A8). Không cần lưu phiếu (mục 4, điểm 1 của `nhom-eh.md`).
2. **Lập hóa đơn:** khi tính số phải trả, hóa đơn ghi `basedOnLineVersion` * = `lineVersion` đang dùng (UC-E02 thông báo 8).
3. **Trước khi thu:** trong cùng giao dịch CSDL ghi thanh toán, PaymentController đọc phiên với khóa ghi và so `lineVersion` với `basedOnLineVersion` (thông báo 16; chuyển khoản: A1 thông báo 4 khi tạo, 12 khi xác nhận). Khác nhau và hóa đơn chưa có giao dịch thành công thì không tạo giao dịch, tính lại dòng hóa đơn và số phải trả (tăng `Invoice.version`), PaymentForm hiện số mới để thu ngân xác nhận lại (UC-E02 A7). Hóa đơn đã có giao dịch thành công (Trả một phần) thì giữ nguyên dòng món và thu tiếp số còn phải trả; các dòng mới vào một hóa đơn mới (BR-B01, TV1 chốt ở #67; xem 7.1 thông báo 4–10).
4. Module Phiên & order tăng `lineVersion` trong cùng giao dịch CSDL với thay đổi dòng món; module Thanh toán chỉ đọc qua service của module Phiên & order.

\* `ServiceSession.lineVersion` đã có trong schema (`service_session.line_version`, #56), chỉ mô hình miền chưa có. `Invoice.basedOnLineVersion` và `Payment.requestKey` (mục 4, điểm 1 và 8 của `nhom-eh.md`) đã thêm, đều bắt buộc (#59, migration `20261206170000_invoice_payment_keys`); code thanh toán phải ghi `basedOnLineVersion` khi lập hoặc tính lại hóa đơn và `requestKey` khi tạo giao dịch. `requestKey` là mã chống trùng yêu cầu ghi giao dịch do PaymentForm sinh (unique, gửi lại cùng mã không tạo giao dịch thứ hai); khác `Payment.reference` là mã tham chiếu giao dịch ngân hàng của chuyển khoản. `ReturnRequest` cũng là đề xuất (5.1), chưa phải thay đổi mô hình đã chốt.

#### Cơ chế lấy ca của người thu (BR-F01, BR-F06, #22, #66)

Lớp thực thể `Shift` thuộc module Ca & đối soát. Module Thanh toán không đọc bảng `shift` và không import `ShiftModule` (tránh vòng `payment` ↔ `shift`, vì `kien-truc-goi.puml` đã có `shift ..> payment`). Ca được lấy qua lớp trừu tượng `CurrentShift` trong `common` (`backend/src/common/current-shift.ts`); `ShiftModule` cung cấp bản cài đặt toàn cục (TV1 chốt, #64):

1. **Kiểm điều kiện ca (BR-F01):** trước khi ghi giao dịch, lớp điều khiển thu tiền kiểm người thu đang trong ca (mức phân tích: PaymentController, UC-E02 thông báo 17; chuyển khoản: A1 thông báo 5). Mức thiết kế: `PaymentService` inject `CurrentShift` và gọi `currentShift.require(staffId, tx)` với `staffId` là người thu. Chưa nhận ca hoặc ca đã đóng thì hàm ném 403 "Bạn chưa nhận ca", không tạo giao dịch.
2. **Gắn ca vào giao dịch (BR-F06):** `Payment.shiftId` = `id` của `OpenShift` trả về, để chốt ca thu ngân cộng số thực nhận theo từng phương thức.
3. Thông báo 17 nằm trong giao dịch CSDL ghi thanh toán (thông báo 14–23), nên ca được đọc trong cùng giao dịch đó bằng tham số `tx`.

---

## 6. Nhận diện phần tử thiết kế (việc 7)

Theo mục 3 của mẫu Đăng nhập, áp vào kiến trúc đã chốt: React (Vite) + NestJS modular monolith + Prisma/PostgreSQL ([`kien-truc-goi.puml`](../uml/kien-truc-goi.puml)). Module `payment` giữ các bảng `invoice`, `invoice_line`, `payment`, `tax_rate` (`docs/05-co-so-du-lieu.md` mục 3); dữ liệu của module khác chỉ lấy qua service được export.

### 6.1 Chỉ định phần tử thiết kế

| Lớp phân tích | Phần tử thiết kế | Module / gói |
| --- | --- | --- |
| CheckoutForm, PaymentForm, ReturnConfirmScreen | Trang `PaymentPage` (thu ngân), khối kiểm đồ trên màn hình bàn, khối xác nhận đồ trả trên màn hình quầy bia | ui (React) |
| InvoicePrinter | In bằng trình duyệt (`window.print()`, CSS in khổ 80 mm) | ui (React) |
| ManagerAlert | `RealtimeGateway.notifyRole(QUAN_CA, …)` (WebSocket dùng chung, TV3) | common |
| PreBillController, PaymentController | `PaymentController` (REST, kiểm quyền) + `InvoiceService`, `PaymentService` (quy tắc BR) + `PaymentPolicy` | payment |
| (công thức mục 2 `nhom-eh.md`) | `BillingCalculator`: hàm thuần, không đọc CSDL, không gọi giờ hệ thống | payment |
| Invoice, InvoiceLine, Payment, TaxRate | Model Prisma cùng tên + `InvoiceRepository`, `PaymentRepository`, `TaxRateRepository` | payment |
| ServiceSession, OrderLine | `SessionService.getForBilling`, `markPaid` (hợp đồng dự kiến) | session |
| SaleUnit | `CatalogService.getSaleUnits` (hợp đồng dự kiến) | catalog |
| Shift | `CurrentShift.require(staffId, tx?)` → `OpenShift(id, staffId, supervisorId)` (#64) | common (cài đặt ở shift) |
| ReturnRequest | Chưa có trong schema (5.1, đề xuất); cần chốt trước khi cài UC-E01 bước 5–7 | session (đề xuất) |
| (nhật ký, giờ, tham số P) | `AuditService.record(entry, tx?)`, `ClockService.now()`, `ParamService.get('P08')` | audit, common |

### 6.2 Giao diện module

**API của module `payment`** (mọi route cần đăng nhập và có `@Can(PaymentPolicy, …)`, đầu vào kiểm bằng Zod):

| Route | Use case | Quyền (`PaymentPolicy`) |
| --- | --- | --- |
| `POST /api/sessions/{sessionId}/invoice` | UC-E02 bước 1–2: lập hoặc mở hóa đơn | `collect`: thu ngân |
| `GET /api/invoices/{id}` | Xem hóa đơn, còn phải trả | `collect` |
| `POST /api/invoices/{id}/payments` | UC-E02 bước 3–9, A1.1, A2, A4 | `collect` |
| `POST /api/payments/{id}/confirm` | UC-E02 A1.3: đã nhận tiền chuyển khoản | `collect` |
| `POST /api/payments/{id}/fail` | UC-E02 A1.4: khách đổi phương thức | `collect` |
| `GET /api/checkout/sessions` | UC-E01, UC-E02 bước 1: phiên Đang phục vụ, Chờ thanh toán | `prebill`: phục vụ, thu ngân |
| `GET /api/checkout/seller` | Thông tin người bán (P19) in trên phiếu | `prebill` |
| `POST /api/sessions/{sessionId}/request-payment` | UC-E01 bước 1–3: phiên sang Chờ thanh toán, trả các dòng chưa phục vụ (BR-E01) | `prebill` |
| `POST /api/sessions/{sessionId}/prebill` | UC-E01: kiểm đồ, tạm tính; còn món chưa phục vụ: 409 `UNSERVED_LINES` | `prebill`: phục vụ, thu ngân |
| `GET`, `POST /api/tax-rates`; `GET /api/reports/revenue-by-tax` | UC-H01 | `manageTax`: chỉ quản ca |

Quản ca qua mọi quyền bằng `before()` như `AccountPolicy` (`backend/src/auth/role.policy.ts`). Phục vụ thu hộ chưa có quyền cho tới khi chốt mục 4 điểm 9 của `nhom-eh.md`.

**Service gọi sang module khác** (truyền `tx` để ghi chung giao dịch, giống `AuditService.record(entry, tx?)`):

| Module | Phương thức | Mục đích | BR |
| --- | --- | --- | --- |
| session | `getForBilling(sessionId, tx)` *(dự kiến)* → `BillingSnapshot(status, lineVersion, lines)` | Khóa hàng phiên (`FOR UPDATE`), đọc trạng thái, `lineVersion` và số lượng các dòng món | BR-E01, BR-E05 |
| session | `markPaid(sessionId, tx)` *(dự kiến)* | Phiên sang Đã thanh toán, bàn vẫn Có khách | BR-E14 |
| session | `markAwaitingPayment(sessionId, tx)`, `getUnservedLines(sessionId, tx)`, `listForCheckout()` | Yêu cầu thanh toán, dòng chưa phục vụ, danh sách phiên cho thu ngân | BR-E01 |
| catalog | `getSaleUnits(ids)` *(dự kiến)* → `SaleUnitInfo(name, bottlesPerUnit, refundPerBottle, taxGroupId)` | Quy cách két, giá hoàn mỗi chai, nhóm thuế | BR-E04, BR-H01 |
| common (`ShiftModule` cài đặt) | `CurrentShift.require(staffId, tx?)` → `OpenShift` (#64); inject thẳng, không import `ShiftModule` | Kiểm đang trong ca (chưa nhận ca: 403), lấy `shiftId` | BR-F01, BR-F06 |
| audit | `record(entry, tx)` | Nhật ký mở hóa đơn, ghi, xác nhận, hủy giao dịch | BR-G05 |
| common | `RealtimeGateway.notifyRole(role, event, data)` | Báo quản ca: chuyển khoản quá P08, tiền chuyển dư | BR-E09, BR-E11 |

**Service `payment` export cho module khác:** `PaymentService.getUnpaidInvoicesForSessions`, `getPendingExcess`, `getCollectedOnBehalf` theo hợp đồng nhóm F+G đã ghi (`nhom-fg-phan-tich-thiet-ke.md` mục 3.2).

### 6.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency, tính nguyên tử | Repository; một giao dịch CSDL ở ranh giới use case (`record`, `confirmTransfer`, `openForSession`), truyền `tx` xuống repository và service khác | `prisma.$transaction(async (tx) => …)`; kiểu `DbTx` trong `prisma.service.ts` |
| Concurrency – hai thu ngân (BR-E12) | Khóa lạc quan: mọi lần ghi hóa đơn kèm phiên bản client đang xem | `claimVersion`: `UPDATE invoice SET version = version + 1 WHERE id = ? AND version = ? AND status <> 'PAID'` (Prisma `updateMany`, `count = 0` → 409 `INVOICE_CHANGED`) |
| Concurrency – gửi trùng (BR-E12) | Mã chống trùng do `PaymentPage` sinh mỗi lần ghi (UUID); gửi lại cùng mã thì trả giao dịch đã có | `findByRequestKey` trước giao dịch; hai yêu cầu đồng thời thì ràng buộc `UNIQUE(request_key)` chặn, bắt lỗi Prisma `P2002` rồi đọc lại và trả kết quả cũ |
| Concurrency – dòng món đổi (BR-E05) | So `lineVersion` của phiên với `basedOnLineVersion` của hóa đơn trong cùng giao dịch, phiên bị khóa ghi | Khác nhau: hóa đơn chưa có giao dịch thành công thì 409 `LINES_CHANGED` khi thu, tính lại khi mở; đã có giao dịch thành công thì hóa đơn giữ nguyên, các dòng chưa thuộc hóa đơn nào vào hóa đơn mới (BR-B01) |
| Tính tiền, thuế | Hàm thuần `BillingCalculator`, số nguyên đồng; thuế suất lấy theo `issuedAt` | Unit test Vitest theo V1–V8 (`billing-calculator.spec.ts`); `rate` kiểu `Decimal` đổi sang phép nhân số nguyên, làm tròn một lần |
| Security (BR-G01, BR-G08) | Policy theo vai trò ở backend; không lưu số thẻ, số tài khoản | `@Can(PaymentPolicy, 'collect')`; `Payment` chỉ có `reference` |
| Thời gian (BR-G10) | Giờ máy chủ được tiêm | `ClockService.now()` cho `paidAt`, `issuedAt`, mốc P08 |
| Thời gian thực | Cảnh báo quản ca | Kiểm P08 mỗi phút bằng `@Interval(60_000)` (`@nestjs/schedule`, chưa có trong `package.json`, cần thêm); đẩy qua `RealtimeGateway` |

Mẫu thiết kế áp dụng: Façade (mỗi module chỉ lộ service export), Repository, tách Controller – Service theo MVC, Strategy nhẹ theo phương thức thanh toán (tiền mặt/thẻ thành công ngay, chuyển khoản qua Chờ xác nhận) trong `PaymentService.record`.

## 7. Thiết kế use case UC-E02 (việc 7)

Thông báo mức phân tích (5.2) thành lời gọi có tham số và kiểu trả về. Phần trong ngoặc `group tx` chạy trong một giao dịch CSDL: lỗi ở bước nào thì hoàn tác cả khối.

### 7.1 Luồng chính – tiền mặt

Biểu đồ: [`uml/nhom-eh/seq_design_e02.puml`](../uml/nhom-eh/seq_design_e02.puml)

| Thông báo | Xử lý, quy tắc |
| --- | --- |
| 4–10 | Mở hóa đơn: khóa phiên, phiên phải ở Chờ thanh toán (BR-E01). Ba trường hợp:<br>• Chưa có hóa đơn chưa trả xong: lập hóa đơn từ các dòng có thành tiền > 0, ghi `basedOnLineVersion` (BR-E05).<br>• Có hóa đơn Mở, `basedOnLineVersion` cũ, chưa có giao dịch thành công: lập lại dòng hóa đơn và số phải trả, ghi `basedOnLineVersion` mới (BR-E05).<br>• Có hóa đơn Trả một phần (đã có giao dịch thành công) mà dòng món đổi: hóa đơn đó giữ nguyên dòng món, thu tiếp số còn phải trả; lập **hóa đơn mới** cho các dòng (phần số lượng) chưa thuộc hóa đơn nào, không trả 409 `LINES_CHANGED` (BR-B01, BR-E07, BR-E08; TV1 chốt ở #67). `InvoiceView` trả cả hai hóa đơn. |
| 19–20 | A6, gửi lại cùng mã: trả kết quả lần trước, không ghi gì |
| 21 | Không có ca mở: `CurrentShift.require` ném 403 "Bạn chưa nhận ca", cả khối hoàn tác (BR-F01) |
| 22 | Khóa lạc quan: phiên bản khác: 409 `INVOICE_CHANGED`, `PaymentPage` tải lại hóa đơn (A6, BR-E12) |
| 23 | Dòng món đổi sau khi lập hóa đơn mà hóa đơn chưa có giao dịch thành công: 409 `LINES_CHANGED`, tải lại số mới (A7, BR-E05). Hóa đơn đã có giao dịch thành công: không kiểm `lineVersion`, thu tiếp theo dòng món đã chốt của hóa đơn (BR-B01, #67) |
| 25–26 | Tiền mặt, thẻ: `allocatedAmount = amount = min(tenderedAmount, còn phải trả)`, `changeAmount = max(0, tenderedAmount − còn phải trả)`, `excessAmount = 0`; khách đưa ít hơn còn phải trả thì ghi như một phần (A3, BR-E08, BR-E09). Khớp CHECK `payment_amount_check` (`tendered − change = amount`, `allocated + excess = amount`) |
| 27–32 | Đủ tiền: hóa đơn Đã thanh toán, `issuedAt = now` (chốt thuế suất, BR-H02); thuế từng nhóm tính theo thuế suất tại `issuedAt` để in hóa đơn, không lưu bảng riêng (BR-H03; mục 9 điểm 1) |
| 33–34 | Mọi hóa đơn của phiên đã thanh toán thì phiên sang Đã thanh toán (BR-E14) |

### 7.2 Chuyển khoản (A1)

Biểu đồ: [`uml/nhom-eh/seq_design_e02_a1.puml`](../uml/nhom-eh/seq_design_e02_a1.puml)

- Tạo giao dịch (2–8): kiểm tra như luồng chính, giao dịch `PENDING`, `allocatedAmount = 0`. Chưa tính vào số đã thu (A4). Nội dung QR là `invoice.code` (BR-E11).
- Xác nhận (14–23): khóa giao dịch (`FOR UPDATE`); đã `SUCCEEDED` thì trả kết quả cũ. `allocate(received, còn phải trả)` cho phần phân bổ và phần dư; có dư thì `excessStatus = AWAITING_REFUND` và báo quản ca (BR-E09). Sau đó như luồng chính: đủ thì Đã thanh toán, thiếu thì Trả một phần.
- Quá P08 (29–32): công việc định kỳ tìm giao dịch `PENDING` quá P08 và báo quản ca; khách đổi phương thức thì thu ngân đánh dấu Thất bại (35).

UC-E01 (kiểm đồ, tạm tính) dùng chung `InvoiceService`, `BillingCalculator` để tính tạm tính và không ghi hóa đơn. Biểu đồ tuần tự thiết kế của UC-E01 vẽ sau khi chốt `ReturnRequest` (mục 9, điểm 2).

## 8. Thiết kế lớp, trạng thái và dữ liệu (việc 7)

### 8.1 Biểu đồ lớp thiết kế module `payment`

Biểu đồ: [`uml/nhom-eh/class_design_payment.puml`](../uml/nhom-eh/class_design_payment.puml)

- Trách nhiệm theo 5.3 chuyển vào lớp thiết kế: phần tính toán của OrderLine, Invoice, Payment ("tính thành tiền", "tính số phải trả", "tách phân bổ và phần dư", "chốt thuế") gom vào `BillingCalculator` vì model Prisma chỉ là dữ liệu; nhờ vậy công thức kiểm thử được mà không cần CSDL (NFR06).
- `PaymentService` gọi `InvoiceService` (một chiều), không có vòng phụ thuộc trong module.
- Chỉ ba repository của module truy cập bảng `invoice`, `invoice_line`, `payment`, `tax_rate`.

### 8.2 Biểu đồ trạng thái Hóa đơn

Biểu đồ: [`uml/nhom-eh/state_invoice.puml`](../uml/nhom-eh/state_invoice.puml)

| Trạng thái đầu | Sự kiện | Điều kiện | Hành động | Trạng thái đích | BR |
| --- | --- | --- | --- | --- | --- |
| – | `openForSession` | Phiên Chờ thanh toán, chưa có hóa đơn Mở | Lập dòng hóa đơn, `basedOnLineVersion = lineVersion` | Mở | BR-E01, BR-E05 |
| Mở | Dòng món đổi | Chưa có giao dịch thành công | Tính lại dòng và số phải trả, `version++` | Mở | BR-E05 |
| Mở | Giao dịch thành công | Σ phân bổ < số phải trả | `version++` | Trả một phần | BR-E08, BR-E09 |
| Mở, Trả một phần | Giao dịch thành công | Σ phân bổ = số phải trả | `issuedAt = now` (chốt thuế suất theo ngày này) | Đã thanh toán | BR-E09, BR-H02, BR-H03 |
| Trả một phần | Giao dịch thành công | Σ phân bổ < số phải trả | `version++` | Trả một phần | BR-E09 |
| Trả một phần | Dòng món đổi (khách gọi thêm) | Đã có giao dịch thành công | Giữ nguyên dòng món, thu tiếp số còn phải trả; lập hóa đơn mới (Mở) cho các dòng chưa thuộc hóa đơn nào, không trả 409 | Trả một phần | BR-B01, BR-E08 (#67) |
| Mở, Trả một phần | Đóng phiên thất thu (khách bỏ về) | Quản ca duyệt bằng PIN | Số còn phải trả thành khoản thất thu ghi ở phiên; ghi nhật ký | Thất thu (`WRITTEN_OFF`) * | BR-E16, BR-G04 |
| Đã thanh toán | (mọi thao tác sửa) | Bị chặn | Gọi thêm thì lập hóa đơn mới | Đã thanh toán | BR-E15, BR-B01 |

\* Chờ TV5 thêm `WRITTEN_OFF` vào enum `InvoiceStatus` (schema hiện chỉ có `OPEN`, `PARTIALLY_PAID`, `PAID`). Thất thu là trạng thái cuối, không nhận giao dịch mới; chốt ở #63 (BR-E16).

### 8.3 Biểu đồ trạng thái Giao dịch thanh toán

Biểu đồ: [`uml/nhom-eh/state_payment.puml`](../uml/nhom-eh/state_payment.puml)

Tiền mặt, thẻ vào thẳng Thành công với phần phân bổ `min(khách đưa, còn phải trả)` và tiền thối `max(0, khách đưa − còn phải trả)`, nên thu được một phần (BR-E08, BR-E09); chuyển khoản qua Chờ xác nhận (BR-E11). Phần dư là trạng thái con của Thành công: Không dư, Chờ hoàn, Đã hoàn (`ExcessStatus`, BR-E09).

### 8.4 Ánh xạ CSDL

Các bảng của module đã có trong migration `20261205120000_domain_model` và `20261206170000_invoice_payment_keys` (#59); lược đồ ở `docs/05-co-so-du-lieu.md` mục 3. Thiết kế không cần thêm bảng (mục 9, điểm 1): thuế từng nhóm của hóa đơn đã thanh toán tính lại từ dòng hóa đơn, `invoice.issued_at` và `tax_rate`; báo cáo doanh thu theo nhóm thuế (UC-H01 A4, BR-H14) cũng tính theo cách này.

## 9. Điểm cần chốt (thiết kế)

Đề xuất, chưa tự đặt thành quy định; cần người phụ trách xác nhận.

1. ~~**Lưu thuế đã chốt**~~ **Đã chốt** (TV1, review `feature/thanh-toan`): không cần bảng `invoice_tax`. Thuế suất mới chỉ được bắt đầu từ ngày mai (UC-H01 bước 3, BR-H13), mức đã có hiệu lực không sửa được (A2), nên thuế tính lại từ `issued_at` + `tax_rate` không đổi theo thời gian. Cách làm tròn cố định trong `BillingCalculator` và có unit test (V1–V3).
2. **`ReturnRequest`** (TV5, TV3): UC-E01 A4, A5 cần lưu yêu cầu trả đồ chờ quầy bia xác nhận; chưa có trong schema.
3. **Hợp đồng service** (TV2, TV3): `SessionService.getForBilling`, `markPaid`; `CatalogService.getSaleUnits`; `RealtimeGateway.notifyRole`. Tên và kiểu theo 6.2.
4. ~~**Phụ thuộc vòng `payment` ↔ `shift`**~~ **Đã chốt** (TV1, #64): `payment` không import `ShiftModule`; kiểm BR-F01 và lấy `shiftId` qua lớp trừu tượng `CurrentShift` trong `common`, `ShiftModule` cung cấp bản cài đặt toàn cục. Không dùng guard, không dùng `forwardRef`; chiều phụ thuộc vẫn một chiều `shift ..> payment` như `kien-truc-goi.puml`. Đã sửa 5, 6.1, 6.2, 7.1 và các biểu đồ thiết kế theo.
5. **Mã lỗi** (TV1): đã chốt 403 khi chưa nhận ca; 409 dành cho xung đột dữ liệu (khóa lạc quan BR-E12, trùng `requestKey`, hóa đơn cũ BR-E05). Còn đề xuất: thân lỗi 409 mang mã `INVOICE_CHANGED`, `LINES_CHANGED` để giao diện phân biệt cách xử lý.
