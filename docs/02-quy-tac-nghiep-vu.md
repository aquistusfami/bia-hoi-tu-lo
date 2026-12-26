# Quy tắc nghiệp vụ (Business Rules)

Bộ quy tắc hệ thống phải tuân theo, chia theo nhóm A–F của danh mục nghiệp vụ, thêm nhóm G cho phân quyền và hệ thống, nhóm H cho thuế và hóa đơn. Mỗi quy tắc có mã để truy vết tới đặc tả nghiệp vụ, biểu đồ và kiểm thử.

## Quy ước và tham số

**Mã quy tắc:** BR-<nhóm><số>, ví dụ BR-E05. Cột **NV** ghi nghiệp vụ áp dụng. Cột **Loại** gồm:

- **Ràng buộc:** điều kiện phải đúng, hệ thống chặn nếu vi phạm.
- **Tính toán:** công thức suy ra giá trị.
- **Phê duyệt:** cần người có thẩm quyền xác nhận.
- **Kích hoạt:** khi sự kiện xảy ra thì hệ thống tự làm việc gì đó.

**Tham số chính sách của quán:** lưu trong bảng cấu hình, quản lý sửa được, quy tắc tham chiếu theo mã P. Giá trị dưới đây là mặc định đề xuất, nhóm sửa nếu cần.

| Mã | Tham số | Mặc định |
| --- | --- | --- |
| P01 | Thời gian giữ bàn khi khách đặt đến muộn | 20 phút |
| P02 | Thời lượng mặc định một lượt đặt bàn (dùng để kiểm tra trùng giờ) | 240 phút |
| P03 | Khoảng đệm giữa hai lượt đặt trên cùng bàn | 30 phút |
| P04 | Thời điểm bàn đã đặt không nhận khách vãng lai | 60 phút trước giờ đặt |
| P05 | Giảm giá thu ngân được tự áp | ≤ 5% hóa đơn và ≤ 50.000đ |
| P06 | Thời gian chờ món trước khi cảnh báo chậm | 15 phút |
| P07 | Chính sách trả đồ | Chai/lon còn nguyên nắp và hàng đóng gói chưa bóc (lạc gói, khăn lạnh); bia hơi đã rót và món đã chế biến không trả |
| P08 | Thời gian chờ xác nhận chuyển khoản trước khi báo quản ca | 5 phút |
| P09 | Chênh lệch tiền cuối ca phải lập biên bản | > 50.000đ |
| P10 | Tự khóa thiết bị khi không thao tác | 5 phút |
| P11 | Nhập sai PIN | 5 lần → khóa tài khoản 15 phút |
| P12 | Thời hạn lưu số điện thoại của lượt đặt bàn | 90 ngày |

## A – Đặt bàn và đón khách

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-A01 | Một lượt đặt phải có tên người đặt, số điện thoại, số khách, giờ đến; ghi chú là tùy chọn. | NV18 | Ràng buộc |
| BR-A02 | Một lượt đặt giữ 1 hoặc nhiều bàn; tổng sức chứa các bàn giữ phải ≥ số khách. | NV18, NV19 | Ràng buộc |
| BR-A03 | Không giữ cùng một bàn cho hai lượt đặt có khung giờ chồng nhau. Khung giờ = [giờ đến, giờ đến + P02 + P03). | NV18, NV19 | Ràng buộc |
| BR-A04 | Lịch đặt không đổi trạng thái hiện tại của bàn. Từ P04 trước giờ đặt, bàn trống được giữ cho khách đặt và không xếp cho khách vãng lai. | NV02, NV18 | Ràng buộc |
| BR-A05 | Đổi giờ hoặc số khách thì kiểm tra lại BR-A02 và BR-A03; không đạt thì đề xuất bàn hoặc giờ khác. | NV19 | Ràng buộc |
| BR-A06 | Hủy đặt thì lượt đặt sang "Đã hủy" và các bàn giữ được giải phóng ngay; không xóa bản ghi. | NV19 | Kích hoạt |
| BR-A07 | Quá giờ đến + P01 mà khách chưa đến, hệ thống báo; nhân viên xác nhận "Không đến" hoặc gia hạn một lần, thêm một khoảng P01, theo yêu cầu khách. Xác nhận "Không đến" thì các bàn của lượt đặt hết bị giữ và xếp được cho khách khác. | NV20 | Kích hoạt |
| BR-A08 | Khách đặt đến sớm được xếp vào bàn giữ nếu bàn đang Trống, hoặc bàn trống khác đủ sức chứa. | NV02 | Ràng buộc |
| BR-A09 | Đón khách đã đặt thì mở phiên từ lượt đặt: phiên nhận đủ các bàn giữ, lượt đặt sang "Đã nhận khách". | NV02 | Kích hoạt |
| BR-A10 | Chỉ mở phiên trên bàn đang Trống; mọi phiên phải ghi số khách (≥ 1) và nhân viên phụ trách. | NV02 | Ràng buộc |
| BR-A11 | Khách đến đông hơn sức chứa thì thêm bàn trống liền kề vào phiên (BR-D03); hết bàn thì báo khách chờ hoặc từ chối. | NV02 | Ràng buộc |
| BR-A12 | Đặt cọc (tầng mở rộng): tiền cọc gắn với lượt đặt, chuyển sang phiên khi nhận khách và khấu trừ khi thanh toán (BR-E10). Khách không đến thì xử lý cọc theo chính sách quán. | NV18, NV20 | Tính toán |
| BR-A13 | Bàn dài hay có hai nhóm lạ ngồi chung thì quản ca chia sẵn thành các phần có mã riêng (3A, 3B), cùng khu vực, dán biển tại bàn; tổng sức chứa các phần không vượt sức chứa của bàn. Chỉ chia khi bàn đang Trống và không còn lượt đặt nào; đã chia thì mã bàn nguyên (3) chuyển Ngừng sử dụng. | NV02 | Ràng buộc |

