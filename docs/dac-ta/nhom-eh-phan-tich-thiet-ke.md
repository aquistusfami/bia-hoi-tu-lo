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
| «entity» | TaxRate | Thuế suất tại thời điểm hóa đơn sang Đã thanh toán (BR-H02) |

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
| (giảm giá, UC-E04) | `DiscountService`: áp và bỏ giảm giá, kiểm P05, xin PIN quản ca (#141) | payment |
| Invoice, InvoiceLine, Payment, TaxRate | Model Prisma cùng tên + `InvoiceRepository`, `PaymentRepository`, `TaxRateRepository` | payment |
| ServiceSession, OrderLine | `SessionService.getForBilling`, `markPaid` (hợp đồng dự kiến) | session |
| SaleUnit | `CatalogService.getSaleUnits` (hợp đồng dự kiến) | catalog |
| Shift | `CurrentShift.require(staffId, tx?)` → `OpenShift(id, staffId, supervisorId)` (#64); `CurrentShift.isOpen(shiftId, tx?)` (#147) | common (cài đặt ở shift) |
| ReturnRequest | Chưa có trong schema (5.1, đề xuất); cần chốt trước khi cài UC-E01 bước 5–7 | session (đề xuất) |
| (nhật ký, giờ, tham số P) | `AuditService.record(entry, tx?)`, `ClockService.now()`, `ParamService.get('P08')` | audit, common |

### 6.2 Giao diện module

**API của module `payment`** (mọi route cần đăng nhập và có `@Can(PaymentPolicy, …)`, đầu vào kiểm bằng Zod):

| Route | Use case | Quyền (`PaymentPolicy`) |
| --- | --- | --- |
| `POST /api/sessions/{sessionId}/invoice` | UC-E02 bước 1–2: lập hoặc mở hóa đơn | `collect`: thu ngân |
| `GET /api/invoices/{id}` | Xem hóa đơn, còn phải trả | `collect` |
| `POST /api/sessions/{sessionId}/invoices/split` `{invoices:[{id,version}], mode, parts \| count \| amounts}` | UC-E03: `mode` = `BY_ITEM` (mặc định, `parts:[[{orderLineId,quantity}]]`), `EQUAL` (`count`, A1) hoặc `BY_AMOUNT` (`amounts` của n−1 hóa đơn đầu, A2) (BR-E07); 400 `INVALID_SPLIT_QUANTITY`, `LINE_NOT_DIVISIBLE`, `EMPTY_SPLIT_PART`…; 409 `INVOICE_HAS_PAYMENT` (A3, kể cả khi đã thu trên một hóa đơn chia), `INVOICE_HAS_DISCOUNT`, `INVOICE_CHANGED` (BR-E12) | `collect` |
| `POST /api/sessions/{sessionId}/invoices/merge` `{invoices:[{id,version}]}` | UC-E03 A4: gộp lại một hóa đơn; 409 `NOT_SPLIT`, `INVOICE_HAS_PAYMENT` (A3: hóa đơn tách khác đã thu), `INVOICE_CHANGED` (BR-E12) | `collect` |
| `POST /api/invoices/{id}/discount` `{invoiceVersion, mode: PERCENT\|AMOUNT, value, reason, supervisorId?, pin?}` | UC-E04: giảm giá hóa đơn Mở, Trả một phần (mục 7.5); 400 `DISCOUNT_REASON_REQUIRED`, `INVALID_DISCOUNT`; 401 sai PIN; 409 `DISCOUNT_APPROVAL_REQUIRED`, `INVOICE_HAS_PAYMENT`, `INVOICE_CHANGED` | `discount`: thu ngân; vượt P05 quản ca duyệt PIN trong cùng yêu cầu |
| `POST /api/invoices/{id}/discount/remove` `{invoiceVersion, reason?}` | UC-E04 A4: bỏ giảm giá; 409 `NO_DISCOUNT` | `discount` |
| `GET /api/discount-limit` | P05, để màn hình biết khi nào phải xin PIN | `discount` |
| `POST /api/invoices/{id}/payments` | UC-E02 bước 3–9, A1.1, A2, A4 | `collect` |
| `GET /api/payments/{id}/transfer-qr` | UC-E02 A1.1: mã VietQR có số tiền, nội dung là mã hóa đơn, tài khoản theo P20 (BR-E11, #116); 409 `NOT_TRANSFER`, `TRANSFER_NOT_PENDING` | `collect` |
| `POST /api/payments/{id}/confirm` | UC-E02 A1.3: đã nhận tiền chuyển khoản; xác nhận sau khi ca tạo đã chốt thì ghi vào ca người xác nhận (BR-F09, #147) | `collect` |
| `POST /api/payments/{id}/fail` | UC-E02 A1.4: khách đổi phương thức | `collect` |
| `GET /api/checkout/sessions` | UC-E01, UC-E02 bước 1: phiên Đang phục vụ, Chờ thanh toán | `prebill`: phục vụ, thu ngân |
| `GET /api/checkout/seller` | Thông tin người bán (P19) in trên phiếu | `prebill` |
| `POST /api/sessions/{sessionId}/request-payment` | UC-E01 bước 1–3: phiên sang Chờ thanh toán, trả các dòng chưa phục vụ (BR-E01) và phiên đã kiểm đồ chưa (`itemsChecked`, BR-E02) | `prebill` |
| `POST /api/sessions/{sessionId}/prebill` | UC-E01: kiểm đồ, tạm tính; còn món chưa phục vụ: 409 `UNSERVED_LINES`; chưa kiểm đồ: 409 `ITEMS_NOT_CHECKED` (BR-E02) | `prebill`: phục vụ, thu ngân |
| `POST /api/sessions/{sessionId}/prebill/prints` `{lineVersion, amountDue, paid}` | UC-E01: ghi một lần in tạm tính, trả `printNo`; ghi nhật ký `PREBILL_PRINTED` (BR-E05, BR-G05); món đã đổi hoặc phiên không còn Chờ thanh toán: 409 `PREBILL_STALE`; số phải trả hoặc đã thu đổi: 409 `PREBILL_AMOUNT_CHANGED` | `prebill`: phục vụ, thu ngân |
| `GET /api/sessions/{sessionId}/write-off` | UC-F04 A3: số còn phải trả để quản ca xem trước khi duyệt thất thu, không cần kiểm đồ vì khách đã bỏ về (BR-E16); trả `{amount}` | `writeOff` |
| `POST /api/sessions/{sessionId}/write-off` `{supervisorId, pin, reason, expectedAmount}` | UC-F04 A3 / UC-E02 A9: khách bỏ về, đóng phiên thất thu (BR-E16); 401 sai PIN, 409 `TRANSFER_PENDING`, `WRITE_OFF_AMOUNT_CHANGED`, `NOTHING_TO_WRITE_OFF`, `SESSION_NOT_WRITABLE_OFF`, `UNSERVED_LINES`, `RETURN_PENDING` | `writeOff`: phục vụ, thu ngân báo; quản ca duyệt bằng PIN trong cùng yêu cầu |
| `GET`, `POST /api/tax-rates`; `GET /api/reports/revenue-by-tax` | UC-H01 | `manageTax`: chỉ quản ca |

Quản ca qua mọi quyền bằng `before()` như `AccountPolicy` (`backend/src/auth/role.policy.ts`). Phục vụ thu hộ chưa có quyền cho tới khi chốt mục 4 điểm 9 của `nhom-eh.md`.

**Service gọi sang module khác** (truyền `tx` để ghi chung giao dịch, giống `AuditService.record(entry, tx?)`):

| Module | Phương thức | Mục đích | BR |
| --- | --- | --- | --- |
| session | `getForBilling(sessionId, tx)` *(dự kiến)* → `BillingSnapshot(status, lineVersion, lines)` | Khóa hàng phiên (`FOR UPDATE`), đọc trạng thái, `lineVersion` và số lượng các dòng món | BR-E01, BR-E05 |
| session | `markPaid(sessionId, tx)` *(dự kiến)* | Phiên sang Đã thanh toán, bàn vẫn Có khách | BR-E14 |
| session | `markAwaitingPayment(sessionId, tx)`, `getUnservedLines(sessionId, tx)`, `listForCheckout()` | Yêu cầu thanh toán, dòng chưa phục vụ, danh sách phiên cho thu ngân | BR-E01 |
| catalog | `getSaleUnits(ids)` *(dự kiến)* → `SaleUnitInfo(name, bottlesPerUnit, refundPerBottle, taxGroupId)` | Quy cách két, giá hoàn mỗi chai, nhóm thuế. Chỉ đọc cho hóa đơn chưa trả xong; hóa đơn Đã thanh toán dùng dòng đã chốt (mục 8.4, #148) | BR-E04, BR-H01, BR-E15 |
| common (`ShiftModule` cài đặt) | `CurrentShift.require(staffId, tx?)` → `OpenShift` (#64); `isOpen(shiftId, tx?)` (#147); inject thẳng, không import `ShiftModule` | Kiểm đang trong ca (chưa nhận ca: 403), lấy `shiftId`; biết ca tạo chuyển khoản đã chốt chưa | BR-F01, BR-F06, BR-F09 |
| audit | `record(entry, tx)` | Nhật ký mở hóa đơn, ghi, xác nhận, hủy giao dịch | BR-G05 |
| auth | `CredentialsService.verifySupervisorPin(supervisorId, pin, action, device)` | Quản ca duyệt thất thu, giảm giá vượt P05 (UC-G04); gọi ngoài giao dịch để lần sai PIN vẫn được lưu | BR-G03, BR-E13, BR-E16 |
| session (TV2, #106) | `SessionClosingService.closeWrittenOff(sessionId, amount, tx)` | Phiên sang Đã đóng với `closeReason = WRITTEN_OFF` và khoản thất thu, bàn sang Chờ dọn | BR-E14, BR-E16 |
| common | `RealtimeGateway.notifyRole(role, event, data)` | Báo quản ca: chuyển khoản quá P08, tiền chuyển dư | BR-E09, BR-E11 |

**Service `payment` export cho module khác:** `PaymentService.getUnpaidInvoicesForSessions`, `getPendingExcess`, `getCollectedOnBehalf` theo hợp đồng nhóm F+G đã ghi (`nhom-fg-phan-tich-thiet-ke.md` mục 3.2); `getShiftLedger({ id, endedAt? })` cho chốt ca thu ngân (UC-F03): ca đã chốt thì truyền `endedAt` để sổ thu giữ đúng như lúc chốt (BR-F09, #147).

### 6.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency, tính nguyên tử | Repository; một giao dịch CSDL ở ranh giới use case (`record`, `confirmTransfer`, `openForSession`), truyền `tx` xuống repository và service khác | `prisma.$transaction(async (tx) => …)`; kiểu `DbTx` trong `prisma.service.ts` |
| Concurrency – hai thu ngân (BR-E12) | Khóa lạc quan: mọi lần ghi hóa đơn kèm phiên bản client đang xem | `claimVersion`: `UPDATE invoice SET version = version + 1 WHERE id = ? AND version = ? AND status <> 'PAID'` (Prisma `updateMany`, `count = 0` → 409 `INVOICE_CHANGED`) |
| Concurrency – gửi trùng (BR-E12) | Mã chống trùng do `PaymentPage` sinh mỗi lần ghi (UUID); gửi lại cùng mã thì trả giao dịch đã có | `findByRequestKey` trước giao dịch; hai yêu cầu đồng thời thì ràng buộc `UNIQUE(request_key)` chặn, bắt lỗi Prisma `P2002` rồi đọc lại và trả kết quả cũ |
| Concurrency – dòng món đổi (BR-E05) | So `lineVersion` của phiên với `basedOnLineVersion` của hóa đơn trong cùng giao dịch, phiên bị khóa ghi | Khác nhau: hóa đơn chưa có giao dịch thành công thì 409 `LINES_CHANGED` khi thu, tính lại khi mở; đã có giao dịch thành công thì hóa đơn giữ nguyên, các dòng chưa thuộc hóa đơn nào vào hóa đơn mới (BR-B01) |
| Tính tiền, thuế | Hàm thuần `BillingCalculator`, số nguyên đồng; thuế suất lấy theo `issuedAt` | Unit test Vitest theo V1–V8 (`billing-calculator.spec.ts`); `rate` kiểu `Decimal` đổi sang phép nhân số nguyên, làm tròn một lần |
| Security (BR-G01, BR-G08) | Policy theo vai trò ở backend; không lưu số thẻ, số tài khoản | `@Can(PaymentPolicy, 'collect')`; `Payment` chỉ có `reference` |
| Giữ số liệu đã chốt (BR-E15, BR-G09, BR-F09) | Chụp số liệu tại thời điểm chốt thay vì tính lại từ dữ liệu đang sửa được | Dòng hóa đơn lưu thành tiền, nhóm thuế, tên khi hóa đơn sang Đã thanh toán (#148); giao dịch lưu ca ghi nhận và thời điểm rời Chờ xác nhận để dựng lại sổ thu của ca đã chốt (#147) |
| Thời gian (BR-G10) | Giờ máy chủ được tiêm | `ClockService.now()` cho `paidAt`, `issuedAt`, mốc P08 |
| Thời gian thực | Cảnh báo quản ca | Kiểm P08 mỗi phút bằng `@Interval(60_000)` của `@nestjs/schedule` (`OverdueTransferJob`); đẩy qua `RealtimeGateway` |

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
- Xác nhận sau khi ca tạo đã chốt (BR-F09, #123, #147): giao dịch giữ `shiftId` của ca tạo. Lúc xác nhận, ca của người xác nhận khác ca tạo **và** ca tạo không còn Mở (`CurrentShift.isOpen`) thì ghi `settledShiftId` = ca người xác nhận: tiền tính vào ca đó và hiện là "Điều chỉnh" trong báo cáo chốt ca. Ca tạo còn Mở (quản ca hay thu ngân khác xác nhận hộ) thì vẫn tính cho ca tạo. Xác nhận hoặc đánh dấu thất bại đều ghi `resolvedAt`.
- Sổ thu của ca (`getShiftLedger`): tiền tính theo `settledShiftId ?? shiftId`. Ca đã chốt thì danh sách chuyển khoản chờ gồm cả khoản rời Chờ xác nhận sau `endedAt`, nên bản chốt cũ không đổi.

### 7.3 Tách hóa đơn (UC-E03, #34, #141)

- `InvoiceService.splitByItem` trong một giao dịch: khóa hàng phiên (`getForBilling`), phiên phải Chờ thanh toán, hết món chưa phục vụ. Phần tách = dòng của mọi hóa đơn Mở cộng dòng mới chưa thuộc hóa đơn nào, theo số tính tiền hiện tại (BR-E05). Hóa đơn Mở có giao dịch chờ xác nhận hoặc thành công thì 409 (A3).
- Client gửi các hóa đơn Mở đang xem kèm `version`; thiếu, thừa hay lệch phiên bản thì 409 `INVOICE_CHANGED`, sau đó `claimVersion` từng hóa đơn (BR-E12).
- Hàm thuần `splitByItem` (`invoice-math.ts`) kiểm mỗi đơn vị thuộc đúng một hóa đơn, phần chưa gán vào hóa đơn đầu, mỗi hóa đơn có món, dòng két có trả chai giữ nguyên cả dòng, tổng các hóa đơn bằng tổng phần tách (BR-E07). Thuế mỗi hóa đơn tính riêng theo dòng nó chứa khi sang Đã thanh toán (BR-H06), không cần thêm cột.
- Lưu: dùng lại hóa đơn Mở có sẵn theo id, lập thêm hóa đơn mới (`splitMode = BY_ITEM`), xóa hóa đơn thừa khi tách lại thành ít phần hơn hoặc gộp lại (A4, `splitMode = NONE`). Nhật ký `INVOICE_SPLIT`, `INVOICE_MERGED` (BR-G05).
- Dòng món đổi sau khi tách: `openForSession` lập lại lần lượt từng hóa đơn Mở theo id; hóa đơn đầu nhận phần mới, hóa đơn sau giữ phần của mình; hóa đơn tách không còn món và chưa có giao dịch thì xóa.
- **Mặc định đã chọn (TV4):** (1) giao dịch thất bại không chặn tách; hóa đơn có giao dịch thất bại không xóa được nên luôn được giữ lại khi gộp; (2) hóa đơn có giảm giá thì chưa cho tách (409 `INVOICE_HAS_DISCOUNT`): bỏ giảm giá rồi tách, sau đó giảm giá trên từng hóa đơn; (3) hóa đơn bị xóa chưa có giao dịch nào nên số thứ tự trong mã có thể dùng lại.
- **Chia đều (A1), theo số tiền (A2)** (#141): cùng route với `mode = EQUAL` (`count`) hoặc `BY_AMOUNT` (`amounts` của n−1 hóa đơn đầu). Hàm thuần `equalSplit` làm tròn mỗi phần xuống 1.000đ, phần dư vào hóa đơn đầu; `byAmountSplit` cho hóa đơn cuối nhận phần còn lại, phải > 0 (BR-E07). Số chốt ghi ở `invoice.assignedAmount`; mỗi hóa đơn chia giữ dòng của cả phần tách, chỉ để tính tỷ lệ thuế và khóa dòng đã thu, không hiện riêng. Số phải trả = `assignedAmount − giảm giá`. Thuế: `BillingCalculator.taxByAssigned` phân bổ số phải trả sau giảm theo tỷ lệ thành tiền các nhóm thuế của phần tách, lệch làm tròn vào nhóm lớn nhất (BR-H06).
- Sau khi chia: đã thu trên bất kỳ hóa đơn chia nào thì không tách hay gộp lại được (409 `INVOICE_HAS_PAYMENT`, giao diện ẩn nút), vì hóa đơn đã thu bao cả nhóm dòng. Khách gọi thêm thì món mới vào hóa đơn riêng; hủy hoặc miễn làm tổng đã chia giảm thì 409 `SPLIT_TOTAL_DECREASED`, thu ngân tách lại. Hủy, miễn dòng thuộc hóa đơn có chuyển khoản Chờ xác nhận cũng bị chặn (BR-E08, BR-E11).

UC-E01 (kiểm đồ, tạm tính) dùng chung `InvoiceService`, `BillingCalculator` để tính tạm tính và không ghi hóa đơn. Biểu đồ: [`uml/nhom-eh/seq_design_e01.puml`](../uml/nhom-eh/seq_design_e01.puml). Tách hóa đơn: [`uml/nhom-eh/seq_design_e03.puml`](../uml/nhom-eh/seq_design_e03.puml).

### 7.4 Đóng phiên thất thu khi khách bỏ về (UC-F04 A3, UC-E02 A9, #102)

Biểu đồ: [`uml/nhom-eh/seq_design_write_off.puml`](../uml/nhom-eh/seq_design_write_off.puml)

Chia việc giữa hai module: module `session` (TV2, #106) đóng phiên và tháo bàn (`closeWrittenOff`); module `payment` (TV4) nhận yêu cầu, kiểm PIN quản ca, tính số còn phải trả, chuyển hóa đơn sang Thất thu rồi gọi `closeWrittenOff` trong cùng giao dịch. Như vậy thất thu chỉ có một cửa vào là `POST /api/sessions/{id}/write-off`.

- Kiểm PIN quản ca (`verifySupervisorPin`) **trước** giao dịch, như duyệt hủy món: lần sai PIN vẫn được ghi nhật ký và đếm khóa tạm (BR-G03) dù thao tác gốc không chạy.
- Trong giao dịch: người báo phải đang trong ca (BR-F01); khóa hàng phiên (`getForBilling`); phiên phải Đang phục vụ hoặc Chờ thanh toán; hết món chưa phục vụ (BR-E01) và hết đồ trả chờ quầy bia (BR-E02), vì chưa chốt được số còn phải trả khi còn các dòng đó.
- Hóa đơn: hóa đơn Mở lập theo dòng món cũ thì lập lại (BR-E05); dòng chưa thuộc hóa đơn nào (phiên chưa lập hóa đơn) vào một hóa đơn mới để phần thất thu có chứng từ. Hóa đơn còn chuyển khoản Chờ xác nhận thì 409 `TRANSFER_PENDING`: phải xác nhận hoặc đánh dấu thất bại trước, vì chưa biết khách đã trả hay chưa (BR-E11).
- Khoản thất thu = Σ (số phải trả − số đã thu) của các hóa đơn Mở, Trả một phần. Bằng 0 thì 409 `NOTHING_TO_WRITE_OFF` (đóng theo luồng thường, BR-E16). Client gửi kèm số quản ca đã thấy (`expectedAmount`); khác số tính lại thì 409 `WRITE_OFF_AMOUNT_CHANGED`, cùng ý với khóa lạc quan BR-E12: quản ca chỉ duyệt đúng số mình thấy.
- Mỗi hóa đơn chưa trả xong sang `WRITTEN_OFF`, `version++`; `issuedAt` giữ null nên hóa đơn thất thu không vào báo cáo doanh thu theo nhóm thuế (chỉ tính hóa đơn Đã thanh toán, BR-H14). Thất thu là trạng thái cuối: `PaymentService` trả 409 `INVOICE_WRITTEN_OFF`, `claimVersion` không nhận hóa đơn Thất thu.
- Gọi `closeWrittenOff(sessionId, khoản thất thu, tx)`; nhật ký `SESSION_WRITTEN_OFF` ghi người báo (`actorId`), quản ca duyệt (`approverId`, BR-G04), lý do bắt buộc (BR-G05), khoản thất thu và các hóa đơn.
- **Mặc định đã chọn (TV4):** (1) phục vụ và thu ngân đều được báo (ma trận phân quyền dòng "Đóng phiên thất thu"), quản ca nhập PIN ngay trên máy đó; (2) phần đã thu của hóa đơn Trả một phần vẫn tính vào sổ thu của ca, chỉ phần còn lại là thất thu; (3) bàn giao ca (BR-F05) không coi hóa đơn Thất thu là chưa trả (#85).

### 7.5 Giảm giá (UC-E04, #141, #146)

`DiscountService` (`discount.service.ts`), route ở mục 6.2. Đặc tả mở rộng cho hóa đơn Trả một phần ở #146 (điểm 12 mục 4 `nhom-eh.md`).

- **Ngoài giao dịch:** kiểm hóa đơn còn sửa được (Mở hoặc Trả một phần, không có chuyển khoản Chờ xác nhận), quy % hoặc số tiền ra đồng (% làm tròn xuống để đúng ngưỡng không bị đòi PIN), so P05. Vượt P05 mà người thao tác không phải quản ca thì `verifySupervisorPin` (UC-G04), để lần sai PIN vẫn được lưu (BR-G03).
- **Trong giao dịch:** người thao tác đang trong ca (BR-F01); `claimVersion` (BR-E12). Hóa đơn Mở thì kiểm `lineVersion` (BR-E05), hết món chưa phục vụ và đồ trả chờ quầy; hóa đơn Trả một phần giữ dòng đã chốt (BR-E08). Tính lại số giảm, kiểm `0 < số giảm ≤ thành tiền − đã thu` (A3, không phát sinh hoàn tiền); P05 tính trên thành tiền của hóa đơn (hóa đơn chia là `assignedAmount`).
- Ghi `discountAmount`, lý do, người duyệt (BR-G04); nhật ký `INVOICE_DISCOUNTED` có số phải trả và còn phải trả trước/sau (BR-G05). Thuế tính trên thành tiền sau giảm, giảm giá phân bổ vào dòng theo tỷ lệ (BR-H05).
- **A6:** giảm đúng bằng phần còn phải trả (kể cả hóa đơn Mở giảm 100%) thì gọi chung `PaymentService.finalize`: hóa đơn sang Đã thanh toán, `issuedAt = now`, chốt dòng (#148), kiểm đóng phiên (BR-E14).
- **A4 bỏ giảm giá:** cùng điều kiện sửa được, số phải trả tăng lại; nhật ký `INVOICE_DISCOUNT_REMOVED`.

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
| Mở | Tách theo món, chia đều, theo số tiền (UC-E03) | Không có giao dịch chờ xác nhận, thành công; không có giảm giá | Chia dòng hóa đơn (theo món) hoặc chốt `assignedAmount` (chia đều, theo số tiền); lập thêm hóa đơn Mở, `splitMode = BY_ITEM / EQUAL / BY_AMOUNT` | Mở (n hóa đơn) | BR-E07, BR-H06 |
| Mở (đã tách) | Gộp lại (UC-E03 A4) | Như trên; chưa thu trên hóa đơn chia nào | Dồn dòng về một hóa đơn, xóa hóa đơn thừa, `splitMode = NONE` | Mở | BR-E07 |
| Mở | Giao dịch thành công | Σ phân bổ < số phải trả | `version++` | Trả một phần | BR-E08, BR-E09 |
| Mở, Trả một phần | Giao dịch thành công | Σ phân bổ = số phải trả | `issuedAt = now` (chốt thuế suất theo ngày này); chốt thành tiền, nhóm thuế, tên từng dòng (#148) | Đã thanh toán | BR-E09, BR-H02, BR-H03, BR-E15 |
| Mở, Trả một phần | Giảm giá / bỏ giảm giá (UC-E04) | Không có chuyển khoản Chờ xác nhận; số giảm ≤ còn phải trả; vượt P05 có quản ca duyệt | Ghi số giảm, lý do, người duyệt; tính lại số phải trả, `version++` | Giữ trạng thái | BR-E13, BR-E08, BR-E11 |
| Mở, Trả một phần | Giảm giá (UC-E04 A6) | Số giảm = còn phải trả | Như khi nhận giao dịch thành công cuối | Đã thanh toán | BR-E13, BR-E14, BR-H02 |
| Trả một phần | Giao dịch thành công | Σ phân bổ < số phải trả | `version++` | Trả một phần | BR-E09 |
| Trả một phần | Dòng món đổi (khách gọi thêm) | Đã có giao dịch thành công | Giữ nguyên dòng món, thu tiếp số còn phải trả; lập hóa đơn mới (Mở) cho các dòng chưa thuộc hóa đơn nào, không trả 409 | Trả một phần | BR-B01, BR-E08 (#67) |
| Mở, Trả một phần | Đóng phiên thất thu (khách bỏ về) | Quản ca duyệt bằng PIN, không còn chuyển khoản Chờ xác nhận | Số còn phải trả thành khoản thất thu ghi ở phiên, `version++`; ghi nhật ký (mục 7.4) | Thất thu (`WRITTEN_OFF`) * | BR-E16, BR-G04 |
| Đã thanh toán | (mọi thao tác sửa) | Bị chặn | Gọi thêm thì lập hóa đơn mới | Đã thanh toán | BR-E15, BR-B01 |

\* `WRITTEN_OFF` có trong enum `InvoiceStatus` từ migration `20261210120000_session_write_off`. Thất thu là trạng thái cuối, không nhận giao dịch mới (409 `INVOICE_WRITTEN_OFF`); chốt ở #63 (BR-E16).

### 8.3 Biểu đồ trạng thái Giao dịch thanh toán

Biểu đồ: [`uml/nhom-eh/state_payment.puml`](../uml/nhom-eh/state_payment.puml)

Tiền mặt, thẻ vào thẳng Thành công với phần phân bổ `min(khách đưa, còn phải trả)` và tiền thối `max(0, khách đưa − còn phải trả)`, nên thu được một phần (BR-E08, BR-E09); chuyển khoản qua Chờ xác nhận (BR-E11). Phần dư là trạng thái con của Thành công: Không dư, Chờ hoàn, Đã hoàn (`ExcessStatus`, BR-E09).

### 8.4 Ánh xạ CSDL

Các bảng của module đã có trong migration `20261205120000_domain_model` và `20261206170000_invoice_payment_keys` (#59); lược đồ ở `docs/05-co-so-du-lieu.md` mục 3. Thiết kế không cần thêm bảng (mục 9, điểm 1): thuế từng nhóm của hóa đơn đã thanh toán tính từ dòng hóa đơn, `invoice.issued_at` và `tax_rate`; báo cáo doanh thu theo nhóm thuế (UC-H01 A4, BR-H14) cũng tính theo cách này.

Cột thêm sau audit 14/12:

| Migration | Cột | Mục đích |
| --- | --- | --- |
| `20261217140000_payment_settled_shift` (#147) | `payment.settled_shift_id` (khóa ngoại `shift`, null = ca tạo), `payment.resolved_at` | Chuyển khoản xác nhận sau khi ca tạo đã chốt tính vào ca người xác nhận; dựng lại danh sách chờ như lúc chốt (BR-F09, #123) |
| `20261217130000_invoice_line_snapshot` (#148) | `invoice_line.amount`, `tax_group_id` (không khóa ngoại sang bảng của module danh mục), `name` | Chốt khi hóa đơn sang Đã thanh toán; sửa giá hoàn vỏ, nhóm thuế, tên đơn vị bán sau đó không đổi hóa đơn đã thu và báo cáo thuế (BR-E15, BR-G09, #120). Hóa đơn đã trả trước migration để null, tính lại như cũ |

Giới hạn: danh mục sửa giữa lúc gọi món và lúc thu thì hóa đơn vẫn theo danh mục mới; muốn đủ BR-G09 thì chốt giá hoàn và nhóm thuế trên dòng món lúc gọi (module session).

## 9. Điểm cần chốt (thiết kế)

Đề xuất, chưa tự đặt thành quy định; cần người phụ trách xác nhận.

1. ~~**Lưu thuế đã chốt**~~ **Đã chốt** (TV1, review `feature/thanh-toan`): không cần bảng `invoice_tax`. Thuế suất mới chỉ được bắt đầu từ ngày mai (UC-H01 bước 3, BR-H13), mức đã có hiệu lực không sửa được (A2), nên thuế tính lại từ `issued_at` + `tax_rate` không đổi theo thời gian. Cách làm tròn cố định trong `BillingCalculator` và có unit test (V1–V3).
2. **`ReturnRequest`** (TV5, TV3): UC-E01 A4, A5 cần lưu yêu cầu trả đồ chờ quầy bia xác nhận; chưa có trong schema.
3. **Hợp đồng service** (TV2, TV3): `SessionService.getForBilling`, `markPaid`; `CatalogService.getSaleUnits`; `RealtimeGateway.notifyRole`. Tên và kiểu theo 6.2.
4. ~~**Phụ thuộc vòng `payment` ↔ `shift`**~~ **Đã chốt** (TV1, #64): `payment` không import `ShiftModule`; kiểm BR-F01 và lấy `shiftId` qua lớp trừu tượng `CurrentShift` trong `common`, `ShiftModule` cung cấp bản cài đặt toàn cục. Không dùng guard, không dùng `forwardRef`; chiều phụ thuộc vẫn một chiều `shift ..> payment` như `kien-truc-goi.puml`. Đã sửa 5, 6.1, 6.2, 7.1 và các biểu đồ thiết kế theo.
5. **Mã lỗi** (TV1): đã chốt 403 khi chưa nhận ca; 409 dành cho xung đột dữ liệu (khóa lạc quan BR-E12, trùng `requestKey`, hóa đơn cũ BR-E05). Còn đề xuất: thân lỗi 409 mang mã `INVOICE_CHANGED`, `LINES_CHANGED` để giao diện phân biệt cách xử lý.

## 10. Cài đặt và kiểm thử (việc 10, #25, #31)

Theo mục 6 của mẫu Đăng nhập. Module `payment` của backend NestJS và trang thu ngân của frontend React; chạy cả hệ thống bằng `docker compose up -d --build` (CLAUDE.md, mục Lệnh).

### 10.1 Cấu trúc mã

```
backend/src/payment/
├─ payment.controller.ts        «control» REST: hóa đơn, giao dịch, tách/gộp, tạm tính (mục 6.2)
├─ tax-rate.controller.ts       «control» UC-H01; report.controller.ts: doanh thu theo nhóm thuế (A4)
├─ checkout.service.ts          UC-E01 bước 1–3: yêu cầu thanh toán, danh sách bàn cho thu ngân
├─ write-off.service.ts         UC-F04 A3 / UC-E02 A9: khách bỏ về, hóa đơn Thất thu, đóng phiên (BR-E16)
├─ discount.service.ts          UC-E04 giảm giá, bỏ giảm giá, duyệt vượt P05 (BR-E13)
├─ invoice.service.ts           UC-E01 tạm tính, UC-E02 lập/mở hóa đơn, UC-E03 tách/gộp, chốt dòng khi Đã thanh toán
├─ payment.service.ts           UC-E02 ghi giao dịch, xác nhận/thất bại chuyển khoản, mã VietQR, chốt thuế, sổ thu của ca
├─ tax-rate.service.ts          UC-H01 thêm thuế suất có ngày hiệu lực
├─ billing-calculator.ts        hàm thuần: thành tiền, số phải trả, phân bổ giảm giá, thuế, phân bổ giao dịch
├─ invoice-math.ts              hàm thuần: dòng hóa đơn ↔ dòng món, tách theo món, chia đều, theo số tiền, dòng đã chốt (BR-E07)
├─ tax-schedule.ts              hàm thuần: lập bảng hiệu lực thuế suất (BR-H13)
├─ invoice-billed-line.guard.ts BR-E08 cho session (UC-C02), cung cấp qua billed-line.module.ts
├─ overdue-transfer.job.ts      mỗi phút báo quản ca chuyển khoản chờ quá P08 (BR-E11)
├─ ports.ts                     hợp đồng với session, catalog, realtime (mục 6.2)
├─ *.repository.ts              Prisma: invoice, invoice_line, payment, tax_rate
└─ *.spec.ts                    unit test (Vitest)
frontend/src/
├─ PaymentPage.tsx              «boundary» PaymentForm, InvoicePrinter, WriteOffForm: danh sách bàn, tạm tính, hóa đơn, thu tiền, in, thất thu
├─ SplitBill.tsx, split-bill.ts «boundary» tách hóa đơn theo món, chia đều, theo số tiền, gộp lại
└─ Returns.tsx                  ReturnEntryPanel kiểm đồ (TV5), gắn vào PaymentPage
```

### 10.2 Đoạn mã then chốt

Tính toán đặt trong hàm thuần (`BillingCalculator`, `invoice-math`) để kiểm thử không cần CSDL; service chỉ điều phối giao dịch, khóa và nhật ký (mục 8.1).

```ts
// BillingCalculator – BR-E09: phần phân bổ không vượt còn phải trả, phần dư tách riêng
allocate(received: number, remaining: number): Allocation {
  const allocated = Math.min(received, remaining);
  return { allocated, excess: received - allocated };
}

// PaymentService.recordTx – BR-E12: khóa lạc quan, người thứ hai bị chặn, không ghi trùng
if (!(await this.invoices.claimVersion(inv.id, input.invoiceVersion, tx)))
  throw conflict('INVOICE_CHANGED', 'Hóa đơn vừa được thu ngân khác cập nhật, tải lại hóa đơn');
// BR-E05: hóa đơn chưa có giao dịch thành công mà dòng món đổi thì phải mở lại để tính lại
if (inv.status === 'OPEN' && inv.basedOnLineVersion !== snap.lineVersion)
  throw conflict('LINES_CHANGED', 'Dòng món của phiên vừa thay đổi, mở lại hóa đơn để tính lại');
```

### 10.3 Luồng trên giao diện

1. Phục vụ hoặc thu ngân chọn bàn → **Yêu cầu thanh toán**: phiên sang Chờ thanh toán; còn món chưa phục vụ thì liệt kê (A1).
2. **Kiểm đồ với khách**: phục vụ đọc mọi món cho khách xác nhận; có chai/lon trả thì nhập số, gửi quầy bia xác nhận số thực nhận; không có thì bấm "Đã kiểm đồ". Phục vụ kiểm xong thì màn thu ngân tự sang tạm tính; thu ngân kiểm hộ thì quản ca nhập PIN (BR-E02).
3. **Tạm tính**: màn hình hiện thuế tham khảo, bản in ghi "PHIẾU TẠM TÍNH – CHƯA THANH TOÁN" và câu "Giá đã gồm thuế GTGT"; khách gọi thêm thì phiếu hết hiệu lực.
4. Thu ngân bấm **Thanh toán**: lập hóa đơn. Có thể **Tách hóa đơn** theo món (nhập số lượng cho hóa đơn 2..n), chia đều (nhập số phần) hoặc theo số tiền, hoặc **Gộp lại** khi chưa thu hóa đơn chia nào. **Giảm giá** theo % hoặc số tiền, nhập lý do; vượt hạn mức thì chọn quản ca và nhập PIN.
5. Mỗi hóa đơn: tiền mặt (tiền thối, màn hình và bản in ghi "Tiền thừa trả khách"), chuyển khoản (Chờ xác nhận → "Đã nhận tiền" hoặc "Khách đổi cách trả"), hoặc thu một phần rồi đổi phương thức (hỗn hợp). Đủ tiền thì in hóa đơn; trả đủ mọi hóa đơn thì phiên Đã thanh toán, bàn vẫn Có khách.
6. Khách bỏ về: **Khách bỏ về không trả…** → nhập lý do, quản ca chọn tên và nhập PIN → hóa đơn chưa trả sang Thất thu, phiên đóng, bàn sang Chờ dọn (BR-E16).

### 10.4 Kết quả kiểm thử

Unit test `npm test` trong `backend`: 112 test của `src/payment` đạt, toàn backend 405/405 (13/12/2026), cùng test trả đồ, BR-E08 ở module session. Bảng theo luồng; kết quả theo kịch bản nghiệm thu ở `docs/06-kiem-thu.md` (#37).

**Chạy trên CSDL thật (13/12/2026).** PostgreSQL 17, `prisma migrate deploy` và `prisma db seed` trên CSDL trống, backend `npm run start`; `npm run test:e2e` đạt 3/3. Kịch bản 23 chạy qua HTTP bằng `backend/test/kich-ban/kb23.mjs` (4 vai đăng nhập riêng), 19/19 bước đạt:

| Bước | Thao tác | Kết quả |
| --- | --- | --- |
| 1–4 | Nhận ca 4 vai; mở phiên A02 (2 khách); gọi 5 bia chai, 2 Coca; quầy bia làm, phục vụ mang ra | Đạt |
| 5–6 | Yêu cầu thanh toán, lập hóa đơn `HD2N1` 130.000đ; khách trả tiền mặt 50.000đ | Trả một phần, còn 80.000đ |
| 7 | Chuyển khoản 80.000đ, nội dung `HD2N1` | Chờ xác nhận, chưa tính vào đã thu (BR-E11) |
| 8 | Báo khách bỏ về khi chuyển khoản còn chờ | 409 `TRANSFER_PENDING` |
| 9 | Chuyển khoản không về, đánh dấu Thất bại | Thất bại (UC-E02 A1.4) |
| 10–12 | Sai PIN; số duyệt 90.000đ khác số còn phải trả; quầy bia báo thất thu | 401 (nhật ký `SUPERVISOR_PIN_FAILED`); 409 `WRITE_OFF_AMOUNT_CHANGED`; 403 (BR-G01) |
| 13 | Thu ngân báo, quản ca nhập PIN duyệt 80.000đ | 200: phiên `CLOSED`, `close_reason = WRITTEN_OFF`, `written_off_amount = 80000` |
| 14–16 | Xem hóa đơn; thu thêm tiền; gửi lại yêu cầu thất thu | `WRITTEN_OFF`, giữ 50.000đ đã thu; 409 `INVOICE_WRITTEN_OFF`; 409 `SESSION_NOT_WRITABLE_OFF` |
| 17–18 | Danh sách thu ngân; xem trước chốt ca thu ngân | Phiên không còn; sổ thu ca có 50.000đ tiền mặt, không có chuyển khoản chờ |
| 19 | Phục vụ xác nhận đã dọn bàn A02 | Bàn từ Chờ dọn về Trống |

Nhật ký `SESSION_WRITTEN_OFF` có `actor_id` là thu ngân, `approver_id` là quản ca và lý do đã nhập (BR-G04, BR-G05).

Kịch bản 18 (kiểm đồ trước khi tính tiền) chạy cùng cách bằng `backend/test/kich-ban/kb18.mjs` (5 vai, bàn A04), 24/24 bước đạt: còn món chưa phục vụ thì 409 `UNSERVED_LINES` cho tới khi hủy món; chưa kiểm đồ thì 409 `ITEMS_NOT_CHECKED`; kiểm đồ có mọi món, chỉ két (nhập theo chai) và lon trả được; thu ngân kiểm hộ cần PIN quản ca; đồ trả chờ quầy bia thì 409 `RETURN_PENDING`; quầy nhận 5 chai và 1 lon (ghi 2) → tạm tính 380.000đ; gọi thêm 2 trà đá → phiên về Đang phục vụ, `line_version` tăng, tạm tính mới 390.000đ bằng hóa đơn lập ra (BR-E01–E05).

| Luồng | Nội dung kiểm | File test |
| --- | --- | --- |
| UC-E01 chính, A1 | Yêu cầu thanh toán, nhật ký một lần; còn món chưa phục vụ → 409 | `payment.services.spec.ts` |
| UC-E01 A5 | Còn đồ trả chờ quầy bia → 409 `RETURN_PENDING` | `payment.services.spec.ts` |
| BR-E03, BR-E04 | V4 trả chai lẻ, V5 két trừ giá hoàn mỗi chai | `billing-calculator.spec.ts` |
| BR-H02, BR-H03, BR-H05 | V1, V2 thuế theo ngày; V3 phân bổ giảm giá, phần lệch làm tròn | `billing-calculator.spec.ts` |
| UC-E02 chính, A3 | Tiền mặt đủ, thối, chốt thuế; thiếu → Trả một phần | `payment.services.spec.ts` |
| UC-E02 A1, A4 | V7 hỗn hợp; chuyển khoản chờ chưa tính; V8 chuyển dư Chờ hoàn; đổi phương thức → Thất bại; quá P08 báo quản ca | `payment.services.spec.ts`, `overdue-transfer.job.spec.ts` |
| UC-E02 A6, A7 | Hai thu ngân → 409 `INVOICE_CHANGED`; gửi lại cùng mã không ghi trùng; dòng món đổi → 409 `LINES_CHANGED` | `payment.services.spec.ts` |
| BR-B01, BR-E14, BR-E15 | Gọi thêm sau trả một phần hoặc đã trả: hóa đơn mới, hóa đơn cũ giữ nguyên | `payment.services.spec.ts` |
| UC-E03 | Tách theo món, phần chưa gán vào hóa đơn đầu, két giữ nguyên dòng, thuế riêng; A3 chặn; A4 gộp lại; lập lại khi món đổi | `invoice-math.spec.ts`, `payment.services.spec.ts` |
| UC-E03 A1, A2 (#141) | Chia đều làm tròn xuống 1.000đ, theo số tiền; thuế theo tỷ lệ nhóm; chặn gộp/tách khi đã thu; tổng đã chia giảm → 409 | `invoice-math.spec.ts`, `billing-calculator.spec.ts`, `payment.services.spec.ts` |
| UC-E04 (#141) | Trong P05 tự áp, vượt P05 cần PIN, % làm tròn xuống; hóa đơn Trả một phần; giảm hết phần còn lại → Đã thanh toán; bỏ giảm giá | `payment.services.spec.ts` |
| BR-F09 (#147) | Ca đã chốt, ca khác xác nhận chuyển khoản: bản chốt cũ không đổi, ca sau ghi điều chỉnh; ca tạo còn Mở thì tính cho ca tạo | `payment.services.spec.ts` |
| BR-E15, BR-G09 (#148) | Sửa giá hoàn, nhóm thuế, tên sau khi thu: hóa đơn đã thu và báo cáo thuế không đổi | `payment.services.spec.ts` |
| UC-H01 | Bảng hiệu lực thuế suất, 2 ví dụ đặc tả; doanh thu theo nhóm thuế | `tax-schedule.spec.ts`, `revenue-report.spec.ts` |
| UC-F04 A3, BR-E16 | Thất thu sau trả một phần; phiên chưa lập hóa đơn; hóa đơn tách đã trả giữ nguyên; lập lại khi món đổi; số duyệt lệch, chuyển khoản chờ, sai PIN, không còn phải trả → chặn, không ghi; hóa đơn Thất thu không nhận giao dịch | `payment.services.spec.ts` |
| BR-G01 | Quyền theo 5 vai trò | `payment.policy.spec.ts` |
| BR-E08 | Dòng đã thu tiền không hủy, miễn tiền được | `invoice-billed-line.guard.spec.ts` |

### 10.5 Phạm vi và giới hạn

- **Đã cài:** Bắt buộc của nhóm E+H (UC-E01, UC-E02 tiền mặt và chuyển khoản, A9 khách bỏ về qua UC-F04 A3, UC-H01); Nên có: thanh toán một phần, hỗn hợp, tách hóa đơn theo món, chia đều, theo số tiền (UC-E03, #141), giảm giá có quản ca duyệt (UC-E04, #141), mã VietQR chuyển khoản với tài khoản thử theo P20 (#116).
- **Sửa sau audit 14/12:** kiểm ca khi lập, tách, gộp hóa đơn và xác nhận chuyển khoản (BR-F01, #127); bản chốt ca không đổi khi xác nhận chuyển khoản sau (BR-F09, #147); hóa đơn đã thu không đổi khi sửa danh mục (BR-E15, #148).
- **Chưa cài:** mã VietQR chưa quét thử bằng ứng dụng ngân hàng thật (P20 đang là tài khoản thử).
- **Mở rộng, chỉ đặc tả:** điều chỉnh, hoàn tiền sau thanh toán (UC-E05), đặt cọc (BR-E10), hóa đơn điện tử.
- Kiểm thử chủ yếu ở mức unit test với CSDL giả lập trong bộ nhớ; trên CSDL thật mới chạy e2e đăng nhập và kịch bản 18, 23 qua API. Các kịch bản còn lại của nhóm (kịch bản 20 chia đều chạy lại sau khi #141 vào main) và giao diện thu ngân cần chạy lại bằng `docker compose` theo `docs/06-kiem-thu.md`.
- Trạng thái phần chuyển khoản dư (Chờ hoàn, Đã hoàn) vẫn đọc theo hiện tại: đánh dấu đã hoàn sau khi chốt ca thì bản chốt cũ đổi dòng này.
- Thất thu: chưa chặn được trường hợp hiếm thu tiền và hủy, miễn hoặc chuyển món mang nhầm cùng lúc trên một bàn, do thứ tự khóa phiên và dòng món khác nhau giữa các module (#108).

