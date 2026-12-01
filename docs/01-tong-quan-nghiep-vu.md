# Tổng quan nghiệp vụ – Hệ thống quản lý phục vụ bàn nhà hàng bia hơi

Cập nhật: 26/11/2026

## 1. Đề bài và phạm vi

**Đề bài:** Phân tích, thiết kế và xây dựng hệ thống thông tin quản lý phục vụ bàn tại một nhà hàng bia hơi.

Hệ thống quản lý và điều phối toàn bộ vòng đời phục vụ tại bàn, từ đặt bàn tới bàn giao ca. Đối tượng là quán bia hơi một cơ sở, quy mô vừa và lớn, nhiều khu vực, nhiều thiết bị.

Điểm khác so với phần mềm quán ăn thông thường:

- Khách đi theo đoàn đông, một đoàn có thể dùng nhiều bàn.
- Đồ uống được gọi liên tục cả tối, bán theo nhiều đơn vị (cốc, ca, chai, két).
- Có kiểm đồ và trả bia chưa dùng trước khi tính tiền.
- Thường xuyên chuyển, ghép, tách bàn.
- Thanh toán linh hoạt: tách bill, trả trước một phần, nhiều phương thức.
- Bàn giao ca khi khách vẫn đang ngồi.

17 nghiệp vụ NV01–NV17 thầy giao là bài cơ bản. Nhóm giữ chúng làm lõi, chuẩn hóa và bổ sung các nghiệp vụ còn thiếu theo vận hành thực tế.

## 2. Tác nhân và vai trò

Có 6 vai trò con người. Quán nhỏ có thể để một người kiêm nhiều vai.

| Tác nhân | Trách nhiệm chính |
| --- | --- |
| Khách hàng | Đặt bàn, gọi món, yêu cầu phục vụ, xác nhận kiểm đồ, thanh toán (qua nhân viên); tự theo dõi order tại bàn bằng QR (NV31) |
| Nhân viên phục vụ | Đón khách, ghi order, phục vụ, chuyển bàn, kiểm đồ, dọn bàn |
| Nhân viên bếp | Nhận phiếu, chế biến, cập nhật tình trạng món, báo hết món |
| Nhân viên quầy bia | Chuẩn bị đồ uống, báo hết bia, xác nhận đồ trả lại |
| Thu ngân | Tạm tính, tách bill, thu tiền, phát hành hóa đơn, đối soát |
| Quản lý / quản ca | Phân công, phê duyệt ngoại lệ (hủy món đã làm, giảm giá, hoàn tiền), giám sát, xác nhận bàn giao ca |

- Lễ tân không là tác nhân riêng: quyền nhận đặt bàn cấp cho phục vụ hoặc thu ngân.
- Trong UML, hệ thống POS là chính hệ thống nhóm xây dựng nên không phải actor. Khách là tác nhân nghiệp vụ, có làn riêng trong biểu đồ hoạt động. Đặt bàn, gọi món, kiểm đồ, thanh toán đều do nhân viên ghi nhận, nên khách không là tác nhân của các use case đó. Khách chỉ là tác nhân hệ thống của một use case: theo dõi order tại bàn bằng QR (NV31, BR-B12). Gọi món qua QR vẫn thuộc tầng Mở rộng.
- Ma trận phân quyền chi tiết cho 6 vai trò nằm ở tab Quy tắc nghiệp vụ, nhóm G.

## 3. Khái niệm cốt lõi

Không gắn cố định một bàn với một order và một hóa đơn. Ví dụ một đoàn dùng 3 bàn, gọi món 5 lần và trả bằng 2 hóa đơn. Tách các khái niệm dưới đây giúp xử lý gọi thêm, chuyển/ghép bàn, tách bill, trả trước và bàn giao ca.

| Khái niệm | Ý nghĩa | Quan hệ |
| --- | --- | --- |
| Khu vực | Nhóm bàn do một nhân viên phụ trách trong ca | 1 khu vực có nhiều bàn |
| Bàn | Vị trí vật lý, có sức chứa và trạng thái hiện tại | Thuộc tối đa 1 phiên đang mở tại một thời điểm |
| Đặt bàn | Lịch hẹn trong tương lai của một khách/đoàn | Giữ 1 hoặc nhiều bàn trong một khung giờ |
| Phiên phục vụ | Một lượt khách ngồi từ lúc đón tới lúc rời bàn | Dùng 1 hoặc nhiều bàn, có nhiều order và hóa đơn |
| Order (lượt gọi) | Một lần gọi món gửi đi bếp/quầy | Thuộc 1 phiên, gồm nhiều dòng món |
| Dòng món | Một món với đơn vị bán, số lượng và trạng thái riêng | Chuyển tới bếp hoặc quầy bia |
| Hóa đơn | Nghĩa vụ thanh toán của một phần hoặc cả phiên | 1 phiên có 1 hoặc nhiều hóa đơn |
| Giao dịch thanh toán | Một lần thu tiền theo một phương thức | 1 hóa đơn có nhiều giao dịch (thanh toán hỗn hợp) |
| Ca làm việc | Khoảng thời gian làm việc của nhân viên | Độc lập với phiên: phiên có thể kéo qua nhiều ca |