## B – Gọi món và điều phối bếp/quầy

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-B01 | Chỉ gọi món cho phiên chưa đóng (Đang phục vụ, Chờ thanh toán, Đã thanh toán). Gọi món khi phiên Chờ thanh toán thì phiên quay về Đang phục vụ và phiếu tạm tính cũ hết hiệu lực. Gọi món khi phiên Đã thanh toán (khách chưa rời) thì phiên quay về Đang phục vụ, các dòng món mới thuộc một hóa đơn mới; hóa đơn đã thanh toán giữ nguyên (BR-E15). Hóa đơn đang Trả một phần cũng giữ nguyên dòng món: gọi món khi đó thì các dòng mới thuộc một hóa đơn mới, hóa đơn cũ thu tiếp số còn phải trả (BR-E08). | NV04, NV09, NV14 | Ràng buộc |
| BR-B02 | Mỗi dòng món phải có món, đơn vị bán, số lượng > 0; giá lấy theo đơn vị bán tại thời điểm gọi và không đổi khi bảng giá thay đổi sau đó. | NV04 | Ràng buộc |
| BR-B03 | Không cho gọi món đang bị đánh dấu hết, hoặc gọi vượt số suất còn lại nếu món có giới hạn. | NV03, NV04 | Ràng buộc |
| BR-B04 | Order chỉ được gửi sau khi nhân viên xác nhận đã đọc lại cho khách; trước khi gửi dòng món ở trạng thái Chưa gửi và sửa/xóa tự do. | NV04 | Ràng buộc |
| BR-B05 | Khi gửi, mỗi dòng món tự chuyển tới nơi chuẩn bị khai báo trong thực đơn (bếp hoặc quầy bia); phiếu ghi bàn, giờ gửi, người gửi, ghi chú. | NV05 | Kích hoạt |
| BR-B06 | Mỗi lần gửi mang một mã chống trùng; gửi lại cùng mã không tạo order mới. In lại phiếu cũng không tạo order mới. | NV05 | Ràng buộc |
| BR-B07 | Hai nhân viên gọi cùng lúc cho một phiên tạo hai order riêng, cả hai đều được giữ. | NV09 | Ràng buộc |
| BR-B08 | Bếp/quầy nhận phiếu theo thứ tự gửi; chuyển trạng thái dòng món Đã gửi → Đang làm → Sẵn sàng. Nếu báo xong nhầm, bếp/quầy được đưa phần chưa mang ra về Đang làm, trừ khi dòng món có yêu cầu hủy chờ xử lý hoặc đã hủy bớt phần làm xong. Hệ thống báo phục vụ và ghi nhật ký. Phần đã mang ra không lùi. | NV21 | Ràng buộc |
| BR-B09 | Món Sẵn sàng thì hệ thống báo nhân viên phụ trách phiên; dòng món chờ quá P06 kể từ lúc gửi thì báo chậm cho quản ca, sơ đồ bàn của phục vụ và thu ngân đánh dấu bàn đó có món chậm. | NV21, NV12 | Kích hoạt |
| BR-B10 | Bếp/quầy đánh dấu hết món hoặc đặt số suất còn lại; các dòng đã gửi chưa làm của món đó được liệt kê để xử lý theo NV06. | NV22, NV06 | Kích hoạt |
| BR-B11 | Không quản lý kho: hết món chỉ là trạng thái do bếp/quầy cập nhật, không tự trừ tồn. | NV22 | Ràng buộc |
| BR-B12 | Theo dõi order tại bàn: mở phiên thì hệ thống sinh một mã QR riêng cho phiên (mã ngẫu nhiên, không đoán được), in trên phiếu hoặc hiện để khách quét. Trang chỉ đọc, không cần đăng nhập: hiện món, số lượng và trạng thái dòng món (Đã gửi, Đang làm, Sẵn sàng, Đã phục vụ, Đã hủy), cập nhật theo thời gian thực; không gọi món, không hiện thông tin khách hay nhân viên. Mã hết hiệu lực khi phiên đóng; chuyển bàn giữ mã, gộp phiên dùng mã của phiên còn lại. | NV31 | Ràng buộc |

