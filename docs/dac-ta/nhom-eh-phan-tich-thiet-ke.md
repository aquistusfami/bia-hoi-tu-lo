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
3. **Trước khi thu:** trong cùng giao dịch CSDL ghi thanh toán, PaymentController đọc phiên với khóa ghi và so `lineVersion` với `basedOnLineVersion` (thông báo 16; chuyển khoản: A1 thông báo 4 khi tạo, 12 khi xác nhận). Khác nhau thì không tạo giao dịch, tính lại dòng hóa đơn và số phải trả (tăng `Invoice.version`), PaymentForm hiện số mới để thu ngân xác nhận lại (UC-E02 A7).
4. Module Phiên & order tăng `lineVersion` trong cùng giao dịch CSDL với thay đổi dòng món; module Thanh toán chỉ đọc qua service của module Phiên & order.

\* `ServiceSession.lineVersion` đã có trong schema (`service_session.line_version`, #56), chỉ mô hình miền chưa có. `Invoice.basedOnLineVersion` và `Payment.requestKey` (mục 4, điểm 1 và 8 của `nhom-eh.md`) đã thêm, đều bắt buộc (PR `feature/csdl-thanh-toan`, migration `20261206170000_invoice_payment_keys`, chờ merge); code thanh toán phải ghi `basedOnLineVersion` khi lập hoặc tính lại hóa đơn và `requestKey` khi tạo giao dịch. `requestKey` là mã chống trùng yêu cầu ghi giao dịch do PaymentForm sinh (unique, gửi lại cùng mã không tạo giao dịch thứ hai); khác `Payment.reference` là mã tham chiếu giao dịch ngân hàng của chuyển khoản. `ReturnRequest` cũng là đề xuất (5.1), chưa phải thay đổi mô hình đã chốt.

#### Cơ chế lấy ca của người thu (BR-F01, BR-F06, #22)

Lớp thực thể `Shift` thuộc module Ca & đối soát. Module Thanh toán không đọc bảng `shift`, mà lấy ca qua service được export (`ShiftModule` export `ShiftService`):

1. **Kiểm điều kiện ca (BR-F01):** trước khi ghi giao dịch, PaymentController gọi `ShiftService.getCurrentShift(staffId)` với `staffId` là người thu (UC-E02 thông báo 17; chuyển khoản: A1 thông báo 5). Kết quả `null` (chưa nhận ca hoặc ca đã đóng) thì từ chối, không tạo giao dịch.
2. **Gắn ca vào giao dịch (BR-F06):** `Payment.shiftId` = id ca trả về, để chốt ca thu ngân cộng số thực nhận theo từng phương thức.
3. Thông báo 17 nằm trong giao dịch CSDL ghi thanh toán (thông báo 14–23), nên lời gọi lấy ca cần chạy trong cùng giao dịch đó. Đề xuất thêm tham số `tx` tùy chọn: `getCurrentShift(staffId, tx?)`, giống `AuditService.record(entry, tx?)` (đã góp ý ở PR nhận ca, issue #22).