**Số lượng trên mỗi dòng món cần phân biệt:** đã gọi, đã gửi bếp/quầy, đã chuẩn bị, đã phục vụ, đã hủy, đã trả, được miễn, tính tiền.

**Đơn vị bán:** một món có nhiều đơn vị, mỗi đơn vị có giá và quy cách riêng. Ví dụ bia hơi bán theo cốc, ca, lít; bia chai theo chai, két; đồ ăn theo đĩa, suất; lẩu theo nồi.

## 4. Quy trình tổng thể

_[Sơ đồ: quy trình tổng thể · 9 bước chính, 4 nhóm việc song song — xem trong doc gốc]_

Cột giữa là luồng chính của một phiên; vòng gọi thêm lặp lại nhiều lần trong tối, đây là đặc thù của quán bia hơi. Khối bên phải xảy ra bất kỳ lúc nào từ khi gọi món tới khi tạm tính. Hai dải đầu ca và cuối ca độc lập với phiên: một phiên có thể kéo qua nhiều ca. Khách vãng lai bắt đầu thẳng từ bước đón khách.

## 5. Danh mục nghiệp vụ

Gồm 31 nghiệp vụ chia 6 nhóm: NV01–NV17 của thầy giữ nguyên mã, NV18–NV31 là phần nhóm bổ sung. Nguyên tắc: không bỏ sót nghiệp vụ của thầy, không có hai nghiệp vụ giải quyết cùng một việc, và biến thể nhỏ thì đặt thành luồng thay thế của nghiệp vụ sẵn có thay vì tạo nghiệp vụ mới.

**Nhóm:** A Đặt bàn và đón khách · B Gọi món và điều phối · C Phục vụ và điều chỉnh · D Thay đổi bàn · E Thanh toán · F Ca và bàn giao