## C – Phục vụ, đổi, hủy, trả món

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-C01 | Phục vụ được ghi theo số lượng; một dòng món có thể phục vụ nhiều lần. Số đã phục vụ ≤ số đã chuẩn bị ≤ số đã gọi; số đã phục vụ + số đã hủy ≤ số đã gọi. Số đã chuẩn bị là số bếp/quầy thực làm, chỉ giảm khi sửa số lượng báo xong nhầm (BR-B08), không giảm khi hủy món đã làm (BR-C04). | NV07 | Ràng buộc |
| BR-C02 | Phục vụ đủ số lượng còn hiệu lực thì dòng món sang Đã phục vụ. | NV07 | Kích hoạt |
| BR-C03 | Món không phục vụ được (hết, lỗi) thì phần chưa làm được hủy với lý do "hết món" hoặc đổi sang món khác nếu khách đồng ý; phần đã phục vụ giữ nguyên. | NV06 | Ràng buộc |
| BR-C04 | Quyền hủy theo trạng thái dòng món: Chưa gửi → phục vụ tự xóa; Đã gửi → gửi yêu cầu, bếp/quầy xác nhận; Đang làm → bếp/quầy xác nhận dừng được, không dừng được thì phục vụ hỏi khách, khách vẫn muốn hủy/đổi thì xử lý như món đã làm: quản ca duyệt (duyệt → Đã hủy, không tính tiền, ghi nhật ký; từ chối → món vẫn phục vụ và tính tiền); Sẵn sàng trở đi → quản ca duyệt. Dòng nhiều phần: phần chưa làm hủy ngay, phần đang làm theo nhánh Đang làm. | NV10 | Phê duyệt |
| BR-C05 | Đổi món = hủy dòng cũ theo BR-C04 + gọi dòng mới; hai dòng được liên kết để truy vết. | NV10 | Ràng buộc |
| BR-C06 | Mọi hủy, đổi, trả phải có lý do chọn từ danh sách (khách đổi ý, hết món, ghi nhầm, lỗi chất lượng, phục vụ nhầm, khác). | NV10, NV11 | Ràng buộc |
| BR-C07 | Không xóa dòng món đã gửi; hủy chỉ đổi trạng thái và số lượng hủy, lịch sử giữ nguyên. | NV10 | Ràng buộc |
| BR-C08 | Trả đồ đã phục vụ chỉ theo P07. Mỗi đơn vị bán khai báo có được trả hay không: chai, lon, két, gói thì có; cốc, ca, lít, tháp, đĩa thì không. Quầy bia phải xác nhận đã nhận lại đúng số lượng mới ghi số đã trả, kể cả hàng đóng gói do bếp chuẩn bị. Không ghi nhận đồ trả qua tin nhắn hay báo miệng. | NV26 | Phê duyệt |
| BR-C09 | Phục vụ nhầm bàn: món mang nhầm không tính tiền cho phiên đúng: nếu dòng món gốc đã ghi phục vụ thì giữ nguyên số đã phục vụ và ghi phần nhầm vào số lượng được miễn; bếp/quầy làm lại cho phiên đúng bằng một dòng món mới liên kết dòng gốc (BR-C05). Phần mang nhầm: chưa dùng thì thu hồi hoặc hủy với lý do "phục vụ nhầm"; bàn nhận nhầm đã dùng và đồng ý trả thì chuyển phần đã dùng sang phiên của bàn đó để tính tiền; không đồng ý thì miễn tiền theo BR-C10 (quản ca duyệt). | NV11 | Ràng buộc |
| BR-C10 | Món lỗi chất lượng được làm lại hoặc miễn tiền; miễn tiền cần quản ca duyệt và ghi vào số lượng được miễn. | NV11 | Phê duyệt |
| BR-C11 | Chăm sóc bàn (thay đá, dọn rác, hỏi hài lòng) không tạo dòng món; đồ tính tiền (khăn lạnh, lạc gói, đá thêm nếu quán tính) phải gọi như món, kể cả hàng để sẵn trên bàn; phần chưa bóc thì trả theo BR-C08. | NV08 | Ràng buộc |

## D – Chuyển, ghép, tách bàn

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-D01 | Chuyển bàn chỉ đến bàn Trống và không bị giữ cho lượt đặt sắp tới (BR-A04); phiên được gắn sang bàn mới, bàn cũ sang Chờ dọn. Áp dụng cả cho phiên Đã thanh toán khi khách chưa rời; phiên giữ nguyên trạng thái. Người phụ trách phiên cũng giữ nguyên, kể cả khi bàn mới ở khu vực khác; phiên chỉ đổi người khi nhận ca hoặc bàn giao (BR-F02). | NV23 | Ràng buộc |
| BR-D02 | Chuyển bàn không tạo lại order; các dòng món chưa phục vụ được cập nhật vị trí mới và bếp/quầy nhận thông báo. | NV23 | Kích hoạt |
| BR-D03 | Thêm bàn vào phiên (đoàn mở rộng): bàn thêm phải Trống; mọi bàn của phiên chuyển Có khách và dùng chung order, hóa đơn. | NV24 | Ràng buộc |
| BR-D04 | Gộp hai phiên đang phục vụ cần xác nhận của nhân viên và đại diện hai nhóm; không bao giờ gộp tự động khi chuyển vào bàn đang có khách. | NV24 | Phê duyệt |
| BR-D05 | Khi gộp, phiên bị gộp chuyển toàn bộ order và khoản đã thanh toán sang phiên còn lại rồi đóng với lý do "đã gộp"; các bàn của phiên bị gộp chuyển sang phiên còn lại (BR-D09); số khách của phiên còn lại là tổng số khách hai phiên; lịch sử giữ nguyên. | NV24 | Kích hoạt |
| BR-D06 | Không gộp phiên có hóa đơn đang được thanh toán dở. | NV24 | Ràng buộc |
| BR-D07 | Tách phiên: chọn bàn và dòng món (hoặc một phần số lượng) chuyển sang phiên mới; tổng số lượng của hai phiên bằng số lượng trước khi tách; mỗi phiên sau khi tách còn ít nhất một bàn. | NV25 | Ràng buộc |
| BR-D08 | Khoản đã thanh toán trước khi tách ở lại phiên gốc trừ khi thu ngân chỉ định chuyển. | NV25 | Ràng buộc |
| BR-D09 | Một bàn tại một thời điểm chỉ thuộc tối đa một phiên đang mở. | NV23–NV25 | Ràng buộc |
| BR-D10 | Hai nhóm lạ ngồi chung một bàn đã chia thì mỗi nhóm một phiên trên phần bàn của mình: order, mã QR, hóa đơn và dọn bàn riêng. Một nhóm ngồi cả hai phần thì dùng chung một phiên (BR-D03). Bàn chưa chia thì vẫn một phiên, cuối bữa tách hóa đơn theo món (BR-E07). | NV02, NV24 | Ràng buộc |

## E – Kiểm đồ, tạm tính, thanh toán

Công thức tính tiền (BR-E03, BR-E06):

