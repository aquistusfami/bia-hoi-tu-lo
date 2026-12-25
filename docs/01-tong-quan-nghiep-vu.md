# Tổng quan nghiệp vụ – Hệ thống quản lý phục vụ bàn nhà hàng bia hơi

Cập nhật: 25/12/2026

## 1. Đề bài và phạm vi

**Đề bài:** Phân tích, thiết kế và xây dựng hệ thống thông tin quản lý phục vụ bàn tại một nhà hàng bia hơi.

Hệ thống quản lý và điều phối toàn bộ vòng đời phục vụ tại bàn, từ đặt bàn tới bàn giao ca. Đối tượng là quán bia hơi một cơ sở, quy mô vừa và lớn, nhiều khu vực, nhiều thiết bị.

Điểm khác so với phần mềm quán ăn thông thường:

- Khách đi theo đoàn đông, một đoàn có thể dùng nhiều bàn.
- Đồ uống được gọi liên tục cả tối, bán theo nhiều đơn vị (cốc, ca, lít, tháp, chai, két).
- Có kiểm đồ và trả đồ chưa dùng trước khi tính tiền.
- Thường xuyên chuyển, ghép, tách bàn.
- Thanh toán linh hoạt: tách bill, trả trước một phần, nhiều phương thức.
- Bàn giao ca khi khách vẫn đang ngồi.

17 nghiệp vụ NV01–NV17 thầy giao là bài cơ bản. Nhóm giữ chúng làm lõi, chuẩn hóa và bổ sung các nghiệp vụ còn thiếu theo vận hành thực tế.

### Cách các quán đang làm và hệ thống thay đổi gì

Tổng hợp từ nguồn công khai, tra ngày 25/12/2026. Tự Do là quán nhậu, không phải quán bia hơi, nhưng cách phục vụ gần giống.