| Mã | Nghiệp vụ | Người thực hiện chính | Nhóm | Nguồn | Ghi chú chuẩn hóa |
| --- | --- | --- | --- | --- | --- |
| NV01 | Nhận ca, nhận khu vực | Phục vụ, quản ca | F | Thầy | Nhận danh sách bàn đang phục vụ từ ca trước, món hết, lịch đặt bàn trong ca |
| NV02 | Đón khách | Phục vụ | A | Thầy | Mở phiên phục vụ; ghi số khách; phân biệt khách đã đặt và khách vãng lai; hết bàn thì báo chờ hoặc từ chối |
| NV03 | Tư vấn món | Phục vụ | B | Thầy | Ưu tiên món mồi ra nhanh; chỉ gợi ý món còn phục vụ được |
| NV04 | Nhận gọi món | Phục vụ | B | Thầy | Chọn đơn vị bán; đọc lại order cho khách trước khi gửi |
| NV05 | Gửi bếp / quầy bia | Hệ thống, phục vụ | B | Thầy | Tự chia dòng món theo nơi chuẩn bị; gửi lại không tạo order trùng |
| NV06 | Xử lý món không phục vụ được | Bếp/quầy bia, phục vụ | C | Thầy | Báo khách, đề xuất đổi hoặc hủy; có thể chỉ phục vụ được một phần |
| NV07 | Phục vụ món | Phục vụ | C | Thầy | Ghi nhận số lượng đã phục vụ theo từng phần |
| NV08 | Chăm sóc bàn | Phục vụ | C | Thầy | Thay đá, gạt tàn, dọn rác, hỏi hài lòng; không làm thay đổi dữ liệu tính tiền |
| NV09 | Gọi thêm (order bổ sung) | Phục vụ | B | Thầy | Tạo order mới trong cùng phiên; cho phép 2 nhân viên cùng gọi cho một bàn |
| NV10 | Đổi, hủy món | Phục vụ, quản ca | C | Thầy | Xử lý theo trạng thái món (mục 7); món đã làm cần quản ca duyệt |
| NV11 | Xử lý sự cố | Phục vụ, quản ca | C | Thầy | Vỡ cốc, nhầm món, món lỗi, khách phàn nàn; ghi lý do |
| NV12 | Quản lý nhiều bàn | Phục vụ | C | Thầy | Xem tổng quan bàn trong khu vực, món đã sẵn sàng chờ mang ra |
| NV13 | Tiếp nhận yêu cầu thanh toán | Phục vụ, thu ngân | E | Thầy | Bao gồm lập phiếu tạm tính; món đang làm phải xử lý trước |
| NV14 | Thanh toán | Thu ngân | E | Thầy | Luồng thay thế: thanh toán một phần, hỗn hợp nhiều phương thức, khấu trừ cọc |
| NV15 | Kết thúc phiên, giải phóng bàn | Phục vụ | F | Thầy | Chỉ khi hết nghĩa vụ thanh toán và khách đã rời; bàn → Chờ dọn |
| NV16 | Dọn bàn | Phục vụ | F | Thầy | Bàn → Trống |
| NV17 | Bàn giao, kết thúc ca | Phục vụ, quản ca | F | Thầy | Cho phép bàn giao khi khách vẫn đang ngồi (danh sách mục 7) |
| NV18 | Tiếp nhận đặt bàn | Phục vụ, thu ngân | A | Bổ sung | Qua điện thoại, Zalo, tại quán; một lượt đặt giữ nhiều bàn; kiểm tra trùng khung giờ |
| NV19 | Thay đổi, hủy đặt bàn | Phục vụ, thu ngân | A | Bổ sung | Đổi giờ, số người (kiểm tra sức chứa), hủy và giải phóng bàn giữ |
| NV20 | Xử lý khách đặt đến muộn, không đến | Phục vụ, quản ca | A | Bổ sung | Giữ bàn trong thời gian quy định rồi ghi "Không đến" |
| NV21 | Chế biến và báo món sẵn sàng | Bếp, quầy bia | B | Bổ sung | Nhận phiếu theo thứ tự, cập nhật Đang làm → Sẵn sàng |
| NV22 | Cập nhật khả năng phục vụ món | Bếp, quầy bia | B | Bổ sung | Báo hết món/hết bia, giới hạn số suất; không phải quản lý kho |
| NV23 | Chuyển bàn | Phục vụ, thu ngân | D | Bổ sung | Chuyển liên kết phiên, giữ nguyên order; báo vị trí mới cho bếp/quầy |
| NV24 | Ghép bàn, gộp phiên | Phục vụ, thu ngân | D | Bổ sung | Thêm bàn vào phiên hoặc gộp hai phiên; cần xác nhận, giữ lịch sử |
| NV25 | Tách phiên | Phục vụ, thu ngân | D | Bổ sung | Một nhóm tách thành hai; phân bổ món và nghĩa vụ thanh toán |
| NV26 | Kiểm đồ và trả đồ | Phục vụ, quầy bia | E | Bổ sung | Đếm đồ đã dùng, quầy xác nhận đồ trả nguyên vẹn; diễn ra trước tạm tính |
| NV27 | Tách hóa đơn | Thu ngân | E | Bổ sung | Theo món, chia đều, hoặc theo số tiền chỉ định |
| NV28 | Áp dụng giảm giá | Thu ngân, quản ca | E | Bổ sung | Vượt ngưỡng thì quản ca duyệt; ghi người và lý do |
| NV29 | Điều chỉnh, hoàn tiền sau thanh toán | Thu ngân, quản ca | E | Bổ sung | Khi phát hiện sai hóa đơn; bắt buộc quản ca duyệt |
| NV30 | Chốt ca thu ngân, đối soát tiền | Thu ngân, quản ca | F | Bổ sung | Đối chiếu theo từng phương thức, tiền cọc, đơn hủy, giảm giá; quản ca xác nhận chênh lệch |
| NV31 | Theo dõi order tại bàn | Khách hàng | B | Bổ sung | Khách quét QR của phiên để xem món đang làm, sẵn sàng, đã phục vụ; chỉ xem, không gọi món; QR theo phiên (BR-B12) |

Mã NV18–NV31 và cách chia nhóm đã chốt (mục 9, điểm 2).

## 6. Vòng đời trạng thái

Trạng thái (chép từ sơ đồ trong doc; _nghiêng_ = ngoại lệ/tùy chọn):