```latex
\begin{aligned}
SL_{\text{tính tiền}} &= SL_{\text{đã phục vụ}} - SL_{\text{đã trả}} - SL_{\text{được miễn}} \\
\text{Phải trả} &= \sum \left( SL_{\text{tính tiền}} \times \text{Đơn giá} \right) - \text{Giảm giá} - \text{Cọc khấu trừ} \ \ (\geq 0)
\end{aligned}
```

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-E01 | Yêu cầu thanh toán thì phiên sang Chờ thanh toán; dòng món đã gửi nhưng chưa phục vụ phải được phục vụ hoặc hủy (BR-C04) trước khi lập tạm tính. | NV13 | Ràng buộc |
| BR-E02 | Kiểm đồ diễn ra trước tạm tính, bắt buộc với mọi bàn còn món phải trả tiền: phục vụ đọc từng món đã dùng cho khách xác nhận tại bàn, kèm **phiếu kiểm đồ** xem trên thiết bị hoặc in ra. Phiếu kiểm đồ không ghi giá và tiền; mỗi món ghi số đã phục vụ, số đã trả, số được miễn, số còn tính tiền, và với món gọi nhiều lần thì ghi giờ gửi, số đã phục vụ của từng lượt gọi. Khách trả lại đồ thì nhập số trả theo BR-C08. Chưa kiểm đồ thì không lập được tạm tính, hóa đơn. Phục vụ xác nhận đã kiểm đồ, thu ngân lập tạm tính tại quầy; quản ca kiểm được khi hỗ trợ, thu ngân kiểm hộ thì cần quản ca duyệt bằng PIN. Hệ thống ghi người, giờ xác nhận và người duyệt. Phiên có thêm món (gọi thêm, nhận món mang nhầm, gộp phiên) thì phải kiểm lại. | NV26 | Ràng buộc |
| BR-E03 | Số lượng tính tiền theo công thức trên, không âm; thành tiền dòng = số lượng tính tiền × đơn giá đã chốt lúc gọi (BR-B02). | NV26, NV13 | Tính toán |
| BR-E04 | Chai trả lại từ két bán giá riêng được giảm theo giá hoàn mỗi chai khai báo trên đơn vị bán "két", không theo giá lẻ. | NV26 | Tính toán |
| BR-E05 | Phiếu tạm tính chỉ để xem, không thu tiền; có thay đổi dòng món sau đó thì tạm tính cũ hết hiệu lực. Hệ thống đếm số lần in tạm tính của phiên: từ lần thứ hai phiếu ghi "In lần N"; mỗi lần in lưu người in, giờ in vào nhật ký. In lại không cần quản ca duyệt. | NV13 | Ràng buộc |
| BR-E06 | Số phải trả theo công thức trên và không âm. | NV14 | Tính toán |
| BR-E07 | Tách hóa đơn theo món (mỗi đơn vị số lượng thuộc đúng một hóa đơn), chia đều (làm tròn xuống đến 1.000đ, phần dư vào hóa đơn đầu), hoặc theo số tiền chỉ định. Tổng các hóa đơn luôn bằng số phải trả của phiên. | NV27 | Tính toán |
| BR-E08 | Thanh toán một phần không đóng phiên; còn phải trả = phải trả − đã thu. Dòng món thuộc hóa đơn đã có giao dịch thành công không hủy hay miễn tiền được nữa; cần bớt cho khách thì dùng giảm giá (BR-E13). | NV14 | Tính toán |
| BR-E09 | Một hóa đơn có nhiều giao dịch. Mỗi giao dịch thành công ghi số tiền thực nhận, tách thành phần phân bổ vào hóa đơn (không vượt còn phải trả) và phần dư; hóa đơn Đã thanh toán khi tổng phần phân bổ = số phải trả. Tiền mặt dư thì ghi tiền thối. Chuyển khoản dư thì phần dư ở trạng thái Chờ hoàn, không tính vào doanh thu và thuế; hoàn qua UC-E05 (Mở rộng), hoặc khi chưa cài UC-E05 thì quản ca hoàn ngoài hệ thống rồi đánh dấu Đã hoàn kèm mã tham chiếu chuyển trả và lý do. | NV14 | Tính toán |
| BR-E10 | Tiền cọc khấu trừ vào hóa đơn cuối của phiên; cọc lớn hơn số phải trả thì hoàn phần chênh, quản ca duyệt. | NV14 | Tính toán |
| BR-E11 | Giao dịch chuyển khoản ở trạng thái Chờ xác nhận cho đến khi thu ngân thấy tiền về tài khoản quán; không dựa vào ảnh chụp của khách. Mã QR chuyển khoản sinh theo từng hóa đơn, ghi sẵn số tiền và nội dung là mã hóa đơn, để thu ngân đối chiếu đúng khoản tiền về. Quá P08 chưa về thì báo quản ca. | NV14 | Ràng buộc |
| BR-E12 | Một hóa đơn chỉ một thu ngân thao tác tại một thời điểm; giao dịch trùng mã bị chặn. | NV14 | Ràng buộc |
| BR-E13 | Giảm giá trong P05 thu ngân tự áp; vượt P05 cần PIN quản ca. Mọi giảm giá ghi lý do. | NV28 | Phê duyệt |
| BR-E14 | Khi mọi hóa đơn đã thanh toán, phiên sang Đã thanh toán nhưng bàn vẫn Có khách; phiên đóng và bàn sang Chờ dọn khi nhân viên xác nhận khách đã rời (NV15). Khách gọi thêm trước khi rời thì xử lý theo BR-B01. | NV14, NV15 | Kích hoạt |
| BR-E15 | Hóa đơn đã thanh toán không sửa; sai sót xử lý bằng chứng từ điều chỉnh liên kết hóa đơn gốc, quản ca duyệt; hoàn tiền qua phương thức gốc khi có thể. | NV29 | Phê duyệt |
| BR-E16 | Không ghi nợ: phiên không đóng khi còn số phải trả > 0; khách bỏ về không trả thì quản ca duyệt bằng PIN, ghi nhận sự cố và đóng phiên với khoản thất thu bằng số còn phải trả. Khoản thất thu ghi ở phiên; hóa đơn chưa trả xong của phiên chuyển sang Thất thu. Phiên không có dòng món tính tiền (số phải trả = 0, không còn dòng chưa xử lý theo BR-E01) đóng bình thường, không cần duyệt; hóa đơn Mở chưa có giao dịch nào của phiên thì xóa, ghi nhật ký. | NV14, NV11 | Phê duyệt |

