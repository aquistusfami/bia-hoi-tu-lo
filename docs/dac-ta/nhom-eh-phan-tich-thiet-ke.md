## 5. Phân tích use case UC-E01, UC-E02

Theo mục 2 của mẫu Đăng nhập: một lớp biên cho mỗi cặp tác     nhân/use case, một lớp điều khiển cho mỗi use case, lớp thực thể lấy từ danh từ in đậm trong luồng sự kiện. Tên lớp thực thể theo mô hình miền (`docs/uml/mo-hinh-mien.md`).

### 5.1 Tìm lớp phân tích

**UC-E01 Kiểm đồ, lập tạm tính**

| Stereotype | Lớp | Lý do |
| --- | --- | --- |
| «boundary» | CheckoutForm | Màn hình phiên của phục vụ, thu  ngân: yêu cầu thanh toán, nhập đồ trả, xem/in phiếu tạm tính |  
| «boundary» | ReturnConfirmScreen | Màn hình quầy bia: nhận yêu cầu, xác nhận số đồ trả thực nhận |
| «control» | PreBillController | Điều phối kiểm đồ và lập tạm  tính |
| «entity» | ServiceSession (Phiên phục vụ) | Trạng thái phiên |
| «entity» | OrderLine (Dòng món) | Các số lượng, đơn giá chốt; số lượng tính tiền, thành tiền |
| «entity» | SaleUnit (Đơn vị bán) | Số chai mỗi đơn vị, giá   hoàn mỗi chai của két |
| «entity» | ReturnRequest (Yêu cầu trả đồ) * | Số đồ trả nhân viên ghi, số quầy xác nhận, người ghi, người xác nhận |
| «entity» | Invoice (Hóa đơn) | Giảm giá, số đã thu nếu phiên đã có hóa đơn Mở |
| «entity» | TaxRate (Thuế suất) | Thuế suất theo nhóm, thời hạn hiệu lực (thuế tham khảo) |

**UC-E02 Thanh toán**

| Stereotype | Lớp | Lý do |
| --- | --- | --- |
| «boundary» | PaymentForm | Màn hình thu ngân: hóa đơn, còn   phải trả, phương thức, tiền đưa, mã QR, xác nhận tiền về |      
| «boundary» | InvoicePrinter | Giao tiếp máy in hóa đơn |      
| «boundary» | ManagerAlert | Báo quản ca: chuyển khoản quá P08, tiền chuyển dư cần hoàn |
| «control» | PaymentController | Điều phối thanh toán |        
| «entity» | ServiceSession | Trạng thái phiên |
| «entity» | Invoice | Trạng thái, phiên bản, số phải trả, số đã thu, thuế chốt |
| «entity» | InvoiceLine (Dòng hóa đơn) | Phần số lượng của dòng món thuộc hóa đơn |
| «entity» | OrderLine | Thành tiền của dòng món |
| «entity» | Payment (Giao dịch thanh toán) | Phương thức, số  thực nhận, phần phân bổ, phần dư, trạng thái |
| «entity» | Shift (Ca làm việc) | Ca đang mở của người thu    (BR-F01, BR-F06) |
| «entity» | TaxRate | Thuế suất tại thời điểm lập hóa đơn     (BR-H02) |

\* `ReturnRequest` chưa có trong mô hình miền; cần vì có trạng thái chờ quầy bia xác nhận giữa hai tác nhân (UC-E01 A5). Phiếu tạm tính không thành lớp thực thể (mục 4, điểm 1).

### 5.2 Biểu đồ tuần tự luồng chính (mức phân tích)