| Đối tượng | Luồng chính | Ngoại lệ / ghi chú |
| --- | --- | --- |
| Bàn | Trống → Có khách → **Chờ dọn** → Trống (dọn xong, NV16) | Ngừng sử dụng: trạng thái quản trị. Bàn chỉ về Trống sau khi dọn xong, không phải ngay khi thanh toán |
| Đặt bàn | Đã đặt → Đã nhận khách | _Hủy / Không đến_. Lịch đặt tách khỏi trạng thái bàn hiện tại |
| Phiên phục vụ | Đang phục vụ → Chờ thanh toán → Đã thanh toán → Đã đóng | Chờ thanh toán → Đang phục vụ khi gọi thêm sau tạm tính; Đã thanh toán → Đang phục vụ khi khách chưa rời mà gọi thêm (hóa đơn mới) |
| Dòng món | Chưa gửi → Đã gửi → Đang làm → Sẵn sàng → Đã phục vụ | _Đã hủy_ (từ mọi trạng thái trước khi phục vụ); _Đã trả_ (sau Đã phục vụ) |
| Hóa đơn | Mở → _Trả một phần_ → Đã thanh toán | _Đã điều chỉnh_ (NV29, quản ca duyệt) |

Ô nét đứt là trạng thái ngoại lệ hoặc tùy chọn. Trạng thái Chờ thanh toán của phiên và tên các trạng thái là đề xuất; nhóm chốt trước khi vẽ State Machine chính thức. Ca làm việc có vòng đời riêng (Mở → Đã bàn giao → Đã chốt), độc lập với phiên.

## 7. Quy tắc nghiệp vụ chính

Các quy tắc dưới đây là bản tóm tắt.

Bộ quy tắc đầy đủ có mã (BR) nằm ở tab [`02-quy-tac-nghiep-vu.md`](02-quy-tac-nghiep-vu.md).

### Đặt bàn và trạng thái bàn

- Lịch đặt bàn tách khỏi trạng thái hiện tại: bàn đặt lúc 19h không bị khóa từ đầu ngày.
- Không nhận hai lượt đặt chồng khung giờ trên cùng một bàn.
- Khách đến muộn được giữ bàn trong thời gian quán quy định, quá hạn thì ghi Không đến và giải phóng bàn.
- Không chuyển bàn sang Trống ngay khi thanh toán xong: khách có thể vẫn ngồi và bàn chưa dọn.

### Đổi, hủy, trả món theo trạng thái

| Trạng thái món | Cách xử lý |
| --- | --- |
| Chưa gửi bếp/quầy | Phục vụ được sửa hoặc xóa |
| Đã gửi, chưa làm | Gửi yêu cầu hủy tới bếp/quầy |
| Đang làm | Bếp/quầy xác nhận có dừng được không |
| Đã làm xong | Quản ca quyết định |
| Đã phục vụ, chưa dùng | Được trả nếu chính sách quán cho phép |
| Đã dùng | Không trả thông thường |
| Sai món, lỗi chất lượng | Ghi lý do, đổi món hoặc miễn phí |
| Đã thanh toán | Điều chỉnh hoặc hoàn tiền, cần quản ca duyệt (NV29) |

Không xóa lịch sử món đã gửi bếp hoặc đã phục vụ; mọi hủy đều lưu người làm, thời gian và lý do.

### Kiểm đồ và tính tiền

- Số lượng tính tiền = đã phục vụ − đã trả − được miễn.
- Ví dụ: phục vụ 2 két (40 chai), khách trả 5 chai nguyên, quán tính theo chai 15.000đ → tính 35 chai = 525.000đ.
- Bán nguyên két với giá riêng thì hoàn trả theo chính sách két, không mặc định quy đổi theo giá lẻ.
- Đồ trả phải được quầy bia xác nhận đã nhận lại (chống gian lận).

### Thanh toán

| Thao tác | Ý nghĩa |
| --- | --- |
| Tạm tính | Xem số tiền hiện tại, chưa thu tiền; khách vẫn gọi thêm được |
| Tách hóa đơn | Chia nghĩa vụ thanh toán thành nhiều hóa đơn |
| Thanh toán một phần | Một khách trả trước rồi về, phiên vẫn mở |
| Thanh toán hỗn hợp | Một hóa đơn trả bằng nhiều phương thức |
| Hoàn tiền | Điều chỉnh khoản đã thu, có phê duyệt |

- Phương thức: tiền mặt, chuyển khoản/VietQR, thẻ (ghi nhận), khấu trừ cọc. Không có ghi nợ khách.
- Không xác nhận chuyển khoản chỉ dựa vào ảnh chụp của khách.
- Không cho hai thu ngân cùng thanh toán một hóa đơn.
- Ngoại lệ phải xử lý: chuyển khoản chưa về, gọi thêm sau tạm tính, gọi thêm sau khi đã thanh toán (hóa đơn mới), trả thiếu, trả thừa, ghi nhận trùng, khách không đồng ý hóa đơn.

