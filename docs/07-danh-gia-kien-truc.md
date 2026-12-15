# Đánh giá kiến trúc và khả năng mở rộng của Bia hơi Tự Lo

Đánh giá ngày 15/12/2026 từ mã nguồn `6ab844d` và các thay đổi trên nhánh `feature/order-reliability-review`. Phạm vi là một nhà hàng có nhiều khu vực và nhiều thiết bị. Các lý do dưới đây được phân tích từ yêu cầu nghiệp vụ và cách triển khai. Mục 4 ghi kết quả rà soát sau khi sửa và giới hạn kiểm thử.

**Kết luận.** Nên giữ kiến trúc nguyên khối chia mô-đun cho một cơ sở. Hệ thống dễ mở rộng nhất khi thêm dữ liệu theo mô hình sẵn có, chẳng hạn thêm bàn, đơn vị bán hoặc kỳ thuế. Chi phí tăng rõ khi thay đổi quy trình xuyên nhiều mô-đun, thêm loại trạm chế biến hoặc chạy nhiều bản backend. Ưu tiên trước mắt là bảo đảm bếp nhận đủ món sau sự cố và xác minh hiệu năng giờ cao điểm.

## 1. Kiến trúc và cấu trúc thư mục

Trình duyệt chạy ứng dụng React. Caddy phục vụ tệp tĩnh qua HTTPS và chuyển tiếp yêu cầu API cùng kết nối WebSocket tới NestJS. Các mô-đun nghiệp vụ chạy chung trong một tiến trình backend và dùng PostgreSQL qua Prisma. Ba dịch vụ Compose là web, backend và cơ sở dữ liệu. Tám mô-đun nghiệp vụ được triển khai cùng nhau.

| Vị trí | Trách nhiệm | Đánh giá |
| --- | --- | --- |
| [backend/src](../backend/src/app.module.ts) | `auth`, `catalog`, `reservation`, `session`, `dispatch`, `payment`, `shift`, `audit` | Chia theo nghiệp vụ phù hợp cách phân công từ use case tới kiểm thử. [ReservationModule](../backend/src/reservation/reservation.module.ts) mới là khung rỗng. Báo cáo doanh thu nằm ở [payment](../backend/src/payment/revenue-report.service.ts), cần ghi đúng vị trí này khi đối chiếu sơ đồ gói. |
| [backend/src/common](../backend/src/common) | Đồng hồ, tham số, Prisma, giao diện lấy ca, sự kiện và WebSocket | Giảm lặp giữa các mô-đun. Thay đổi cơ chế dùng chung có thể ảnh hưởng đồng thời nhiều luồng. Nên giữ quy tắc riêng của từng nghiệp vụ trong mô-đun sở hữu. |
| [backend/prisma](../backend/prisma) | Mô hình dữ liệu, migration và dữ liệu mẫu | Dễ tái lập CSDL. Một số ràng buộc dùng SQL riêng nên khi rà soát phải đọc cả migration. |
| [frontend/src](../frontend/src) | `App.tsx` phối hợp màn hình theo vai trò, `api.ts` và `realtime.ts` dùng chung | Đã tách `Tv3.tsx` thành [WaiterOrder](../frontend/src/WaiterOrder.tsx), [StationTickets](../frontend/src/StationTickets.tsx), [ReadyLines](../frontend/src/ReadyLines.tsx) và [MenuAdmin](../frontend/src/MenuAdmin.tsx). Mỗi tệp có trách nhiệm rõ hơn. Cấu trúc thư mục vẫn phẳng. |
| [docs/dac-ta](dac-ta), [docs/uml](uml), [backend/test](../backend/test) và các tệp kiểm thử cạnh mã nguồn | Đặc tả, sơ đồ, kiểm thử nghiệp vụ và tích hợp | Mã NV, UC và BR giúp lần từ yêu cầu đến mã nguồn. Cần ghi phiên bản chạy khi dùng [bảng nghiệm thu](06-kiem-thu.md) vì kết quả cũ không đại diện cho mọi thay đổi sau đó. |