## F – Ca làm việc, bàn giao, đối soát

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-F01 | Nhân viên chỉ thao tác nghiệp vụ khi đang trong một ca đã nhận; mỗi ca có một quản ca chịu trách nhiệm. Thao tác chỉ xem không yêu cầu đang trong ca, chỉ kiểm quyền theo vai trò; riêng danh sách phiên mình phụ trách và món chờ mang vẫn cần ca đang mở. | NV01 | Ràng buộc |
| BR-F02 | Nhận ca thì nhận khu vực được phân công; các phiên đang mở trong khu vực chuyển phụ trách sang người nhận. Nhận bàn giao thì nhận thêm các phiên ở khu vực khác ghi trong biên bản mà người giao còn phụ trách (BR-D01). | NV01, NV17 | Kích hoạt |
| BR-F03 | Ca và phiên độc lập: kết thúc ca không đóng phiên, không đổi order hay hóa đơn. | NV17 | Ràng buộc |
| BR-F04 | Nhân viên phục vụ còn phiên đang mở chỉ kết thúc ca khi đã bàn giao cho người nhận hoặc quản ca. | NV17 | Ràng buộc |
| BR-F05 | Biên bản bàn giao tự lập gồm: bàn đang phục vụ trong khu vực của ca và bàn ở khu vực khác mà nhân viên còn phụ trách, order chờ làm, món sẵn sàng chưa mang ra, hóa đơn chưa trả, tiền cọc, yêu cầu đổi/hủy chưa xử lý, phần chuyển khoản dư còn Chờ hoàn (BR-E09); nếu nhân viên có thu hộ thì kèm khoản đã thu hộ và chênh lệch tiền. Người nhận xác nhận đã nhận. | NV17 | Kích hoạt |
| BR-F06 | Chốt ca thu ngân: hệ thống tính số thu theo từng phương thức; thu ngân nhập tiền mặt thực đếm; chênh lệch = thực đếm − sổ sách. | NV30 | Tính toán |
| BR-F07 | Mọi chênh lệch ≠ 0 đều ghi nhận; vượt P09 phải lập biên bản có giải trình và quản ca xác nhận. | NV30 | Phê duyệt |
| BR-F08 | Báo cáo chốt ca kèm danh sách hủy món, giảm giá, miễn tiền, hoàn tiền trong ca, giao dịch chuyển khoản còn Chờ xác nhận, phần chuyển khoản dư còn Chờ hoàn hoặc đã hoàn ngoài hệ thống trong ca (BR-E09). | NV30 | Kích hoạt |
| BR-F09 | Ca đã chốt không sửa; sai sót phát hiện sau được ghi vào ca hiện tại như một điều chỉnh. | NV30 | Ràng buộc |
| BR-F10 | Dọn bàn: bàn Chờ dọn chỉ về Trống khi nhân viên xác nhận đã dọn. | NV16 | Ràng buộc |

## G – Phân quyền, bảo mật, nhật ký

### Ma trận phân quyền

**✓** thực hiện · **Duyệt** phê duyệt bằng PIN · **—** không có quyền mặc định. Quản ca có mọi quyền của các vai khác.

| Thao tác | Phục vụ | Bếp | Quầy bia | Thu ngân | Quản ca |
| --- | --- | --- | --- | --- | --- |
| Đặt bàn, sửa, hủy đặt | ✓ | — | — | ✓ | ✓ |
| Đón khách, mở phiên | ✓ | — | — | ✓ | ✓ |
| Gọi món, gọi thêm | ✓ | — | — | ✓ | ✓ |
| Chế biến, báo sẵn sàng | — | ✓ | ✓ | — | ✓ |
| Báo hết món, giới hạn suất | — | ✓ | ✓ | — | ✓ |
| Phục vụ món | ✓ | — | — | — | ✓ |
| Hủy món chưa làm | ✓ | xác nhận | xác nhận | ✓ | ✓ |
| Hủy món đã làm, miễn tiền | — | — | — | — | Duyệt |
| Chuyển, ghép, tách bàn | ✓ | — | — | ✓ | ✓ |
| Kết thúc phiên, dọn bàn | ✓ | — | — | ✓ | ✓ |
| Đóng phiên thất thu (khách bỏ về) | báo | — | — | báo | Duyệt |
| Kiểm đồ với khách | ✓ | — | — | kiểm hộ, quản ca duyệt | ✓ |
| Lập tạm tính | ✓ | — | — | ✓ | ✓ |
| Xác nhận đồ trả | — | — | ✓ | — | ✓ |
| Tách hóa đơn, thu tiền | thu hộ nếu được cấp (chưa cài ở bản Bắt buộc) | — | — | ✓ | ✓ |
| Giảm giá trong P05 | — | — | — | ✓ | ✓ |
| Giảm giá vượt P05 | — | — | — | — | Duyệt |
| Điều chỉnh, hoàn tiền | — | — | — | — | Duyệt |
| Bàn giao, kết thúc ca | ✓ | ✓ | ✓ | ✓ | Duyệt |
| Chốt ca thu ngân | — | — | — | ✓ | Duyệt |
| Danh mục, giá, tham số P, tài khoản | — | — | — | — | ✓ |