### Chuyển, ghép, tách bàn

- Chuyển bàn: chuyển liên kết phiên, không tạo lại order (tránh bếp làm trùng).
- Bàn đích đang có khách thì không tự gộp khi chưa xác nhận.
- Gộp hoặc tách phiên phải bảo toàn lịch sử order và giao dịch.

### Ca và bàn giao

Bàn giao ca khi khách vẫn đang ngồi phải kèm: bàn đang phục vụ, order chờ làm, món đã làm chưa mang ra, tiền cọc, hóa đơn chưa trả, yêu cầu đổi/hủy chưa xử lý; nếu nhân viên có thu hộ thì kèm khoản đã thu hộ và chênh lệch tiền.

### Kỹ thuật (để thiết kế hệ thống)

- Gửi lại khi mất mạng không tạo order trùng; in lại phiếu không tạo order mới.
- Bếp và quầy bia nhận yêu cầu ngay sau khi gửi.
- Ghi nhật ký mọi thao tác điều chỉnh: ai, lúc nào, lý do.

## 8. Phân tầng phạm vi

Phần phân tích đặc tả đủ 31 nghiệp vụ. Phần cài đặt chia ba tầng để vừa sức nhóm 5 người trước hạn tháng 12. Việc xếp tầng dưới đây đã chốt (mục 9, điểm 10).

| Tầng | Nghiệp vụ / chức năng |
| --- | --- |
| 1. Bắt buộc cài đặt | Nhận ca, sơ đồ bàn và trạng thái bàn, đón khách mở phiên, gọi món và gọi thêm, gửi bếp/quầy, bếp/quầy cập nhật trạng thái món, báo hết món, phục vụ, đổi/hủy món, chuyển bàn, kiểm đồ và tạm tính, thanh toán tiền mặt/chuyển khoản, dọn bàn, bàn giao ca, nhật ký thao tác, phân quyền theo vai trò, cập nhật thời gian thực cho bếp/quầy (WebSocket), chống order trùng (BR-B06) |
| 2. Nên có | Đặt bàn đầy đủ (đổi, hủy, không đến), ghép bàn, tách hóa đơn, thanh toán hỗn hợp và một phần, giảm giá có phê duyệt, chốt ca thu ngân, theo dõi order tại bàn qua QR (NV31). Thứ tự cài đặt: đặt bàn cơ bản → tách hóa đơn theo món → thanh toán hỗn hợp → ghép bàn → QR (NV31); các mục còn lại làm nếu còn giờ |
| 3. Mở rộng | Tách phiên, đặt cọc và khấu trừ cọc, hoàn tiền sau thanh toán, giới hạn số suất, QR khách tự gọi món, tích hợp hóa đơn điện tử, vận hành khi mất mạng |
| Ngoài phạm vi | Nhập hàng, quản lý kho, nhà cung cấp, lương, kế toán, giao hàng, chuỗi chi nhánh, ghi nợ khách |

**Danh mục hỗ trợ** (chỉ quản lý dữ liệu, không vẽ quy trình riêng): khu vực, bàn, thực đơn, đơn vị bán và giá, nhân viên, vai trò, ca.

### Kiến trúc đề xuất

Đề xuất: một ứng dụng web responsive, một backend **modular monolith** (một khối triển khai, chia module rõ ràng) và một cơ sở dữ liệu PostgreSQL, đóng gói bằng Docker. Kiến trúc này vừa sức nhóm 5 người và dễ vận hành ở một quán. Microservices không cần thiết vì quán chỉ có một cơ sở và thêm nhiều chi phí vận hành.

_[Sơ đồ: kiến trúc đề xuất · 4 loại thiết bị, 8 module, 1 CSDL — xem trong doc gốc]_

Mọi yêu cầu từ thiết bị đi qua lớp xác thực, phân quyền và nhật ký trước khi vào các module nghiệp vụ; dữ liệu khách chỉ nằm trong CSDL và bản sao lưu đã mã hóa.

**Các lớp**

| Lớp | Thành phần | Ghi chú |
| --- | --- | --- |
| Thiết bị | Tablet/điện thoại phục vụ, màn hình bếp và quầy bia, máy thu ngân, máy quản lý | Cùng một ứng dụng web, giao diện theo vai trò |
| Kết nối | HTTPS cho API, WebSocket cho cập nhật thời gian thực | Mã hóa kênh truyền |
| Backend | Các module nghiệp vụ + lớp dùng chung (xác thực, phân quyền, nhật ký) | Mỗi module có controller, service, repository riêng |
| Dữ liệu | PostgreSQL, sao lưu mã hóa hằng ngày | Thay đổi cấu trúc qua migration |
| Thiết bị ngoại vi | Máy in phiếu bếp/quầy, máy in hóa đơn | In lại không tạo order mới |