| Bước | Cách làm thấy được | Lỗi đã xảy ra | Hệ thống xử lý |
| --- | --- | --- | --- |
| Ghi món | Ghi lên tờ giấy của bàn, có quán nhập lại vào máy hoặc điện thoại. Phiếu Thu Hằng in sẵn ô ghi số bia từng lượt | [152 ca bia trên tạm tính, tờ tại bàn ghi 42](https://tienphong.vn/nha-hang-o-ha-noi-noi-gi-khi-bi-khach-to-ke-khong-len-toi-110-ca-bia-bill-hon-18-trieu-dong-post1779175.tpo); quán nói do nhập nhầm, khách cho là kê khống | Phục vụ ghi một lần trên thiết bị, thu ngân dùng lại, không nhập lại (BR-B04, BR-E03) |
| Mang món | Đối chiếu với tờ của bàn, món nào ra thì đánh dấu | Mang nhầm bàn, quên món | Ghi phục vụ theo từng dòng món; báo món xong, đánh dấu bàn có món chậm (BR-C01, BR-B09) |
| Ghép bàn | Báo số bàn cho kế toán gộp | [Khách bị tính món của bàn khác](https://www.tiktok.com/@tuantudo86/video/7546828075145727239) vì báo miệng | Phục vụ ghép trên sơ đồ bàn, mọi màn thấy cùng danh sách bàn (BR-D03, BR-D04) |
| Trả đồ | Thu lại đồ chưa dùng, ghi số trả lên tờ của bàn | [Dùng 12 chai, tạm tính ghi 18](https://www.tiktok.com/@tuantudo86/video/7546175044406218002) vì báo trả qua nhóm chat và tin bị trôi | Ghi số trả trên thiết bị, quầy bia xác nhận trước khi lập tạm tính (BR-C08) |
| Kiểm đồ | Tự Do in phiếu kiểm đồ không có giá cho khách soát | Khách ngồi lâu, khó tự nhớ số bia | Phiếu kiểm đồ không giá, ghi từng lượt gọi (BR-E02) |
| Tạm tính | In cho khách xem, đồng ý mới xuất hóa đơn. [Hải Xồm](https://www.tiktok.com/@chamlaixiu/video/7642367344425143573) ghi "in lần 2"; Tự Do chỉ in một lần, in lại phải duyệt | | Ghi số lần in và người in vào nhật ký, không cần duyệt (BR-E05) |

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

- Quán lớn có thể tách người ghi món và người bưng món. Hai việc này cùng thuộc vai trò phục vụ: người bưng dùng màn Mang món, không cần là người đã ghi order.
- Lễ tân không là tác nhân riêng: quyền nhận đặt bàn cấp cho phục vụ hoặc thu ngân.
- Trong UML, hệ thống POS là chính hệ thống nhóm xây dựng nên không phải actor. Khách là tác nhân nghiệp vụ, có làn riêng trong biểu đồ hoạt động. Đặt bàn, gọi món, kiểm đồ, thanh toán đều do nhân viên ghi nhận, nên khách không là tác nhân của các use case đó. Khách chỉ là tác nhân hệ thống của một use case: theo dõi order tại bàn bằng QR (NV31, BR-B12). Gọi món qua QR vẫn thuộc tầng Mở rộng.
- Ma trận phân quyền chi tiết cho 6 vai trò nằm ở tab Quy tắc nghiệp vụ, nhóm G.

## 3. Khái niệm cốt lõi

Không gắn cố định một bàn với một order và một hóa đơn. Ví dụ một đoàn dùng 3 bàn, gọi món 5 lần và trả bằng 2 hóa đơn. Tách các khái niệm dưới đây giúp xử lý gọi thêm, chuyển/ghép bàn, tách bill, trả trước và bàn giao ca.

| Khái niệm | Ý nghĩa | Quan hệ |
| --- | --- | --- |
| Khu vực | Nhóm bàn do một nhân viên phụ trách trong ca | 1 khu vực có nhiều bàn |
| Bàn | Một chỗ ngồi có mã riêng trên sơ đồ: cả bàn vật lý, hoặc một phần của bàn dài được chia (3A, 3B; BR-A13), có sức chứa và trạng thái hiện tại | Thuộc tối đa 1 phiên đang mở tại một thời điểm |
| Đặt bàn | Lịch hẹn trong tương lai của một khách/đoàn | Giữ 1 hoặc nhiều bàn trong một khung giờ |
| Phiên phục vụ | Một lượt khách ngồi từ lúc đón tới lúc rời bàn | Dùng 1 hoặc nhiều bàn, có nhiều order và hóa đơn |
| Order (lượt gọi) | Một lần gọi món gửi đi bếp/quầy | Thuộc 1 phiên, gồm nhiều dòng món |
| Dòng món | Một món với đơn vị bán, số lượng và trạng thái riêng | Chuyển tới bếp hoặc quầy bia |
| Hóa đơn | Nghĩa vụ thanh toán của một phần hoặc cả phiên | 1 phiên có 1 hoặc nhiều hóa đơn |
| Giao dịch thanh toán | Một lần thu tiền theo một phương thức | 1 hóa đơn có nhiều giao dịch (thanh toán hỗn hợp) |
| Ca làm việc | Khoảng thời gian làm việc của nhân viên | Độc lập với phiên: phiên có thể kéo qua nhiều ca |

**Số lượng trên mỗi dòng món cần phân biệt:** đã gọi, đã gửi bếp/quầy, đã chuẩn bị, đã phục vụ, đã hủy, đã trả, được miễn, tính tiền.

**Đơn vị bán:** một món có nhiều đơn vị, mỗi đơn vị có giá và quy cách riêng. Ví dụ bia hơi bán theo cốc, ca, lít, tháp; bia chai theo chai, két; đồ ăn theo đĩa, suất; lẩu theo nồi; lạc theo đĩa hoặc gói. Mỗi đơn vị khai báo có được trả lại khi chưa dùng hay không (P07).

## 4. Quy trình tổng thể

_[Sơ đồ: quy trình tổng thể · 9 bước chính, 4 nhóm việc song song — xem trong [bản cũ trên Claude Doc](https://claude.ai/artifact/VugDxhqJsZEFfoRrGc3zCf)]_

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
| NV26 | Kiểm đồ và trả đồ | Phục vụ, quầy bia | E | Bổ sung | Đọc món đã dùng cho khách xác nhận kèm phiếu kiểm đồ không có giá, quầy xác nhận đồ trả nguyên vẹn; diễn ra trước tạm tính |
| NV27 | Tách hóa đơn | Thu ngân | E | Bổ sung | Theo món, chia đều, hoặc theo số tiền chỉ định |
| NV28 | Áp dụng giảm giá | Thu ngân, quản ca | E | Bổ sung | Vượt ngưỡng thì quản ca duyệt; ghi người và lý do |
| NV29 | Điều chỉnh, hoàn tiền sau thanh toán | Thu ngân, quản ca | E | Bổ sung | Khi phát hiện sai hóa đơn; bắt buộc quản ca duyệt |
| NV30 | Chốt ca thu ngân, đối soát tiền | Thu ngân, quản ca | F | Bổ sung | Đối chiếu theo từng phương thức, tiền cọc, đơn hủy, giảm giá; quản ca xác nhận chênh lệch |
| NV31 | Theo dõi order tại bàn | Khách hàng | B | Bổ sung | Khách quét QR của phiên để xem món đang làm, sẵn sàng, đã phục vụ; chỉ xem, không gọi món; QR theo phiên (BR-B12) |

Mã NV18–NV31 và cách chia nhóm đã chốt (mục 9, điểm 2).

### Danh sách use case và ma trận NV → UC

Đề xuất cho việc 1 (tab Phân công); nhóm chốt rồi mới tách việc. Một use case là một mục tiêu trọn vẹn của tác nhân khi dùng hệ thống, nên một use case có thể gom nhiều nghiệp vụ. ★ là use case chính, vẽ đủ biểu đồ (việc 6–7); các use case còn lại chỉ cần đặc tả ngắn. Cột Tầng theo mục 8.

| Mã | Use case | Tác nhân chính | NV | Tầng | Phụ trách |
| --- | --- | --- | --- | --- | --- |
| UC-A01 | Tiếp nhận đặt bàn | Phục vụ, thu ngân | NV18 | Nên có, ưu tiên 1 | TV2 |
| UC-A02 | Thay đổi, hủy đặt bàn | Phục vụ, thu ngân | NV19 | Nên có | TV2 |
| UC-A03 | Xử lý khách đặt đến muộn, không đến | Phục vụ, quản ca | NV20 | Nên có | TV2 |
| UC-A04 ★ | Đón khách, mở phiên | Phục vụ | NV02 | Bắt buộc | TV2 |
| UC-B01 ★ | Gọi món, gọi thêm, gửi bếp/quầy | Phục vụ | NV03, NV04, NV05, NV09 | Bắt buộc | TV3 |
| UC-B02 ★ | Chế biến, cập nhật trạng thái món | Bếp, quầy bia | NV21 | Bắt buộc | TV3 |
| UC-B03 | Báo hết món | Bếp, quầy bia | NV22, NV06 | Bắt buộc | TV3 |
| UC-B04 | Theo dõi khu vực và món sẵn sàng | Phục vụ | NV12 | Bắt buộc | TV3 (màn hình sơ đồ bàn: TV2) |
| UC-B05 | Theo dõi order tại bàn qua QR | Khách hàng | NV31 | Nên có, ưu tiên 5 | TV3 |
| UC-C01 ★ | Phục vụ món | Phục vụ | NV07 | Bắt buộc | TV5 |
| UC-C02 ★ | Đổi, hủy món, xử lý sự cố món | Phục vụ, thu ngân, bếp/quầy, quản ca | NV06, NV10, NV11 | Bắt buộc | TV5 |
| UC-D01 ★ | Chuyển bàn | Phục vụ, thu ngân | NV23 | Bắt buộc | TV2 |
| UC-D02 | Ghép bàn, gộp phiên | Phục vụ, thu ngân | NV24 | Nên có, ưu tiên 4 | TV2 |
| UC-D03 | Tách phiên | Phục vụ, thu ngân | NV25 | Mở rộng (chỉ đặc tả) | TV2 |
| UC-E01 ★ | Kiểm đồ, lập tạm tính | Phục vụ, quầy bia, thu ngân | NV13, NV26 | Bắt buộc | TV4 |
| UC-E02 ★ | Thanh toán | Thu ngân | NV14 | Bắt buộc với tiền mặt, chuyển khoản; hỗn hợp: Nên có, ưu tiên 3; một phần: Nên có | TV4 |
| UC-E03 | Tách hóa đơn | Thu ngân | NV27 | Nên có, ưu tiên 2 (theo món) | TV4 |
| UC-E04 | Áp dụng giảm giá | Thu ngân, quản ca | NV28 | Nên có | TV4 |
| UC-E05 | Điều chỉnh, hoàn tiền sau thanh toán | Thu ngân, quản ca | NV29 | Mở rộng (chỉ đặc tả) | TV4 |
| UC-F01 | Nhận ca, nhận khu vực | Mọi nhân viên | NV01 | Bắt buộc | TV1 |
| UC-F02 ★ | Bàn giao, kết thúc ca | Mọi nhân viên, quản ca duyệt | NV17 | Bắt buộc | TV1 |
| UC-F03 | Chốt ca thu ngân, đối soát tiền | Thu ngân, quản ca | NV30 | Nên có | TV1 |
| UC-F04 | Kết thúc phiên | Phục vụ, thu ngân | NV15 | Bắt buộc | TV2 |
| UC-F05 | Dọn bàn | Phục vụ, thu ngân | NV16 | Bắt buộc | TV2 |
| UC-G01 | Đăng nhập bằng tài khoản hoặc PIN | Mọi nhân viên | – | Bắt buộc (đã có mẫu) | TV1 |
| UC-G02 | Quản lý tài khoản, vai trò | Quản lý | – | Bắt buộc | TV1 |
| UC-G03 | Quản lý danh mục và tham số | Quản lý | – | Bắt buộc | TV2 (khu vực, bàn), TV3 (thực đơn, đơn vị bán), TV1 (ca, tham số P) |
| UC-G04 | Phê duyệt bằng PIN quản ca | Quản ca | NV10, NV11, NV15, NV17, NV28–NV30 | Bắt buộc | TV1 |
| UC-G05 | Xem nhật ký thao tác | Quản ca | – | Bắt buộc | TV1 |
| UC-H01 | Quản lý thuế suất theo nhóm món, xem doanh thu theo nhóm thuế | Quản lý | – (nhóm H) | Bắt buộc | TV4 |

**Quan hệ giữa các use case** (dùng cho biểu đồ use case tổng thể, việc 2):

- UC-G04 «extend» UC-C02 (hủy món từ Sẵn sàng trở đi, miễn tiền), UC-E04 (giảm giá vượt P05), UC-E05, UC-F02 và UC-F03 (quản ca duyệt kết thúc ca, chốt ca thu ngân), UC-F04 (khách bỏ về, đóng phiên thất thu, BR-E16); ghi riêng người duyệt và người thực hiện (BR-G04).
- Đăng nhập là tiền điều kiện của mọi use case nhân viên, không vẽ «include» tới từng use case.
- Khách hàng chỉ là tác nhân của UC-B05; các việc khác của khách do nhân viên ghi nhận (mục 2).
- Không thành use case riêng: NV03 Tư vấn món nằm trong UC-B01 (thực đơn chỉ hiện món còn phục vụ được); NV08 Chăm sóc bàn làm tay, không ghi vào hệ thống (BR-C11).
- Đủ 31 nghiệp vụ: 30 nghiệp vụ thuộc ít nhất một use case, riêng NV08 không có use case như trên.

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
| Đang làm | Bếp/quầy xác nhận có dừng được không; không dừng được mà khách vẫn hủy thì xử lý như món đã làm xong |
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
- Trả được chai, lon còn nguyên nắp và hàng đóng gói chưa bóc. Ví dụ: bàn để sẵn 6 gói lạc, khách bóc 4 gói thì trả 2 gói, tính tiền 4 gói.
- Khách soát phiếu kiểm đồ không có giá trước, rồi mới xem tạm tính. Phiếu ghi số lượng theo từng lượt gọi để khách dò lại được.

### Thanh toán

| Thao tác | Ý nghĩa |
| --- | --- |
| Tạm tính | Xem số tiền hiện tại, chưa thu tiền; khách vẫn gọi thêm được; in lại thì phiếu ghi "In lần N" |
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
| 1. Bắt buộc cài đặt | Nhận ca, sơ đồ bàn và trạng thái bàn, đón khách mở phiên, gọi món và gọi thêm, gửi bếp/quầy, bếp/quầy cập nhật trạng thái món, báo hết món, phục vụ, đổi/hủy món, chuyển bàn, kiểm đồ và tạm tính, thanh toán tiền mặt/chuyển khoản, dọn bàn, bàn giao ca, nhật ký thao tác, phân quyền theo vai trò, cập nhật thời gian thực cho bếp/quầy (WebSocket), chống order trùng (BR-B06), thuế GTGT theo nhóm món có ngày hiệu lực: tách thuế trên hóa đơn theo phương pháp khấu trừ, báo cáo doanh thu theo nhóm thuế (nhóm H) |
| 2. Nên có | Đặt bàn đầy đủ (đổi, hủy, không đến), ghép bàn, tách hóa đơn, thanh toán hỗn hợp và một phần, giảm giá có phê duyệt, chốt ca thu ngân, theo dõi order tại bàn qua QR (NV31). Thứ tự cài đặt: đặt bàn cơ bản → tách hóa đơn theo món → thanh toán hỗn hợp → ghép bàn → QR (NV31); các mục còn lại làm nếu còn giờ |
| 3. Mở rộng | Tách phiên, đặt cọc và khấu trừ cọc, hoàn tiền sau thanh toán, giới hạn số suất, QR khách tự gọi món, tích hợp hóa đơn điện tử, vận hành khi mất mạng |
| Ngoài phạm vi | Nhập hàng, quản lý kho, nhà cung cấp, lương, kế toán, giao hàng, chuỗi chi nhánh, ghi nợ khách |

**Danh mục hỗ trợ** (chỉ quản lý dữ liệu, không vẽ quy trình riêng): khu vực, bàn, thực đơn, đơn vị bán và giá, nhân viên, vai trò, ca.

### Kiến trúc đề xuất

Đề xuất: một ứng dụng web responsive, một backend **modular monolith** (một khối triển khai, chia module rõ ràng) và một cơ sở dữ liệu PostgreSQL, đóng gói bằng Docker. Kiến trúc này vừa sức nhóm 5 người và dễ vận hành ở một quán. Microservices không cần thiết vì quán chỉ có một cơ sở và thêm nhiều chi phí vận hành.

_[Sơ đồ: kiến trúc đề xuất · 4 loại thiết bị, 8 module, 1 CSDL — xem [`uml/kien-truc-goi.puml`](uml/kien-truc-goi.puml)]_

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
- **Tuân thủ:** đối chiếu Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 và Nghị định 356/2025/NĐ-CP, cùng có hiệu lực từ 01/01/2026 ([luật](https://chinhphu.vn/?pageid=27160&docid=214590&classid=1&typegroupid=3), [nghị định](https://vanban.chinhphu.vn/?pageid=27160&docid=216387)); khi nhận đặt bàn, báo khách số điện thoại chỉ dùng để liên hệ về lượt đặt và được xóa theo thời hạn lưu ở trên.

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

**Chỉ tiêu phi chức năng (đo được, dùng khi nghiệm thu)**

Giả định tải để thiết kế và kiểm thử: quán 100 bàn, 40 thiết bị đăng nhập cùng lúc, giờ cao điểm 600 lượt gửi order mỗi giờ. Các số này cần xác nhận khi phỏng vấn quán (mục 9).

| Mã | Chỉ tiêu | Cách kiểm |
| --- | --- | --- |
| NFR01 | Order gửi đi hiện trên màn hình bếp/quầy trong ≤ 2 giây ở 95% lượt gửi, với tải giả định | Script gửi order tự động; so giờ máy chủ lúc nhận order và lúc đẩy qua WebSocket |
| NFR02 | Thao tác thường (mở bàn, thêm món, đổi trạng thái món) phản hồi ≤ 1 giây | Đo trên điện thoại tầm trung qua Wi-Fi của quán |
| NFR03 | Gọi một món ≤ 3 chạm trước bước xác nhận đọc lại; gọi lại một dòng bia đã gọi chỉ cần 1 chạm cộng xác nhận (BR-B04) | Đếm số chạm theo kịch bản 8 ở mục 10 |
| NFR04 | Mất Wi-Fi: ứng dụng tự kết nối lại trong ≤ 10 giây; order gửi lại không bị trùng (BR-B06); màn hình bếp/quầy tải lại đủ phiếu đang chờ | Tắt Wi-Fi của thiết bị giữa lúc gửi order |
| NFR05 | Máy chủ khởi động lại thì chạy lại trong ≤ 3 phút, không mất order đã gửi hay giao dịch đã ghi | Tắt container giữa buổi demo rồi chạy lại |
| NFR06 | Mọi quy tắc tính tiền và thuế (BR-E03, BR-E06, BR-E07, BR-H03, BR-H06) có kiểm thử tự động và đều đạt | Chạy bộ kiểm thử tự động trước khi merge |
| NFR07 | Chạy trên trình duyệt của điện thoại Android/iOS, tablet bếp/quầy và laptop thu ngân; không cài ứng dụng | Thử trên 3 loại thiết bị |
| NFR08 | Nhân viên mới làm được luồng mở bàn → gọi món → phục vụ sau ≤ 15 phút hướng dẫn | Thử với 2 người ngoài nhóm |
| NFR09 | Chữ ≥ 16px, nút bấm ≥ 44px; trạng thái bàn và món phân biệt bằng cả màu và chữ, đọc được trong quán tối và ồn | Kiểm từng màn hình theo danh sách này |

**Vị trí máy chủ (đã chọn): đặt tại quán, trong mạng nội bộ.** Hệ thống vẫn chạy khi mất internet, demo không phụ thuộc mạng ngoài, và dữ liệu khách nằm tại quán. Đổi lại, quán phải tự lo máy chủ và sao lưu, nên thiết kế cần thêm:

- **Mạng:** Wi-Fi riêng cho thiết bị nhân viên, tách khỏi Wi-Fi của khách.
- **HTTPS nội bộ:** dùng chứng chỉ tự cấp cho mạng nội bộ (ví dụ tạo bằng mkcert) và cài chứng chỉ gốc vào các thiết bị của quán.
- **Sao lưu ra ngoài máy chủ:** bản sao lưu mã hóa hằng ngày chép ra ổ cứng ngoài hoặc lưu trữ đám mây, để hỏng máy không mất dữ liệu.
- **Điện:** nên có bộ lưu điện (UPS) cho máy chủ và bộ phát Wi-Fi.
- **Truy cập từ xa** cho chủ quán: ngoài phạm vi; nếu cần sau này thì dùng VPN, không mở cổng ra internet.

**Khi hệ thống gặp sự cố** (máy chủ đặt tại quán là điểm hỏng duy nhất, nên quán cần quy trình làm tay; quy trình dưới đây chỉ dùng chức năng sẵn có, chế độ chạy khi mất mạng vẫn thuộc tầng Mở rộng):

1. **Một thiết bị mất Wi-Fi:** đổi sang thiết bị khác, đăng nhập bằng PIN; order đã bấm gửi tự gửi lại khi có mạng, không tạo order trùng (BR-B06).
2. **Máy chủ hoặc mạng nội bộ dừng quá 5 phút:** quản ca cho chuyển sang phiếu order giấy in sẵn (bàn, món, đơn vị, số lượng, giờ, người ghi); bếp/quầy làm theo phiếu; thu ngân tính tiền theo bảng giá in sẵn.
3. **Hệ thống chạy lại:** các phiên mở trước sự cố vẫn còn trong CSDL. Phục vụ nhập bù phiếu giấy vào đúng phiên trước khi lập tạm tính, ghi chú "nhập bù"; bếp/quầy chuyển ngay các dòng này tới Sẵn sàng, phục vụ xác nhận đã phục vụ. Phiên đã thu tiền bằng giấy thì thu ngân ghi giao dịch theo phiếu thu rồi kết thúc phiên.
4. **Phiên mở và đóng trọn trong lúc dừng:** không nhập lại; giữ phiếu giấy và phiếu thu, thu ngân ghi vào biên bản chốt ca để quản ca đối chiếu chênh lệch (BR-F07).
5. **Mất điện:** bộ lưu điện cho máy chủ và bộ phát Wi-Fi cần giữ được ít nhất 15 phút, đủ để chuyển sang phiếu giấy và tắt máy chủ an toàn.
6. **Hỏng hẳn máy chủ:** khôi phục bản sao lưu gần nhất sang máy khác theo hướng dẫn khôi phục (BR-G11). Dữ liệu sau bản sao lưu đó bị mất; các phiên đang phục vụ lập lại từ phiếu bếp/quầy và hóa đơn đã in.

**Cách demo:** một laptop chạy Docker Compose làm máy chủ; điện thoại và laptop khác vào cùng Wi-Fi hoặc hotspot, mở trình duyệt theo địa chỉ IP nội bộ của máy chủ, mỗi máy đóng một vai (phục vụ, bếp/quầy, thu ngân, quản lý). Không cần internet.

**Công nghệ gợi ý:** frontend React hoặc Vue; backend Spring Boot hoặc Node.js (NestJS); PostgreSQL. Chọn theo ngôn ngữ nhóm quen nhất.

**Biểu đồ cần có:** Activity (có swimlane) cho quy trình độc lập; Use Case toàn hệ thống; Sequence cho nghiệp vụ nhiều thành phần (gửi bếp, thanh toán, chuyển bàn); State Machine cho bàn, đặt bàn, phiên, dòng món, hóa đơn, ca, giao dịch thanh toán; biểu đồ lớp phân tích (biên/điều khiển/thực thể) cho use case chính; Class Diagram thiết kế; biểu đồ gói (8 module) và biểu đồ triển khai (máy chủ tại quán, thiết bị truy cập qua LAN); ERD.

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
- [x] Quán tính thuế theo phương pháp khấu trừ hay tỷ lệ % doanh thu (đã chốt: cài đặt theo phương pháp khấu trừ)
- [x] Đưa xuất dữ liệu hóa đơn điện tử lên tầng "Nên có" thay vì "Mở rộng", vì quán bia hơi vừa và lớn thường thuộc diện bắt buộc (đã chốt: giữ ở tầng Mở rộng, chỉ nêu trong báo cáo)

**Giả định cần xác nhận tại quán**

Quy trình trong tài liệu này tổng hợp từ tài liệu của nhà cung cấp phần mềm POS, chưa khảo sát trực tiếp tại quán. Ngày 25/12/2026 nhóm đối chiếu các giả định với báo chí, video và đánh giá công khai của khách. Cột "Còn phải hỏi" là phần nguồn công khai không trả lời được, cần người làm ở quán xác nhận. Câu trả lời khác giả định thì sửa giá trị tham số P hoặc báo cả nhóm, không tự đổi quy tắc.

| Giả định | Nguồn công khai cho thấy | Còn phải hỏi |
| --- | --- | --- |
| Quy mô 100 bàn, 600 lượt gửi order mỗi giờ (mục 8) | Có đoàn 30 khách ngồi 5 bàn ([Văn Quán](https://tienphong.vn/nha-hang-o-ha-noi-noi-gi-khi-bi-khach-to-ke-khong-len-toi-110-ca-bia-bill-hon-18-trieu-dong-post1779175.tpo)). Một bàn gọi bia 16 lượt trong khoảng 3 giờ 30 phút ([Thu Hằng](https://www.tiktok.com/@thitruongbiz.vn/video/7636256487857212692)). Nếu cả 100 bàn đều như vậy thì khoảng 460 lượt mỗi giờ, thấp hơn mức giả định | Số bàn, số nhân viên mỗi ca, số thiết bị |
| Một lượt khách ngồi 150 phút (P02 trước 25/12/2026) | Cả ba bàn có ghi giờ đều ngồi lâu hơn: 16:56–21:13 ([Hải Xồm](https://www.tiktok.com/@chamlaixiu/video/7642367344425143573)), 18:43–22:11 (Thu Hằng), hơn 19h đến 23h (Văn Quán). Ba bàn này đều uống nhiều nên không đại diện cho mọi khách | **Đã tăng P02 lên 240 phút (25/12/2026)** |
| Quầy bia rót bia, nhận phiếu riêng với bếp | [Quán nhậu Tự Do](https://www.tiktok.com/@tuantudo86/video/7501633398360902920) chia tờ ghi món thành đồ bar và đồ bếp, gửi phiếu về từng nơi | Quán bia hơi có để phục vụ tự rót không |
| Đơn vị bán cốc, ca, lít, tháp, chai, két | Hải Xồm bán cốc và lít; Văn Quán bán ca; khách nhắc tới tháp. Lạc gói tính tiền theo gói | Khăn lạnh, đá có tính tiền không |
| Thu ngân lập tạm tính và thu tiền, phục vụ báo từ bàn | Văn Quán: phục vụ báo kế toán, kế toán in tạm tính, khách đồng ý mới xuất hóa đơn. Phiếu Thu Hằng có chỗ ký của nhân viên và kế toán | Phục vụ có thu hộ tiền không (BR-F05) |
| Chuyển khoản chỉ xác nhận khi tiền về (BR-E11) | Hóa đơn Thu Hằng trả bằng chuyển khoản, không cho biết quán đối chiếu thế nào | Xem điện thoại, loa báo tiền hay sao kê |
| Món chờ 15 phút thì cảnh báo (P06) | Tự Do dạy nhân viên hỏi lại bếp khi món chưa ra sau 15–30 phút. Chờ lâu là vấn đề bị nhắc nhiều nhất trong các đánh giá thấp nhóm đã đọc | Bia có cần ngưỡng ngắn hơn món ăn không |
| Khách trả đồ chưa dùng (P07) | Tự Do thu lại đồ chưa dùng và ghi số trả lên tờ của bàn ([video](https://www.tiktok.com/@tuantudo86/video/7546175044406218002)) | Ai nhận lại đồ, ai trừ tiền |
| P01, P05, P08 và cách làm khi mất điện, mất mạng | Chưa tìm thấy nguồn | Hỏi cả bốn |
| Bàn giao ca khi khách còn ngồi (NV17) | Chưa tìm thấy nguồn | Bàn giao bằng lời hay bằng giấy |

## 10. Kịch bản nghiệm thu và bước tiếp theo

31 kịch bản dưới đây là tiêu chí nghiệm thu: cột Kết quả mong đợi là điều kiện đạt khi kiểm thử (việc 13, tab Phân công). Kịch bản tầng Mở rộng chỉ kiểm trên đặc tả; kịch bản tầng Nên có chưa cài đặt thì ghi "chưa làm" trong bảng kết quả kiểm thử.

### Đón khách và đặt bàn

| # | Kịch bản | Kết quả mong đợi | Quy tắc | Tầng |
| --- | --- | --- | --- | --- |
| 1 | Khách đến trực tiếp khi còn bàn | Chỉ chọn được bàn Trống không bị giữ cho lượt đặt sắp tới (từ P04 trước giờ đặt); mở phiên ghi số khách (≥ 1) và người phụ trách; bàn sang Có khách | BR-A04, BR-A10 | Bắt buộc |
| 2 | Khách đến khi hết bàn | Không còn bàn phù hợp thì báo khách chờ hoặc từ chối; không mở phiên trên bàn đang có khách hoặc đang được giữ | BR-A04, BR-A11, BR-D09 | Bắt buộc |
| 3 | Đoàn 30 người đặt nhiều bàn | Lượt đặt ghi đủ tên, số điện thoại, số khách, giờ đến; giữ nhiều bàn, tổng sức chứa ≥ 30, không bàn nào bị giữ cho lượt khác có khung giờ chồng lấn (giờ đến + P02 + P03); khi đoàn đến, mở một phiên nhận đủ các bàn đã giữ, lượt đặt sang Đã nhận khách | BR-A01–A03, BR-A09 | Nên có |
| 4 | Khách đặt bàn đến muộn hoặc không đến | Quá giờ đến cộng P01 thì hệ thống báo; nhân viên gia hạn một lần hoặc ghi Không đến, bàn hết bị giữ | BR-A07 | Nên có |
| 5 | Khách thay đổi số người | Trước khi đến: kiểm lại sức chứa và khung giờ, không đạt thì đề xuất bàn hoặc giờ khác; khi đến mà đông hơn sức chứa: thêm bàn trống liền kề vào phiên; đang ngồi thêm người: thêm bàn Trống vào phiên, dùng chung order và hóa đơn | BR-A05, BR-A11, BR-D03 | Nên có |

### Gọi món và phục vụ

| # | Kịch bản | Kết quả mong đợi | Quy tắc | Tầng |
| --- | --- | --- | --- | --- |
| 6 | Hai nhân viên cùng gọi món cho một bàn | Hai order riêng trong cùng phiên, không order nào ghi đè order kia | BR-B07 | Bắt buộc |
| 7 | Một món chỉ phục vụ được một phần | Ghi số lượng đã phục vụ theo từng lượt; phần chưa làm hủy với lý do "hết món" hoặc đổi món nếu khách đồng ý; chỉ tính tiền phần đã phục vụ | BR-C01, BR-C03, BR-E03 | Bắt buộc |
| 8 | Khách gọi thêm bia nhiều lần | Mỗi lần gọi là một order mới, tự chuyển tới quầy bia; gọi lại một dòng bia đã gọi ≤ 2 chạm, kể cả bước xác nhận đọc lại; tạm tính cộng đủ các lần | BR-B04, BR-B05, NFR03 | Bắt buộc |
| 9 | Khách đổi món đang chế biến | Hủy theo trạng thái: Đang làm thì bếp/quầy xác nhận còn dừng được; không dừng được thì phục vụ hỏi khách, khách vẫn đổi thì quản ca duyệt như món đã làm (duyệt: Đã hủy, không tính tiền, ghi nhật ký; từ chối: món vẫn phục vụ và tính tiền); dòng nhiều phần thì phần chưa làm hủy ngay; từ Sẵn sàng trở đi thì quản ca duyệt; dòng cũ hủy có lý do và liên kết với dòng mới | BR-C04–C06 | Bắt buộc |
| 10 | Bếp hoặc quầy bia báo hết món sau khi đã nhận order | Món bị khóa, không gọi được nữa; hệ thống liệt kê các dòng đã gửi chưa làm để phục vụ báo khách, hủy với lý do "hết món" hoặc đổi món | BR-B03, BR-B10, BR-C03 | Bắt buộc |
| 11 | Nhân viên mang nhầm món | Món mang nhầm không tính tiền cho phiên đúng, bếp/quầy làm lại bằng dòng món mới; phần nhầm chưa dùng thì thu hồi hoặc hủy với lý do "phục vụ nhầm"; đã dùng thì chuyển sang phiên của bàn nhận nhầm nếu khách bàn đó đồng ý trả, nếu không thì miễn tiền (quản ca duyệt) | BR-C09, BR-C10 | Bắt buộc |
| 12 | Khách trả lại bia chưa mở, gói lạc chưa bóc | Chỉ nhận chai/lon còn nguyên nắp và hàng đóng gói chưa bóc, bia hơi đã rót không trả (P07); quầy bia xác nhận đã nhận lại đúng số lượng mới ghi số trả; số lượng trả không tính tiền, riêng chai trả từ két bán giá riêng thì trừ theo giá hoàn mỗi chai khai báo trên đơn vị "két", không theo giá lẻ | BR-C08, BR-E02–E04 | Bắt buộc |
| 13 | Khách quét QR xem món của bàn đang ở đâu; QR của phiên đã đóng không xem được nữa | Trang chỉ đọc, không cần đăng nhập, hiện món và trạng thái theo thời gian thực, không hiện thông tin khách hay nhân viên; phiên đóng thì mã hết hiệu lực | BR-B12 | Nên có |

### Thay đổi bàn

| # | Kịch bản | Kết quả mong đợi | Quy tắc | Tầng |
| --- | --- | --- | --- | --- |
| 14 | Khách chuyển bàn khi món đang chế biến | Chỉ chuyển tới bàn Trống không bị giữ; order giữ nguyên, bếp/quầy nhận vị trí mới; bàn cũ sang Chờ dọn | BR-D01, BR-D02 | Bắt buộc |
| 15 | Ghép nhiều bàn cho một đoàn | Bàn thêm vào phải đang Trống; mọi bàn của phiên sang Có khách, dùng chung order và hóa đơn; mỗi bàn thuộc tối đa một phiên đang mở | BR-D03, BR-D09 | Nên có |
| 16 | Hai nhóm đang ăn muốn gộp chung | Cần xác nhận của nhân viên và đại diện hai nhóm, không gộp tự động khi chuyển vào bàn đang có khách; order và khoản đã trả chuyển sang phiên còn lại, phiên bị gộp đóng với lý do "đã gộp", lịch sử giữ nguyên; không gộp khi có hóa đơn đang thanh toán dở | BR-D04–D06 | Nên có |
| 17 | Một nhóm tách thành hai nhóm | Chỉ kiểm trên đặc tả: chọn bàn và dòng món (có thể một phần số lượng) chuyển sang phiên mới, tổng số lượng hai phiên bằng trước khi tách; khoản đã trả ở lại phiên gốc trừ khi thu ngân chỉ định chuyển | BR-D07, BR-D08 | Mở rộng |

### Thanh toán

| # | Kịch bản | Kết quả mong đợi | Quy tắc | Tầng |
| --- | --- | --- | --- | --- |
| 18 | Kiểm đồ và điều chỉnh trước khi tính tiền | Yêu cầu thanh toán thì phiên sang Chờ thanh toán; dòng đã gửi chưa phục vụ phải phục vụ hoặc hủy trước; kiểm đồ làm trước tạm tính, bắt buộc với mọi món, đồ trả có quầy bia xác nhận; phiếu kiểm đồ không có giá, bia gọi nhiều lần thì cộng các lượt bằng tổng; thu ngân kiểm hộ cần quản ca duyệt; tạm tính theo công thức, chỉ để xem và hết hiệu lực khi dòng món thay đổi; in lần hai thì phiếu ghi "In lần 2" và nhật ký có người in, giờ in | BR-E01–E03, BR-E05 | Bắt buộc |
| 19 | Một khách thanh toán trước rồi rời bàn | Tách hóa đơn theo món cho khách đó hoặc thu một phần; phiên vẫn mở cho những người ở lại, còn phải trả = phải trả − đã thu | BR-E07, BR-E08 | Nên có |
| 20 | Chia đều hoặc tách bill theo món | Theo món: mỗi đơn vị thuộc đúng một hóa đơn; chia đều: làm tròn 1.000đ, phần dư vào hóa đơn đầu; tổng các hóa đơn bằng số phải trả; mỗi hóa đơn tính thuế riêng theo dòng nó chứa, chia đều thì phân bổ theo tỷ lệ nhóm thuế của phiên | BR-E07, BR-H06 | Nên có |
| 21 | Thanh toán kết hợp tiền mặt và chuyển khoản | Một hóa đơn nhận nhiều giao dịch; chỉ sang Đã thanh toán khi tổng giao dịch thành công bằng số phải trả (chuyển khoản còn Chờ xác nhận chưa tính); tiền mặt dư thì ghi tiền thối | BR-E09, BR-E11 | Nên có |
| 22 | Khách gọi thêm sau khi nhận phiếu tạm tính | Phiên về Đang phục vụ; tạm tính cũ hết hiệu lực | BR-B01, BR-E05 | Bắt buộc |
| 23 | Chuyển khoản chưa thành công | Mã QR sinh theo từng hóa đơn, ghi sẵn số tiền và nội dung là mã hóa đơn; giao dịch ở Chờ xác nhận tới khi thu ngân thấy tiền về, không dựa vào ảnh chụp; quá P08 thì báo quản ca; không ghi nợ: phiên không đóng khi còn phải trả, khách bỏ về không trả thì quản ca ghi sự cố và đóng phiên với khoản thất thu | BR-E11, BR-E16 | Bắt buộc |
| 24 | Hai thu ngân thao tác trên cùng hóa đơn | Mỗi hóa đơn chỉ một thu ngân thao tác tại một thời điểm; người thứ hai bị chặn, không phát sinh giao dịch trùng | BR-E12 | Bắt buộc |
| 25 | Khách thanh toán xong nhưng chưa rời bàn, gọi thêm vài cốc | Trả xong thì phiên ở Đã thanh toán, bàn vẫn Có khách; gọi thêm thì phiên về Đang phục vụ, món mới vào hóa đơn mới, hóa đơn đã trả giữ nguyên | BR-B01, BR-E14, BR-E15 | Bắt buộc |
| 26 | Phát hiện sai hóa đơn sau khi thanh toán | Chỉ kiểm trên đặc tả: không sửa hóa đơn gốc; lập chứng từ điều chỉnh liên kết hóa đơn gốc, quản ca duyệt, hoàn tiền qua phương thức gốc khi có thể; ghi riêng người duyệt và người thực hiện, quản ca không tự duyệt hoàn tiền cho giao dịch mình thu | BR-E15, BR-G04 | Mở rộng |

### Vận hành

| # | Kịch bản | Kết quả mong đợi | Quy tắc | Tầng |
| --- | --- | --- | --- | --- |
| 27 | Nhân viên hết ca nhưng khách vẫn đang ăn | Không kết thúc ca khi còn phiên chưa bàn giao cho người nhận hoặc quản ca; biên bản bàn giao tự lập; phiên vẫn mở, order và hóa đơn giữ nguyên | BR-F03–F05 | Bắt buộc |
| 28 | Ca sau tiếp nhận yêu cầu chưa xử lý | Biên bản liệt kê bàn đang phục vụ và việc dở (order chờ làm, món sẵn sàng chưa mang ra, hóa đơn chưa trả, yêu cầu đổi/hủy), kèm khoản đã thu hộ và chênh lệch tiền nếu có; người nhận xác nhận và thành người phụ trách các phiên trong khu vực | BR-F02, BR-F05 | Bắt buộc |
| 29 | Mất mạng trong lúc gửi order | Ứng dụng tự kết nối lại trong ≤ 10 giây; gửi lại cùng mã chống trùng, bếp/quầy chỉ nhận một phiếu, màn hình bếp/quầy tải lại đủ phiếu đang chờ; mất mạng lâu thì làm theo quy trình sự cố ở mục 8 | BR-B06, NFR04 | Bắt buộc |
| 30 | Gửi lại yêu cầu không tạo order trùng | Gửi lại hoặc in lại không tạo order mới | BR-B06 | Bắt buộc |
| 31 | Quản ca kiểm tra lịch sử hủy món và chênh lệch tiền | Nhật ký chỉ ghi thêm, đủ người thực hiện, giờ máy chủ, thiết bị, giá trị trước/sau, lý do; báo cáo chốt ca có chênh lệch (thực đếm − sổ sách), danh sách hủy món, giảm giá, miễn tiền, chuyển khoản còn Chờ xác nhận; chênh lệch vượt P09 phải lập biên bản giải trình, quản ca xác nhận | BR-G05, BR-G10, BR-F06–F08 | Bắt buộc (nhật ký); Nên có (chốt ca) |

### Bước tiếp theo

1. Các điểm ở mục 9 đã chốt; còn hỏi một quán bia hơi thật các câu ở cột "Còn phải hỏi" của mục 9 (trước 07/01/2027).
2. Viết bộ Business Rules có mã cho từng nhóm A–H (đã xong, tab Quy tắc nghiệp vụ).
3. Viết đặc tả từng use case ở mục 5 (việc 5, hạn 03/12): tiền điều kiện, hậu điều kiện, luồng chính, luồng thay thế, ngoại lệ, quy tắc áp dụng.
4. Lập ma trận truy vết NV01–NV31 với use case (đã có ở mục 5; cập nhật khi danh sách use case thay đổi).
5. Vẽ biểu đồ theo lịch ở tab Phân công: use case và mô hình miền (02/12) → biểu đồ hoạt động kèm đặc tả (03/12) → phân tích use case chính: lớp biên/điều khiển/thực thể, tuần tự (05/12) → thiết kế: lớp, tuần tự, trạng thái (06/12); ERD làm song song (05/12).

### Việc cài đặt theo cập nhật ngày 25/12/2026

Bốn phần dưới đây đã cài; kịch bản 12 và 18 đã chạy lại (`06-kiem-thu.md`).

| Việc | Quy tắc | Cách làm trong chương trình |
| --- | --- | --- |
| Phiếu kiểm đồ không giá, ghi từng lượt gọi | BR-E02 | Màn Kiểm đồ cộng các lượt của cùng món, ghi giờ và số lượng từng lượt; nút "In phiếu kiểm đồ" khổ 80 mm |
| Số lần in tạm tính | BR-E05, BR-G05 | Phiên đếm số lần in (`prebillPrintCount`), mỗi lần in ghi nhật ký, từ lần hai phiếu ghi "In lần N" |
| Trả hàng đóng gói | P07, BR-C08 | Đơn vị bán có cờ được trả (`returnable`), quản ca bật tắt ở màn Thực đơn |
| Nhóm thuế nước ngọt có đường, bia hơi bán theo lít | P13, BR-H01 | Thêm vào dữ liệu mẫu, không đổi cấu trúc bảng |

### Nguồn tham khảo

Nguồn về hiện trạng tại quán được dẫn ngay trong bảng ở mục 1 và mục 9. Quy trình tổng hợp từ tài liệu nhà cung cấp phần mềm POS, chưa khảo sát trực tiếp tại quán: [VietPOS – POS bia hơi](https://vietpos.com/giai-phap/bia) · [POS365 – Kinh nghiệm mở quán bia hơi](https://www.pos365.vn/mo-quan-bia-hoi-5722.html) · [KiotViet – Phần mềm tính tiền quán bia hơi](https://www.kiotviet.vn/phan-mem-tinh-tien-quan-bia-hoi-quan-nhau-order-thanh-toan-in-hoa-don-ngay-tren-dien-thoai/) · [Quán Số – Quy trình phục vụ tại bàn](https://quanso.vn/chi-tiet/quy-trinh-phuc-vu-voi-phuong-thuc-thanh-toan-tai-ban) · [Sapo – Quy trình quản lý nhà hàng](https://www.sapo.vn/blog/quy-trinh-quan-ly-nha-hang-chuyen-nghiep)

---
_File này là bản gốc; sửa thẳng ở đây qua PR._