Trong backend, controller tiếp nhận và kiểm tra đầu vào, service điều phối quy tắc và giao dịch, repository phụ trách truy vấn. Ví dụ luồng thu tiền đi qua [PaymentController](../backend/src/payment/payment.controller.ts), [PaymentService](../backend/src/payment/payment.service.ts) và [InvoiceRepository](../backend/src/payment/invoice.repository.ts). Cách chia này cho phép kiểm thử công thức tính tiền độc lập với HTTP và CSDL.

## 2. Các quyết định thiết kế quan trọng

| Vấn đề thiết kế | Phương án đã chọn và lý do | Ưu điểm và tác động đến chất lượng | Hạn chế và hệ quả |
| --- | --- | --- | --- |
| Năm thành viên phát triển song song, trong khi mở phiên, thu tiền và bàn giao ca liên quan chặt chẽ | Dùng [NestJS chia mô-đun](../backend/src/app.module.ts), giao tiếp qua service và truyền cùng giao dịch Prisma khi cần ghi nhiều phần. Cách này giữ được giao dịch cục bộ và giảm công vận hành. | Dễ triển khai, có thể hoàn tác đồng thời nhiều thay đổi khi một bước lỗi. | Mọi mô-đun phát hành cùng nhau và chịu ảnh hưởng khi tiến trình dừng. Ranh giới dữ liệu phụ thuộc vào kỷ luật lập trình. |
| Thanh toán cần biết ca đang mở, còn bàn giao cần dữ liệu thanh toán | Đặt giao diện [CurrentShift](../backend/src/common/current-shift.ts) ở lớp dùng chung, để mô-đun ca cung cấp triển khai theo BR-F01. | Tránh phụ thuộc vòng, dễ thay thế bằng đối tượng giả khi kiểm thử. | Phải lần theo cấu hình provider để tìm triển khai. Việc truyền kiểu giao dịch Prisma vẫn gắn các bên với công nghệ lưu trữ. |
| Đoàn khách chuyển bàn hoặc dùng nhiều bàn trong một lần phục vụ | Tách phiên khỏi bàn qua [SessionTable](../backend/prisma/schema.prisma#L326). [Chỉ mục duy nhất có điều kiện](../backend/prisma/migrations/20261205120000_domain_model/migration.sql#L371) giới hạn mỗi bàn ở một liên kết chưa kết thúc. | Giữ lịch sử và order theo phiên, chống hai phiên đồng thời chiếm cùng bàn ngay tại CSDL. | Truy vấn vị trí hiện tại phải lọc liên kết còn hiệu lực. Mô hình hỗ trợ nhiều bàn nhưng từng quy trình ghép, tách vẫn cần quy tắc và kiểm thử riêng. |
| Wi-Fi mất sau khi máy chủ đã ghi order | [OrderService](../backend/src/session/order.service.ts#L152) tra mã yêu cầu, xử lý xung đột khóa duy nhất và trả order cũ khi nhận lại cùng mã theo BR-B06. | Giảm nguy cơ ghi trùng khi gửi lại, kể cả khi hai yêu cầu đến sát nhau. | [Màn gọi món](../frontend/src/WaiterOrder.tsx) giữ khóa của nháp khi mất phản hồi hoặc gặp lỗi 5xx. Khóa chỉ tồn tại trong bộ nhớ khi còn ở màn hình đó. |
| Hai thu ngân cùng thao tác trên một hóa đơn | [Khóa lạc quan](../backend/src/payment/invoice.repository.ts#L104) kiểm tra phiên bản và trạng thái khi ghi. Mã giao dịch duy nhất xử lý gửi lặp theo BR-E12. | Chặn cập nhật trên dữ liệu cũ mà không giữ khóa suốt thời gian nhân viên thao tác. | Hai người vẫn có thể cùng xem. Người ghi sau phải tải lại nếu phiên bản đã đổi. Cần phân biệt xung đột phiên bản với gửi lại cùng giao dịch. |
| Bếp và quầy cần nhận món nhanh, tránh nhận order bị hoàn tác | Phát [sự kiện nội bộ](../backend/src/common/domain-event.bus.ts) sau khi lưu order. [DispatchService](../backend/src/dispatch/dispatch.service.ts#L72) nhóm dòng theo trạm, lập phiếu rồi báo qua WebSocket. | Tách xử lý trạm khỏi thao tác gửi, giảm thời gian chờ phía phục vụ. | Order và phiếu được lưu trong hai giao dịch. Nếu tiến trình dừng giữa hai bước, có thể thiếu phiếu và thông báo. [Đối soát](../backend/src/dispatch/dispatch.service.ts) lúc khởi động và mỗi 60 giây khôi phục phiếu thiếu cho dòng đang chờ hoặc đang làm trong phiên chưa đóng. Thông báo bị mất sau khi gắn phiếu vẫn cần tải lại. |
| Thuế suất thay đổi khi khách còn đang dùng món | [Chọn thuế suất theo ngày hiệu lực](../backend/src/payment/tax-rate.service.ts#L126) lúc hóa đơn được thanh toán theo BR-H02. [Bộ tính tiền](../backend/src/payment/billing-calculator.ts) tách công thức khỏi truy vấn. | Dễ kiểm thử mốc chuyển ngày. Thêm kỳ thuế cùng phương pháp chủ yếu là cập nhật dữ liệu. | Cần kiểm soát khoảng hiệu lực và đồng hồ máy chủ. Thay đổi phương pháp tính vẫn có thể đòi hỏi sửa thuật toán. |
| Nhiều vai trò cùng truy cập và cần truy vết thao tác nhạy cảm | [Kiểm quyền mặc định ở backend](../backend/src/app.module.ts#L25) theo BR-G01 và [trigger chặn sửa, xóa nhật ký](../backend/prisma/migrations/20261202112911_init/migration.sql#L56) theo BR-G05. | Quyền được kiểm soát tập trung. Lịch sử đã ghi có giá trị đối soát khi có tranh chấp. | Trigger chỉ bảo vệ bản ghi đã tạo. Mỗi nghiệp vụ mới vẫn phải ghi đủ thông tin và kiểm thử quyền. Dung lượng nhật ký tăng theo thời gian. |
| Quán cần hoạt động khi mất Internet và triển khai đơn giản | Đặt [Docker Compose](../docker-compose.yml) tại quán, dùng [Caddy với chứng chỉ nội bộ](../frontend/Caddyfile) để các thiết bị dùng trình duyệt qua LAN. | Ít phụ thuộc đường truyền ngoài, dễ đồng bộ phiên bản giao diện. | Máy chủ là điểm lỗi duy nhất. Thiết bị cần tin cậy chứng chỉ nội bộ. Volume trên cùng máy không bảo vệ dữ liệu khi mất máy. |

### 2.1. Cơ sở lựa chọn công nghệ

[Tổng quan nghiệp vụ](01-tong-quan-nghiep-vu.md#L331) từng nêu React hoặc Vue cho giao diện, Spring Boot hoặc NestJS cho backend. Dự án đã triển khai React và NestJS. Phần này giải thích mức độ phù hợp của các lựa chọn theo yêu cầu và mã nguồn hiện tại. Chưa có kết quả thử nghiệm so sánh tốc độ giữa các framework.

#### Nền tảng ứng dụng

| Vấn đề cần giải quyết | Công nghệ đã chọn và lý do | Ưu điểm và ảnh hưởng đến chất lượng | Hạn chế và chi phí |
| --- | --- | --- | --- |
| Mỗi thành viên phụ trách một nhóm nghiệp vụ từ giao diện đến API | **TypeScript ở cả hai phía** giúp cùng một người làm việc với kiểu dữ liệu, hàm bất đồng bộ và công cụ kiểm tra kiểu quen thuộc. Đây là lợi thế cụ thể của NestJS khi kết hợp với React trong cách [phân công của nhóm](03-phan-cong.md). | Giảm công chuyển đổi giữa ngôn ngữ, phát hiện sớm lỗi khi đổi kiểu trong từng ứng dụng. | Hai ứng dụng biên dịch riêng. Kiểu vai trò trong [api.ts](../frontend/src/api.ts) được khai báo thủ công nên thay đổi ở backend có thể chưa được phản ánh ở giao diện. |
| Tổ chức tám mô-đun, nhiều API và kết nối đồng thời | **Node.js 24 và NestJS 12**. Node.js xử lý bất đồng bộ các thao tác chờ mạng, CSDL. NestJS cung cấp mô-đun và cơ chế tiêm phụ thuộc để đưa thiết kế lớp vào [mã nguồn](../backend/src/app.module.ts). | Có quy ước thống nhất để ghép service, thay thế phụ thuộc khi kiểm thử và áp dụng chính sách chung cho API. | Phải quản lý cấu hình provider và quan hệ import. Tác vụ tính toán đồng bộ kéo dài trong cùng tiến trình có thể làm chậm cả API lẫn thông báo bếp. |
| Phục vụ dùng điện thoại, bếp dùng máy tính bảng, thu ngân dùng laptop | **React 19 và Vite 8**. React tổ chức màn hình thành thành phần theo vai trò. Vite [chuyển tiếp API và WebSocket khi phát triển](../frontend/vite.config.ts), sau đó [đóng gói giao diện thành tệp tĩnh](../frontend/Dockerfile). | Cùng một bản phát hành phục vụ nhiều thiết bị. Có thể dùng lại thành phần và cập nhật từng vùng màn hình khi trạng thái món thay đổi. | Nhóm vẫn phải thiết kế bố cục responsive, quản lý trạng thái và đồng bộ dữ liệu sau mất mạng. React và Vue đều đáp ứng mô hình thành phần. Chưa có căn cứ để xếp hạng hai lựa chọn về hiệu năng. |

#### Dữ liệu và quy tắc nghiệp vụ

| Vấn đề cần giải quyết | Công nghệ đã chọn và lý do | Ưu điểm và ảnh hưởng đến chất lượng | Hạn chế và chi phí |
| --- | --- | --- | --- |
| Nhiều nhân viên có thể cùng mở bàn, gửi món hoặc ghi nhận thanh toán | **PostgreSQL 17** hỗ trợ giao dịch, khóa ngoại và chỉ mục duy nhất có điều kiện. Ví dụ, có thể lưu lịch sử dùng bàn nhưng chỉ cho phép một liên kết đang mở trên mỗi bàn. | CSDL bảo vệ tính toàn vẹn ngay cả khi hai yêu cầu đến đồng thời. Dữ liệu liên kết theo phiên, hóa đơn và giao dịch thuận tiện cho đối soát. | Tranh chấp trên cùng bản ghi có thể làm tăng thời gian chờ. Cần quản lý chỉ mục, thời lượng giao dịch và sao lưu. |
| Giữ mô hình dữ liệu nhất quán giữa các máy phát triển | **Prisma 7 và Prisma Migrate** sinh client có kiểu từ schema và lưu thay đổi CSDL theo phiên bản. [PrismaService](../backend/src/common/prisma.service.ts) dùng chung một client và cho phép truyền giao dịch qua các service. | Giảm mã truy vấn lặp, dễ tái lập môi trường và phát hiện nhiều lỗi tên trường khi biên dịch. | Một số ràng buộc và khóa hàng cần SQL riêng. Khi đổi schema, phải rà soát cả migration, truy vấn SQL và mã phụ thuộc kiểu Prisma. |
| Dữ liệu từ trình duyệt có thể sai định dạng dù giao diện viết bằng TypeScript | **Zod 4 và StandardSchemaValidationPipe** kiểm tra dữ liệu khi API nhận yêu cầu. [PaymentController](../backend/src/payment/payment.controller.ts#L23) phân biệt trường bắt buộc theo phương thức thanh toán. | Từ chối sớm số tiền không hợp lệ hoặc thiếu thông tin giao dịch, giúp service tập trung vào nghiệp vụ. | Schema chỉ xác minh được các điều kiện đã khai báo. Service vẫn phải kiểm tra số dư, quyền thao tác và phiên bản hóa đơn trong giao dịch. |
| Cùng một API được nhiều vai trò sử dụng với quyền khác nhau | **JWT, @nestjs/authentication và @nestjs/authorization** gắn danh tính và chính sách `@Can` vào quy trình xử lý yêu cầu của NestJS. | Tập trung kiểm soát quyền theo BR-G01 và thuận tiện kiểm thử từng vai trò. | Cần quản lý khóa ký và thời hạn token. [Cấu hình hiện tại](../backend/src/app.module.ts#L16) sinh khóa ngẫu nhiên khi thiếu `JWT_SECRET`, khiến nhân viên phải đăng nhập lại sau khi backend khởi động lại. |

#### Giao tiếp, triển khai và kiểm thử

| Vấn đề cần giải quyết | Công nghệ đã chọn và lý do | Ưu điểm và ảnh hưởng đến chất lượng | Hạn chế và chi phí |
| --- | --- | --- | --- |
| Ghi nhận lệnh và cập nhật tức thời cho nhiều màn hình | **REST qua HTTPS và WebSocket**. HTTP trả kết quả cho từng thao tác. WebSocket báo thay đổi để thiết bị liên quan tải lại dữ liệu. | Màn hình bếp nhận tín hiệu ngay khi có thay đổi và có thể đọc lại trạng thái từ API sau khi kết nối lại. | Dự án [tự xử lý khung WebSocket](../backend/src/common/ws-protocol.ts). Nhóm phải duy trì xử lý phân mảnh, giới hạn kích thước và đóng kết nối. Đây là phần nên cân nhắc dùng thư viện chuyên dụng nếu mở rộng vận hành. |
| Cần dựng hệ thống trên một máy tại quán và truy cập qua IP nội bộ | **Docker Compose và Caddy 2**. Compose điều phối ba dịch vụ. Caddy phục vụ giao diện, chuyển tiếp API và cấp chứng chỉ nội bộ. | Giảm sai khác môi trường, cho phép trình duyệt truy cập giao diện và API cùng nguồn qua HTTPS. | Phải cấu hình tin cậy chứng chỉ từng thiết bị. [Backend](../backend/Dockerfile) chạy migration và nạp dữ liệu mẫu ở mỗi lần khởi động, nên cần tách bước nạp mẫu trước khi dùng dữ liệu thật. |
| Kiểm tra quy tắc nghiệp vụ và tích hợp HTTP trong các vòng lặp ngắn | **Vitest, Supertest và jsdom**. Hai phía dùng cùng công cụ chạy kiểm thử. Supertest gửi yêu cầu HTTP tới ứng dụng NestJS, jsdom mô phỏng DOM cho kiểm thử giao diện. | Dễ chạy lại các trường hợp tính tiền, phân quyền và xử lý sự kiện khi sửa mã. | Kiểm thử DOM mô phỏng chưa xác minh thao tác cảm ứng, Wi-Fi hoặc độ trễ trên thiết bị thật. Phạm vi kiểm thử frontend hiện còn hẹp. |

**Đánh giá lựa chọn.** PostgreSQL có căn cứ nghiệp vụ rõ nhất vì trực tiếp bảo vệ các ràng buộc đặt trên dữ liệu dùng chung. NestJS và React phù hợp chủ yếu nhờ cách tổ chức nhóm và khả năng dùng TypeScript xuyên suốt. Phần đáng xem xét lại trước khi vận hành lâu dài là chi phí tự duy trì giao thức WebSocket và việc gắn dữ liệu mẫu với quá trình khởi động.

## 3. Khả năng mở rộng theo tình huống

- **Thêm bàn, khu vực, món hoặc đơn vị bán trong cùng quán — thuận lợi.** Có thể dùng các thực thể hiện có. Khi số bàn và món tăng, cần đo thời gian tải sơ đồ và thực đơn trên thiết bị thực tế.
- **Bổ sung nghiệp vụ — tùy phạm vi thay đổi.** Đặt bàn đã có vị trí trong cấu trúc backend nhưng phải tích hợp với sơ đồ bàn, mở phiên và xử lý tranh chấp giữ bàn. Thêm trạm chế biến thứ ba còn phải sửa enum `PrepStation`, [truy vấn theo trạm](../backend/src/session/order.repository.ts), phân quyền, định tuyến thông báo và [giao diện trạm](../frontend/src/StationTickets.tsx).
- **Tăng số thiết bị.** [StationTickets](../frontend/src/StationTickets.tsx) chỉ tải lại phiếu khi nhận sự kiện order, trạng thái món hoặc chuyển bàn. Khi kết nối lại hoặc đổi tình trạng thực đơn, giao diện tải lại cả hai. Tải vẫn tăng theo số máy nhận sự kiện do từng máy đọc lại toàn bộ danh sách phiếu.
- **Chạy nhiều backend — còn hạn chế.** [RealtimeGateway](../backend/src/common/realtime.gateway.ts#L45) giữ vé kết nối, danh sách máy khách và phòng trong bộ nhớ từng tiến trình. Một backend không tự chuyển sự kiện tới thiết bị nối với backend khác. Cần phối hợp phát sự kiện, xác thực kết nối và tránh chạy lặp tác vụ định kỳ trước khi nhân bản.
- **Quản lý nhiều cơ sở — ngoài phạm vi hiện tại.** Có thể triển khai độc lập tại từng quán nếu không cần chia sẻ dữ liệu. Quản lý tập trung đòi hỏi xác định phạm vi dữ liệu, quyền, cấu hình và báo cáo theo cơ sở. Tăng số máy chủ không giải quyết các yêu cầu này.

## 4. Kết quả rà soát sau cải tiến ngày 15/12/2026

**Đề nghị đưa nhánh vào review của nhóm.** Giữ một backend cho bản demo. Thay đổi không yêu cầu migration hoặc thư viện mới. Nhóm cần lưu ý hai giao diện nội bộ mới, gồm truy vấn người nhận bàn giao qua `AccountService` và truy vấn dòng thiếu phiếu qua `OrderLineService`.

### Nhận xét theo phần việc

| Phần việc | Kết quả review | Góp ý kỹ thuật |
| --- | --- | --- |
| Gửi món và tách giao diện | Đã gắn yêu cầu với đúng nháp, phân biệt lỗi gửi và lỗi tải lại. Khi review, bổ sung kiểm tra người gửi, phiên và nháp ở cả các đường trả order cũ. Bỏ việc tự sinh giờ gửi trên trình duyệt. | BR-B04, BR-B06, BR-B07 và BR-G10 phải nhất quán từ giao diện đến backend. Thử mất phản hồi sau khi máy chủ đã ghi dữ liệu mới kiểm chứng được việc gửi lại. |
| Phiếu trạm | Đã bỏ tải thực đơn khi chỉ thay đổi phiếu, dùng lại hàm tải phiếu và chặn phản hồi cũ ghi đè danh sách mới. | Đo riêng số request và độ trễ. Các lần gửi dồn vẫn có thể tạo nhiều truy vấn song song. |
| Khôi phục phiếu | Tận dụng khóa duy nhất theo order và trạm. Chỉ gắn dòng có `prepTicketId` trống và chỉ thông báo khi gắn được dòng. Lỗi một order không chặn các order khác. | Vòng quét 60 giây phục vụ khôi phục. Khi sự kiện lỗi, độ trễ có thể vượt mục tiêu 2 giây. Nếu cần bảo đảm phát lại cả thông báo đã mất, cân nhắc lưu sự kiện bền vững trong giao dịch ghi order. |
| Bàn giao ca | [HandoverService](../backend/src/shift/handover.service.ts) gọi [AccountService](../backend/src/auth/account.service.ts) để liệt kê và kiểm tra người nhận. Giữ điều kiện tài khoản hoạt động, đúng vai trò, khác người giao và truyền giao dịch khi xác nhận. | Giữ truy vấn tài khoản trong `auth`. Khi thay đổi chính sách nhận ca, cần kiểm tra đồng thời danh sách hiển thị và thao tác ghi. |

### Kiểm chứng độc lập

- Chạy `npm run build` và `npm test` trong từng ứng dụng. Backend đạt 471/471 trong 45 tệp, frontend đạt 8/8 trong 3 tệp. Lệnh `bash backend/test/check-shift.sh` dựng PostgreSQL 17 riêng và chạy đạt 4/4 E2E. Lint còn 7 cảnh báo backend và 8 cảnh báo frontend, gồm cập nhật trạng thái trong React effect và thao tác sao chép tập hợp.
- Mô phỏng trạng thái sau sự cố bằng cách tạo một order đã gửi có hai dòng thiếu phiếu trước khi khởi động, rồi tạo một dòng quầy thiếu phiếu trong lúc chạy. Kiểm tra trực tiếp PostgreSQL cho thấy cả ba dòng được gắn đúng trạm, mỗi phiếu có số lần in bằng 1, giờ gốc khớp đến mili giây. Đây là kiểm tra dữ liệu phiếu, chưa thử máy in.
- Chạy bản build React qua Vite preview, NestJS và PostgreSQL trên cùng máy. Bắt đầu mẫu tải với 100 bàn có phiên, một Chromium hiển thị bếp và 39 kết nối WebSocket mô phỏng, gồm 9 máy bếp tải lại phiếu và 30 kết nối phục vụ. Dùng chung tài khoản mẫu theo vai trò. Mẫu gồm 20 lượt cách nhau 6 giây, tương đương nhịp 600 lượt/giờ, sau đó 5 lượt đồng thời. Có thêm thao tác kiểm tra lỗi và phục hồi trong khi đo.

| Tiêu chí | Kết quả quan sát | Giới hạn kết luận |
| --- | --- | --- |
| NFR01 | Trước lần tinh chỉnh thứ tự phản hồi cuối cùng, 25/25 lượt hiện trên Chromium trong 2 giây. P95 là 932 ms, lớn nhất 934 ms, tính từ lúc bắt đầu gửi HTTP đến khi công cụ thấy ghi chú món trong DOM. 9 máy bếp mô phỏng nhận đủ 225 sự kiện. | Mẫu ngắn trên localhost. Chưa chạy một giờ trên 40 thiết bị thật qua Wi-Fi và HTTPS. |
| NFR02 | Mở phiên qua API 55 ms, thêm món đến khi hiện giỏ 216 ms, chuyển món sang đang làm đến khi hiển thị 221 ms. | Mỗi thao tác đo một lần, điều kiện tải khác nhau. |
| NFR03 | Khi đã chọn bàn, chạm một ô món để thêm vào giỏ. | Chưa xác minh đủ kịch bản gọi lại một dòng bia cũ bằng một chạm trên điện thoại thật. |
| NFR04 | Chủ động ngắt WebSocket và đặt Chromium offline, gửi món từ thiết bị mô phỏng khác. Sau khi nối mạng, món xuất hiện sau 1,824 giây. Ở phép thử khác, chặn phản hồi sau khi ghi rồi bấm gửi lại, cả hai lần trả cùng order số 26, lần sau có `reused=true`. | Gửi lại cần thao tác của nhân viên. Chưa có hàng đợi gửi tự động khi tải lại trang. |
| NFR05 | Dừng đột ngột tiến trình NestJS, khởi động lại container PostgreSQL và NestJS. API trạm trả lại order số 49 sau khoảng 3,13 giây. | Chưa thử mất điện toàn máy, phục hồi từ bản sao lưu hoặc kiểm tra giao dịch thanh toán sau sự cố. |

### So sánh giao diện trước và sau trên cùng dữ liệu

Đợt đầu có lượng phiếu tồn khác nhau nên cần đo lại. Mỗi lần chạy sau dùng một bản sao mới của cùng CSDL, cùng backend và 40 kết nối. Chạy 3 lượt cho mỗi phiên bản, mỗi lượt gồm 3 order tuần tự cách nhau 250 ms và 5 order đồng thời. Dùng MutationObserver ghi thời điểm ghi chú món xuất hiện trong DOM. Mỗi mẫu 8 order quá nhỏ để suy rộng ra toàn quán.

| Phiên bản | Số lần tải phiếu và thực đơn ở một màn hình bếp cho 8 order | Độ trễ lớn nhất từng lượt (ms) |
| --- | --- | --- |
| Giao diện gốc | 8 phiếu + 8 thực đơn | 390, 436, 452 |
| Bản chỉ nhận phản hồi của yêu cầu gửi gần nhất | 8 phiếu + 0 thực đơn | 539, 508, 459 |
| Bản cuối chỉ bỏ phản hồi cũ hơn dữ liệu đã hiển thị | 8 phiếu + 0 thực đơn | 451, 231, 446 |

Bản giữa buộc nhân viên chờ yêu cầu cuối cùng dù đã có dữ liệu mới. Bản cuối hiển thị ngay những phiếu đã nhận và chặn phản hồi về muộn làm mất phiếu. Có hai kiểm thử riêng cho hai trường hợp này. Tổng số yêu cầu tải phiếu và thực đơn do các sự kiện gửi món giảm 50% trên màn hình đo. Chưa đủ bằng chứng kết luận giao diện nhanh hơn trong vận hành thực tế.