**Module backend** (bám theo nhóm nghiệp vụ A–F): Tài khoản và phân quyền · Danh mục (khu vực, bàn, thực đơn, đơn vị bán) · Đặt bàn · Phiên và order · Điều phối bếp/quầy · Thanh toán · Ca và đối soát · Nhật ký và báo cáo. Module chỉ gọi nhau qua giao diện service, không truy cập thẳng bảng của module khác.

**Bảo mật dữ liệu khách hàng**

- **Thu ít nhất có thể:** khách vãng lai không cần thông tin cá nhân; đặt bàn chỉ lưu tên và số điện thoại.
- **Che và giới hạn hiển thị:** phục vụ và bếp chỉ thấy tên bàn/đoàn; số điện thoại hiện đầy đủ cho người nhận đặt bàn và quản ca, còn lại che (09xx xxx 123).
- **Mã hóa:** HTTPS cho mọi kết nối; mã hóa cột số điện thoại trong CSDL; file sao lưu được mã hóa.
- **Không lưu dữ liệu thanh toán nhạy cảm:** không lưu số thẻ hay tài khoản khách, chỉ lưu phương thức, số tiền, mã giao dịch.
- **Thời hạn lưu:** thông tin liên hệ của lượt đặt bàn được xóa hoặc ẩn danh sau một thời hạn do quán quy định (đề xuất 90 ngày); số liệu doanh thu vẫn giữ.
- **Tuân thủ:** đối chiếu quy định hiện hành về bảo vệ dữ liệu cá nhân tại Việt Nam (nhóm cần tra văn bản cụ thể khi viết báo cáo).

**Bảo mật truy cập và chống gian lận**

- Mỗi nhân viên một tài khoản; trên thiết bị dùng chung đăng nhập nhanh bằng mã PIN cá nhân, tự khóa khi không dùng.
- Mật khẩu và PIN lưu dạng băm (bcrypt hoặc Argon2), khóa tạm sau nhiều lần nhập sai.
- Phân quyền theo vai trò (RBAC), kiểm tra ở backend chứ không chỉ ẩn nút trên giao diện; thao tác nhạy cảm (hủy món đã làm, giảm giá, hoàn tiền) cần PIN quản ca.
- Nhật ký thao tác chỉ ghi thêm, không sửa hay xóa; ghi ai, lúc nào, trên thiết bị nào, giá trị trước/sau, lý do.

**Tiện lợi khi vận hành**

- Không cài đặt trên thiết bị: mở trình duyệt là dùng, giao diện tự thay đổi theo vai trò.
- Bếp và quầy bia nhận order ngay qua WebSocket; phục vụ thấy món sẵn sàng trên sơ đồ bàn.
- Order gửi kèm mã chống trùng (idempotency key): mất mạng rồi gửi lại không tạo order mới.
- Hóa đơn dùng khóa lạc quan (cột phiên bản): hai thu ngân không thanh toán trùng.

**Dễ quản lý và bảo trì**

- Triển khai bằng Docker Compose: một lệnh chạy cả hệ thống; cấu hình qua biến môi trường, không ghi mật khẩu vào mã nguồn.
- Thay đổi CSDL qua migration có phiên bản (Flyway hoặc công cụ tương đương).
- Quy tắc nghiệp vụ nằm trong lớp service, có kiểm thử tự động theo 31 kịch bản nghiệm thu ở mục 10.
- Tham số chính sách quán (thời gian giữ bàn, ngưỡng giảm giá, chính sách trả bia) lưu trong bảng cấu hình, quản lý sửa được, không phải sửa mã.
- Ghi log và kiểm tra tình trạng (health check); sao lưu tự động và có hướng dẫn khôi phục.

**Vị trí máy chủ (đã chọn): đặt tại quán, trong mạng nội bộ.** Hệ thống vẫn chạy khi mất internet, demo không phụ thuộc mạng ngoài, và dữ liệu khách nằm tại quán. Đổi lại, quán phải tự lo máy chủ và sao lưu, nên thiết kế cần thêm:

- **Mạng:** Wi-Fi riêng cho thiết bị nhân viên, tách khỏi Wi-Fi của khách.
- **HTTPS nội bộ:** dùng chứng chỉ tự cấp cho mạng nội bộ (ví dụ tạo bằng mkcert) và cài chứng chỉ gốc vào các thiết bị của quán.
- **Sao lưu ra ngoài máy chủ:** bản sao lưu mã hóa hằng ngày chép ra ổ cứng ngoài hoặc lưu trữ đám mây, để hỏng máy không mất dữ liệu.
- **Điện:** nên có bộ lưu điện (UPS) cho máy chủ và bộ phát Wi-Fi.
- **Truy cập từ xa** cho chủ quán: ngoài phạm vi; nếu cần sau này thì dùng VPN, không mở cổng ra internet.

**Cách demo:** một laptop chạy Docker Compose làm máy chủ; điện thoại và laptop khác vào cùng Wi-Fi hoặc hotspot, mở trình duyệt theo địa chỉ IP nội bộ của máy chủ, mỗi máy đóng một vai (phục vụ, bếp/quầy, thu ngân, quản lý). Không cần internet.

**Công nghệ gợi ý:** frontend React hoặc Vue; backend Spring Boot hoặc Node.js (NestJS); PostgreSQL. Chọn theo ngôn ngữ nhóm quen nhất.

**Biểu đồ cần có:** Activity (có swimlane) cho quy trình độc lập; Use Case toàn hệ thống; Sequence cho nghiệp vụ nhiều thành phần (gửi bếp, thanh toán, chuyển bàn); State Machine cho bàn, đặt bàn, phiên, dòng món, hóa đơn; Class Diagram; ERD.

## 9. Điểm cần thống nhất

Cả nhóm chốt các điểm này trước khi viết Business Rules và vẽ UML. Điểm 1–5 ảnh hưởng nhiều nhất tới thiết kế dữ liệu. Đổi trạng thái hoặc bình luận trực tiếp vào từng dòng.

| # | Vấn đề | Đề xuất hiện tại | Trạng thái |
| --- | --- | --- | --- |
| 1 | Kiến trúc và công nghệ (bảo mật dữ liệu khách, tiện lợi, dễ quản lý và bảo trì) | Xem phần Kiến trúc đề xuất ở mục 8; nhóm xem lại và đối chiếu yêu cầu cài đặt của thầy | Đã chốt |
| 2 | Cách đánh số và chia nhóm nghiệp vụ | Giữ NV01–NV17, bổ sung NV18–NV31, cột nhóm A–F | Đã chốt |
| 3 | Mô hình Bàn – Phiên – Order – Hóa đơn | Dùng mô hình tách rời ở mục 3 | Đã chốt |
| 4 | Đơn vị bán và chính sách trả bia (theo chai hay theo két) | Nhiều đơn vị mỗi món; trả chai nguyên vẹn; két giá riêng theo chính sách riêng | Đã chốt |
| 5 | Phạm vi thanh toán (tách bill 3 kiểu, trả một phần, hỗn hợp, đặt cọc, hoàn tiền) | Đặc tả đủ; cài đặt theo tầng ở mục 8 | Đã chốt |
| 6 | Ai thu tiền | Thu ngân chịu trách nhiệm; phục vụ thu hộ nếu được phân quyền | Đã chốt |
| 7 | Đặt bàn: thời gian giữ bàn, có đặt cọc không | Giữ 15–30 phút; đặt cọc ở tầng mở rộng | Đã chốt |
| 8 | Ngưỡng giảm giá, hủy món cần quản ca duyệt | Đã đặt ở tab Quy tắc nghiệp vụ: P05 (≤ 5% và ≤ 50.000đ), BR-C04, BR-C10 | Đã chốt |
| 9 | Ma trận phân quyền 6 vai trò | Đã làm lại ở tab Quy tắc nghiệp vụ, nhóm G | Đã chốt |
| 10 | Phân tầng phạm vi cài đặt | Theo bảng mục 8 | Đã chốt |
| 11 | Swimlane trong biểu đồ hoạt động | Khách, phục vụ, bếp, quầy bia, thu ngân, quản ca, hệ thống (khi cần) | Đã chốt |
| 12 | Bài mô hình quan hệ hạn chế và biểu đồ NV05/07/13/14 đang làm | Giữ đúng mức bài cơ bản; bản mở rộng làm riêng cho bài lớn | Đã chốt |

**Mới phát sinh (thuế, xem nhóm H ở tab** **[`02-quy-tac-nghiep-vu.md`](02-quy-tac-nghiep-vu.md)****):**