Thông báo viết dạng mô tả (bắt đầu bằng //), chưa có kiểu dữ   liệu.

- UC-E01: [`uml/nhom-eh/seq_analysis_e01.puml`](../uml/nhom-eh/seq_analysis_e01.puml). Luồng A1 (còn món chưa phục vụ): sau   thông báo 4 có dòng chưa phục vụ, PreBillController trả danh   sách đó cho CheckoutForm và dừng, chưa lập tạm tính.
- UC-E02 (tiền mặt): [`uml/nhom-eh/seq_analysis_e02.puml`](../uml/nhom-eh/seq_analysis_e02.puml). Luồng A6 (hai thu ngân): ở thông báo 14 phiên bản đã đổi, PaymentController từ chối, không tạo giao dịch, PaymentForm tải lại hóa đơn.
- UC-E02 A1 (chuyển khoản): [`uml/nhom-eh/seq_analysis_e02_a1.puml`](../uml/nhom-eh/seq_analysis_e02_a1.puml).

### 5.3 Trách nhiệm của lớp

Nguyên tắc "dữ liệu đi cùng chức năng": tính thành tiền đặt ở  OrderLine vì nó giữ số lượng và đơn giá; kiểm tra phiên bản, ghi phân bổ, chốt thuế đặt ở Invoice vì nó giữ phiên bản, dòng 
hóa đơn và giảm giá; tách phần phân bổ và phần dư đặt ở Payment vì nó giữ số thực nhận.

| Lớp | Trách nhiệm |
| --- | --- |
| «boundary» CheckoutForm | nhận yêu cầu thanh toán, nhập đồ   trả, hiển thị danh sách kiểm đồ và phiếu tạm tính |
| «boundary» ReturnConfirmScreen | hiện yêu cầu trả, nhận số   quầy bia thực nhận |
| «boundary» PaymentForm | hiện hóa đơn, nhận phương thức và   tiền đưa, kiểm tra đủ tiền, tính tiền thối, hiện mã QR, nhận xác nhận tiền về |
| «boundary» InvoicePrinter | in hóa đơn |
| «boundary» ManagerAlert | đưa cảnh báo tới quản ca |
| «control» PreBillController | chuyển phiên sang Chờ thanh    toán, điều phối kiểm đồ, gửi và nhận xác nhận đồ trả, lập tạm  tính |
| «control» PaymentController | lập hoặc mở hóa đơn, ghi giao  dịch, xác nhận chuyển khoản, kiểm tra chuyển khoản quá P08 |    
| «entity» ServiceSession | cho biết trạng thái, chuyển Chờ    thanh toán / Đã thanh toán |
| «entity» OrderLine | kiểm tra số trả hợp lệ, cộng số đã trả, tính số lượng tính tiền và thành tiền |
| «entity» SaleUnit | cho biết loại được trả, số chai mỗi đơn  vị, giá hoàn mỗi chai |
| «entity» ReturnRequest | lưu số ghi, số xác nhận, người ghi, người xác nhận |
| «entity» Invoice | tính số phải trả, kiểm tra phiên bản, ghi phần phân bổ, chuyển trạng thái, chốt thuế từng nhóm |
| «entity» InvoiceLine | lưu phần số lượng của dòng món, cho   biết thành tiền |
| «entity» Payment | lưu giao dịch, xác nhận, tách phần phân bổ và phần dư, đánh dấu thất bại |
| «entity» Shift | cho biết ca đang mở của nhân viên |
| «entity» TaxRate | cho biết mức áp dụng tại một thời điểm |   

### 5.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ:
[`uml/nhom-eh/vopc_e01.puml`](../uml/nhom-eh/vopc_e01.puml),    
[`uml/nhom-eh/vopc_e02.puml`](../uml/nhom-eh/vopc_e02.puml)     

| Lớp | Persistency | Security | Concurrency | Thời gian thực | 
| --- | --- | --- | --- | --- |
| ServiceSession | Có | Có (kiểm quyền theo vai trò, BR-G01) | Có | – |
| OrderLine | Có | Có | Có | – |
| ReturnRequest | Có | Có (chỉ quầy bia, quản ca xác nhận) | – | Có (đẩy tới quầy bia) |
| Invoice | Có | Có | Có (khóa lạc quan, BR-E12) | – |
| Payment | Có | Có (không lưu số thẻ, tài khoản, BR-G08) | Có (mã chống trùng, BR-E12) | Có (báo quá P08, tiền dư) |
| Shift | Có | Có | – | – |
| TaxRate | Có | Có (chỉ quản ca sửa, BR-H13) | – | – |

Ghi giao dịch, ghi phần phân bổ, chuyển trạng thái hóa đơn và  phiên (UC-E02, thông báo 13–21) thực hiện trong một giao dịch  CSDL.