### Quy tắc bảo mật và hệ thống

| Mã | Quy tắc | Loại |
| --- | --- | --- |
| BR-G01 | Mọi thao tác được kiểm quyền ở backend theo ma trận trên; ẩn nút trên giao diện không thay cho kiểm quyền. | Ràng buộc |
| BR-G02 | Mỗi nhân viên một tài khoản và PIN riêng, không dùng chung; mật khẩu và PIN lưu dạng băm; PIN gồm 4–6 chữ số. | Ràng buộc |
| BR-G03 | Thiết bị tự khóa sau P10 không thao tác; nhập sai PIN theo P11 thì khóa tài khoản tạm thời. | Kích hoạt |
| BR-G04 | Phê duyệt ghi người duyệt riêng với người thực hiện; quản ca không tự duyệt hoàn tiền cho giao dịch do chính mình thu. | Ràng buộc |
| BR-G05 | Nhật ký chỉ ghi thêm cho: hủy/đổi/trả món, sửa số lượng báo xong nhầm (BR-B08), in tạm tính (BR-E05), giảm giá, miễn tiền, hoàn tiền, chuyển/ghép/tách bàn, sửa giá, đổi tham số, đổi quyền, đăng nhập sai. Ghi ai, lúc nào, thiết bị nào, trước/sau, lý do. Lý do hủy đặt bàn, chuyển, ghép, tách bàn chọn từ danh sách: khách đổi ý, khách đông thêm, bàn ồn hoặc hỏng, nhầm khi ghi, khác (chọn "khác" thì phải nhập ghi chú). | Kích hoạt |
| BR-G06 | Số điện thoại khách chỉ hiện đầy đủ cho người có quyền đặt bàn và quản ca; vai trò khác thấy dạng che. Lưu trong CSDL dạng mã hóa. | Ràng buộc |
| BR-G07 | Quá P12 kể từ giờ hẹn (với lượt đặt đã kết thúc: đã nhận khách, đã hủy hoặc không đến), số điện thoại của lượt đặt tự xóa; tên chỉ giữ dạng viết tắt. | Kích hoạt |
| BR-G08 | Không lưu số thẻ, số tài khoản của khách; giao dịch chỉ lưu phương thức, số tiền, mã tham chiếu. | Ràng buộc |
| BR-G09 | Tham số P và bảng giá chỉ quản ca/quản lý sửa; thay đổi có hiệu lực cho thao tác sau đó, không áp ngược vào order đã gọi. | Ràng buộc |
| BR-G10 | Mọi mốc thời gian lấy theo đồng hồ máy chủ, không theo thiết bị. | Ràng buộc |
| BR-G11 | Sao lưu mã hóa hằng ngày ra ngoài máy chủ; khôi phục được thử ít nhất mỗi tháng. | Kích hoạt |

Con số trong tham số P là mặc định đề xuất; nhóm sửa trực tiếp trong bảng đầu tab nếu muốn khác.

## H – Thuế và hóa đơn

Hệ thống phải tính đúng thuế GTGT trên hóa đơn và xuất được dữ liệu cho hóa đơn điện tử. Kê khai, nộp và quyết toán thuế vẫn là việc kế toán, ngoài phạm vi. Quy định thuế đang thay đổi nhanh, nên mọi mức thuế là tham số có thời hạn hiệu lực, không ghi cứng trong mã.

**Mức độ làm (đã chốt):** đủ sát thực tế, không đi sâu hơn. Cài đặt: thuế suất theo nhóm món có ngày hiệu lực, tách thuế trên hóa đơn theo phương pháp khấu trừ, báo cáo doanh thu theo nhóm thuế. Phương pháp tỷ lệ % và gửi hóa đơn điện tử chỉ trình bày trong phân tích và thiết kế (giao diện tích hợp), không bắt buộc cài đặt.

**Hiện trạng quy định (tra ngày 26/11/2026, cần kiểm tra lại khi viết báo cáo):**