- [x] Giá niêm yết đã gồm thuế GTGT (đã chốt: đã gồm)
- [ ] Quán tính thuế theo phương pháp khấu trừ hay tỷ lệ % doanh thu (đề xuất: khấu trừ khi demo, hệ thống hỗ trợ cả hai)
- [ ] Đưa xuất dữ liệu hóa đơn điện tử lên tầng "Nên có" thay vì "Mở rộng", vì quán bia hơi vừa và lớn thường thuộc diện bắt buộc

## 10. Kịch bản nghiệm thu và bước tiếp theo

Dùng 31 kịch bản dưới đây để thử đặc tả: tick khi quy trình đã xử lý được tình huống; chưa xử lý được thì xem lại nghiệp vụ liên quan.

### Đón khách và đặt bàn

- [ ] Khách đến trực tiếp khi còn bàn
- [ ] Khách đến khi hết bàn
- [ ] Đoàn 30 người đặt nhiều bàn
- [ ] Khách đặt bàn đến muộn hoặc không đến
- [ ] Khách thay đổi số người

### Gọi món và phục vụ

- [ ] Hai nhân viên cùng gọi món cho một bàn
- [ ] Một món chỉ phục vụ được một phần
- [ ] Khách gọi thêm bia nhiều lần
- [ ] Khách đổi món đang chế biến
- [ ] Bếp hoặc quầy bia báo hết món sau khi đã nhận order
- [ ] Nhân viên mang nhầm món
- [ ] Khách trả lại bia chưa mở
- [ ] Khách quét QR xem món của bàn đang ở đâu; QR của phiên đã đóng không xem được nữa

### Thay đổi bàn

- [ ] Khách chuyển bàn khi món đang chế biến
- [ ] Ghép nhiều bàn cho một đoàn
- [ ] Hai nhóm đang ăn muốn gộp chung
- [ ] Một nhóm tách thành hai nhóm

### Thanh toán

- [ ] Kiểm đồ và điều chỉnh trước khi tính tiền
- [ ] Một khách thanh toán trước rồi rời bàn
- [ ] Chia đều hoặc tách bill theo món
- [ ] Thanh toán kết hợp tiền mặt và chuyển khoản
- [ ] Khách gọi thêm sau khi nhận phiếu tạm tính
- [ ] Chuyển khoản chưa thành công
- [ ] Hai thu ngân thao tác trên cùng hóa đơn
- [ ] Khách thanh toán xong nhưng chưa rời bàn, gọi thêm vài cốc
- [ ] Phát hiện sai hóa đơn sau khi thanh toán

### Vận hành

- [ ] Nhân viên hết ca nhưng khách vẫn đang ăn
- [ ] Ca sau tiếp nhận yêu cầu chưa xử lý
- [ ] Mất mạng trong lúc gửi order
- [ ] Gửi lại yêu cầu không tạo order trùng
- [ ] Quản ca kiểm tra lịch sử hủy món và chênh lệch tiền

### Bước tiếp theo

1. Chốt 2 điểm thuế còn mở ở mục 9 (điểm 1–12 và giá niêm yết gồm thuế đã chốt).
2. Viết bộ Business Rules có mã cho từng nhóm A–H (đã xong, tab Quy tắc nghiệp vụ).
3. Viết đặc tả từng nghiệp vụ: điều kiện bắt đầu/kết thúc, luồng chính, luồng thay thế, ngoại lệ, quy tắc áp dụng.
4. Lập ma trận truy vết NV01–NV17 với nghiệp vụ của nhóm.
5. Vẽ biểu đồ trạng thái, rồi biểu đồ hoạt động, use case, ERD.

### Nguồn tham khảo

Quy trình tổng hợp từ tài liệu nhà cung cấp phần mềm POS, chưa khảo sát trực tiếp tại quán: [VietPOS – POS bia hơi](https://vietpos.com/giai-phap/bia) · [POS365 – Kinh nghiệm mở quán bia hơi](https://www.pos365.vn/mo-quan-bia-hoi-5722.html) · [KiotViet – Phần mềm tính tiền quán bia hơi](https://www.kiotviet.vn/phan-mem-tinh-tien-quan-bia-hoi-quan-nhau-order-thanh-toan-in-hoa-don-ngay-tren-dien-thoai/) · [Quán Số – Quy trình phục vụ tại bàn](https://quanso.vn/chi-tiet/quy-trinh-phuc-vu-voi-phuong-thuc-thanh-toan-tai-ban) · [Sapo – Quy trình quản lý nhà hàng](https://www.sapo.vn/blog/quy-trinh-quan-ly-nha-hang-chuyen-nghiep)

---
_Xuất từ Claude Doc: https://claude.ai/artifact/VugDxhqJsZEFfoRrGc3zCf — doc là bản gốc; sửa ở doc rồi xuất lại._