- **GTGT 8% cho đồ ăn và đồ uống không cồn, trừ nước ngọt có đường ở dòng dưới**, từ 01/07/2025 đến hết 31/12/2026 (Nghị quyết 204/2025/QH15, Nghị định 174/2025/NĐ-CP). Tới ngày 13/11/2026 chưa có văn bản gia hạn, nên từ 01/01/2027 sẽ về 10% nếu không có quy định mới. Buổi demo tháng 12 có thể rơi đúng lúc đổi mức, nên có thể lấy đây làm kịch bản minh họa.
- **Nước giải khát có hàm lượng đường trên 5g/100ml không được giảm, chịu 10%** từ 01/01/2026 (Phụ lục II Nghị định 174/2025/NĐ-CP, [Công văn 6465](https://thuvienphapluat.vn/ma-so-thue/phap-luat-thue/nuoc-giai-khat-co-ham-luong-duong-tren-5g100-ml-chiu-thue-gtgt-bao-nhieu-theo-cong-van-6465-218415.html), tra ngày 25/12/2026). Ví dụ: Coca-Cola. Nước suối, trà đá vẫn theo mức 8%.
- **Giá niêm yết phải gồm thuế:** khoản 1 Điều 29 [Luật Giá 2023](https://thuvienphapluat.vn/van-ban/Tai-chinh-nha-nuoc/Luat-Gia-2023-16-2023-QH15-519324.aspx). Hai hóa đơn thật nhóm xem được ([Hải Xồm](https://www.tiktok.com/@chamlaixiu/video/7642367344425143573), [Thu Hằng](https://www.tiktok.com/@thitruongbiz.vn/video/7636256487857212692)) cộng thuế vào sau tiền hàng, và khách của Thu Hằng đã phản ánh vì khó hiểu. Hệ thống giữ P14 = Có.
- **Bia, rượu không được giảm, vẫn 10%.** Quán có bán bia vẫn được giảm cho phần món ăn; ghi chung một hóa đơn, mỗi loại đúng mức của nó.
- **Hộ kinh doanh tính thuế theo tỷ lệ % doanh thu:** dịch vụ ăn uống thuộc nhóm "dịch vụ có gắn với hàng hóa", GTGT 3% và TNCN 1,5%. Trong thời gian giảm thuế, tỷ lệ GTGT được giảm 20% (3% → 2,4%), trừ bia rượu. Hóa đơn bán hàng ghi đủ thành tiền trước giảm, dòng cộng ghi số sau giảm và ghi chú số tiền đã giảm.
- **Ngưỡng doanh thu của hộ kinh doanh đang thay đổi:** nguồn tham khảo ghi ngưỡng không chịu thuế là 500 triệu hoặc 1 tỷ đồng/năm tùy thời điểm cập nhật. Luật sửa đổi thông qua ngày 20/11/2026 nâng ngưỡng được chọn cách tính thuế lên 10 tỷ, áp dụng từ kỳ tính thuế 2027. Hệ thống không phụ thuộc con số này: quán tự khai báo phương pháp (P15).
- **Hóa đơn điện tử từ máy tính tiền:** Nghị định 70/2025/NĐ-CP (từ 01/06/2025) đưa cơ sở ăn uống, nhà hàng vào diện dùng loại hóa đơn này; hộ kinh doanh doanh thu trên 1 tỷ/năm bán trực tiếp cho người tiêu dùng bắt buộc dùng (Nghị định 254/2026/NĐ-CP). Nội dung tối thiểu: tên, địa chỉ, mã số thuế người bán; thời điểm lập; tên hàng, đơn giá, số lượng, giá thanh toán; mã cơ quan thuế. Nếu tính thuế khấu trừ thì ghi thêm giá chưa thuế, thuế suất, tiền thuế, tổng tiền. Thông tin người mua chỉ ghi khi khách yêu cầu. Sai sót xử lý bằng điều chỉnh hoặc thay thế, không hủy hóa đơn.
- **Thuế tiêu thụ đặc biệt của bia** do cơ sở sản xuất hoặc nhập khẩu nộp; quán không tính lại.

**Ba mô hình quán thường gặp và cách hệ thống phải xử lý**

| Mô hình | Loại hóa đơn | Hệ thống phải làm |
| --- | --- | --- |
| Doanh nghiệp hoặc hộ tính thuế khấu trừ | Hóa đơn GTGT từ máy tính tiền | Tách giá chưa thuế và tiền thuế theo từng mức 8% / 10% |
| Hộ kinh doanh tính theo tỷ lệ % doanh thu | Hóa đơn bán hàng từ máy tính tiền | Không ghi thuế suất từng dòng; tính và ghi khoản giảm 20% tỷ lệ cho phần không phải bia rượu |
| Hộ dưới ngưỡng | Không bắt buộc hóa đơn điện tử | Chỉ in phiếu thanh toán; vẫn lưu doanh thu để kê khai |

**Tham số bổ sung**

| Mã | Tham số | Mặc định đề xuất |
| --- | --- | --- |
| P13 | Nhóm thuế và thuế suất có thời hạn (phương pháp khấu trừ) | Đồ ăn, đồ uống không cồn: 8% (01/07/2025–31/12/2026), từ 01/01/2027: 10% · Nước ngọt trên 5g đường/100ml: 10% · Bia, rượu: 10% |
| P14 | Giá niêm yết đã gồm thuế | Có (Luật Giá 2023, khoản 1 Điều 29) |
| P15 | Phương pháp tính thuế của quán | Khấu trừ, chỉ cài phương pháp này; tỷ lệ % và dưới ngưỡng chỉ trình bày trong phân tích và thiết kế |
| P16 | Tỷ lệ % GTGT ngành ăn uống và mức giảm (phương pháp tỷ lệ %) | 3%; giảm 20% tỷ lệ đến 31/12/2026, không áp cho bia rượu |
| P17 | Dùng hóa đơn điện tử từ máy tính tiền | Có |
| P18 | Phụ thu (phí phục vụ, ngày lễ) | 0% |
| P19 | Thông tin người bán in trên hóa đơn | Tên, địa chỉ, mã số thuế của quán |
| P20 | Tài khoản nhận chuyển khoản của quán, dùng sinh mã QR (BR-E11) | Mã BIN ngân hàng, số tài khoản, tên chủ tài khoản; đến khi có tài khoản thật dùng tài khoản thử, màn thu ngân ghi "DEMO" (#102) |

**Quy tắc**

| Mã | Quy tắc | NV | Loại |
| --- | --- | --- | --- |
| BR-H01 | Mỗi món thuộc đúng một nhóm thuế (P13). Món có cờ "bia, rượu" không bao giờ được áp mức giảm, ở cả hai phương pháp. Nước ngọt trên 5g đường/100ml thuộc nhóm thuế riêng, không gán vào nhóm đồ uống không cồn. | Danh mục | Ràng buộc |
| BR-H02 | Thuế suất và mức giảm lấy theo thời điểm hóa đơn sang Đã thanh toán, không theo lúc gọi món hay lúc lập hóa đơn. Hóa đơn sang Đã thanh toán từ 00:00 ngày 01/01/2027 tính theo mức mới; số khách trả không đổi vì giá đã gồm thuế (BR-H03). | NV14 | Tính toán |
| BR-H03 | Khấu trừ, giá đã gồm thuế: tiền thuế từng nhóm = thành tiền sau giảm giá × t/(1+t), làm tròn đến đồng; giá chưa thuế = thành tiền − tiền thuế. Số khách trả không đổi. | NV13, NV14 | Tính toán |
| BR-H04 | Tỷ lệ %: khoản giảm = doanh thu phần được giảm × P16 × 20%, trừ vào số khách phải trả; hóa đơn ghi đủ thành tiền trước giảm và ghi chú số đã giảm. Không ghi thuế suất từng dòng. | NV13, NV14 | Tính toán |
| BR-H05 | Giảm giá của quán trên cả hóa đơn được phân bổ vào từng dòng theo tỷ lệ thành tiền trước khi tính thuế, để thuế từng nhóm đúng. Phần lệch do làm tròn dồn vào dòng có thành tiền lớn nhất (bằng nhau thì dòng gọi trước). | NV28 | Tính toán |
| BR-H06 | Tách hóa đơn: mỗi hóa đơn tính thuế riêng theo dòng nó chứa; chia đều hoặc theo số tiền thì phân bổ theo tỷ lệ các nhóm thuế của phiên; phần lệch do làm tròn xử lý như BR-H05. | NV27 | Tính toán |
| BR-H07 | Bia và đồ ăn ghi chung một hóa đơn; không tách hóa đơn riêng cho bia. | NV14 | Ràng buộc |
| BR-H08 | Khi P17 = Có, mỗi hóa đơn đã thanh toán sinh một hóa đơn điện tử, kể cả khi khách không lấy; thông tin người mua (tên, mã số thuế, địa chỉ) chỉ nhập khi khách yêu cầu. | NV14 | Kích hoạt |
| BR-H09 | Dữ liệu hóa đơn gửi qua nhà cung cấp hóa đơn điện tử để lấy mã cơ quan thuế; gửi lỗi (mất mạng) thì xếp hàng gửi lại và báo quản ca, không chặn việc thu tiền. | NV14 | Kích hoạt |
| BR-H10 | Hóa đơn điện tử đã có mã không hủy; sai sót xử lý bằng hóa đơn điều chỉnh hoặc thay thế, liên kết hóa đơn gốc (BR-E15). | NV29 | Ràng buộc |
| BR-H11 | Tiền đặt cọc giữ bàn không lập hóa đơn khi nhận; khi thanh toán, cọc là một phương thức thanh toán trừ vào hóa đơn, không làm giảm doanh thu tính thuế. Nhóm kiểm tra lại Điều 9 Nghị định 123/2020 khi viết báo cáo. | NV14, NV18 | Ràng buộc |
| BR-H12 | Phụ thu (nếu P18 > 0) là một dòng riêng có nhóm thuế và phải có trên bảng giá cho khách thấy trước. | NV13 | Ràng buộc |
| BR-H13 | Chỉ quản lý đổi P13–P19; thay đổi ghi nhật ký, có ngày hiệu lực và không áp ngược vào hóa đơn đã lập. | Cấu hình | Ràng buộc |
| BR-H14 | Báo cáo chốt ca và cuối ngày tách doanh thu theo nhóm thuế và thuế suất, kèm số hóa đơn điện tử đã gửi, đang chờ và lỗi, để kế toán kê khai. | NV30 | Kích hoạt |

**Ví dụ** (thanh toán trước 31/12/2026, hóa đơn 1.000.000đ gồm 600.000đ đồ ăn và 400.000đ bia, giá đã gồm thuế):

|  | Khấu trừ | Tỷ lệ % doanh thu |
| --- | --- | --- |
| Đồ ăn 600.000đ | Giá chưa thuế 555.556đ + thuế 8% 44.444đ | Giảm 600.000 × 3% × 20% = 3.600đ |
| Bia 400.000đ | Giá chưa thuế 363.636đ + thuế 10% 36.364đ | Không giảm |
| Khách trả | 1.000.000đ | 996.400đ |

**Nguồn:** [Thư viện Pháp luật – dịch vụ ăn uống có rượu bia (30/10/2026)](https://thuvienphapluat.vn/ma-so-thue/phap-luat-thue/co-ap-dung-giam-thue-gtgt-doi-voi-dich-vu-an-uong-co-cung-cap-ruou-bia-khong-128746-235130.html) · [Thư viện Pháp luật – giảm GTGT từ 01/01/2027 (13/11/2026)](https://thuvienphapluat.vn/ma-so-thue/phap-luat-thue/chinh-sach-giam-thue-gtgt-tiep-tuc-ap-dung-tu-01012027-khong-236220.html) · [Thư viện Pháp luật – ngưỡng hóa đơn điện tử hộ kinh doanh (21/11/2026)](https://thuvienphapluat.vn/phap-luat-doanh-nghiep/bai-viet/nguong-doanh-thu-xuat-hoa-don-dien-tu-ho-kinh-doanh-moi-nhat-2026-50044.html) · [Thư viện Pháp luật – cách tính thuế hộ kinh doanh 2026](https://thuvienphapluat.vn/phap-luat/ho-tro-phap-luat/cach-tinh-thue-ho-kinh-doanh-2026-moi-nhat-theo-luat-thue-tncn-thue-gtgt-sua-doi-nang-muc-doanh-thu-100181-236579.html) · [LuatVietnam – luật sửa đổi thuế TNDN, TNCN (20/11/2026)](https://luatvietnam.vn/tin-van-ban-moi/quoc-hoi-thong-qua-luat-sua-doi-bo-sung-luat-thue-tndn-luat-thue-tncn-186-115973-article.html) · [Einvoice – hóa đơn máy tính tiền theo NĐ 70/2025](https://einvoice.vn/tin-tuc/tong-hop-quy-dinh-moi-ve-hoa-don-dien-tu-khoi-tao-tu-may-tinh-tien-theo-nghi-dinh-70-2025-nd-cp)

---
_File này là bản gốc; sửa thẳng ở đây qua PR._
