# Phân tích và thiết kế use case Đăng nhập

Cập nhật: 27/11/2026

## Cách dùng mẫu

Mỗi người làm use case nhóm mình theo đúng 6 mục dưới đây. Mục ứng với việc trong [`03-phan-cong.md`](03-phan-cong.md):

| Mục | Việc | Hạn |
| --- | --- | --- |
| 1. Đặc tả (bảng thông tin, luồng chính, luồng thay thế A1…, yêu cầu đặc biệt ghi mã BR/P) | 5 – mọi use case nhóm mình | 03/12 |
| 2. Phân tích: lớp B/C/E, tuần tự mức phân tích, trách nhiệm, VOPC | 6 – 1–2 use case chính ★ | 05/12 |
| 3–5. Phần tử thiết kế, tuần tự thiết kế, lớp thiết kế, statechart, ánh xạ CSDL | 7 | 06/12 |
| 6. Mã và kiểm thử theo luồng | 10 | 10/12 |

- Biểu đồ vẽ bằng PlantUML trong `docs/uml/<nhóm>/`, mở đầu bằng `!include ../mau-dang-nhap/style.iuml` để cùng màu và font với mẫu.
- Bản minh họa của mẫu viết bằng Java chạy console. Dự án thật dùng NestJS + React, nên khi sang mục 3–6: «boundary» là trang React, «control» là controller + service của module NestJS, lớp repository dùng Prisma; vị trí module xem [`uml/kien-truc-goi.puml`](uml/kien-truc-goi.puml).
- Mẫu chỉ có đăng nhập bằng mật khẩu. UC-G01 thật còn đăng nhập bằng PIN (BR-G02, BR-G03, P11), TV1 bổ sung ở việc 5.
- Bản LaTeX của mẫu (để chép cấu trúc vào báo cáo) do TV1 giữ.

## 1. Đặc tả use case Đăng nhập

Biểu đồ: [`uml/mau-dang-nhap/usecase.puml`](uml/mau-dang-nhap/usecase.puml)

Use case được đặt trong hệ thống quản lý phục vụ bàn nhà hàng bia hơi: mọi nhân viên đăng nhập bằng tên đăng nhập và mật khẩu, hệ thống mở giao diện theo vai trò. Mô tả đã được bổ sung chi tiết (Lesson 9, mục 8.1) để lộ ra các đối tượng tham gia.

| Mục | Nội dung |
| --- | --- |
| Tên | Đăng nhập (Login) |
| Tác nhân chính | Nhân viên (phục vụ, bếp, quầy bia, thu ngân, quản ca) |
| Mục đích | Xác thực danh tính và cấp quyền sử dụng theo vai trò |
| Tiền điều kiện | Nhân viên đã được quản lý cấp tài khoản; thiết bị kết nối được máy chủ |
| Hậu điều kiện (thành công) | Một phiên đăng nhập được tạo, gắn với tài khoản và vai trò; số lần sai được đặt về 0; nhật ký ghi lần đăng nhập |
| Hậu điều kiện (thất bại) | Không tạo phiên; nhật ký ghi lần thất bại và lý do |

### Luồng sự kiện chính

1. Nhân viên mở ứng dụng; hệ thống hiển thị màn hình đăng nhập gồm ô tên đăng nhập và ô mật khẩu.
2. Nhân viên nhập tên đăng nhập, mật khẩu và chọn "Đăng nhập".
3. Hệ thống kiểm tra hai ô không để trống.
4. Hệ thống tìm **tài khoản** theo tên đăng nhập trong CSDL tài khoản.
5. Hệ thống kiểm tra tài khoản đang hoạt động và không bị khóa.
6. Hệ thống băm mật khẩu vừa nhập với chuỗi muối của tài khoản và so với mật khẩu băm đã lưu; hai giá trị khớp.
7. Hệ thống đặt số lần sai về 0, tạo **phiên đăng nhập** và ghi **nhật ký đăng nhập** thành công.
8. Hệ thống chuyển tới màn hình chính theo vai trò của tài khoản. Use case kết thúc.

### Luồng thay thế

- **A1 – Thiếu thông tin** (bước 3): hệ thống báo "Vui lòng nhập đủ tên đăng nhập và mật khẩu", quay lại bước 2. Không tính là lần sai.
- **A2 – Sai tên đăng nhập hoặc mật khẩu** (bước 4 hoặc 6): hệ thống báo chung "Tên đăng nhập hoặc mật khẩu không đúng" (không tiết lộ tên có tồn tại hay không). Nếu tài khoản tồn tại, tăng số lần sai; đủ 5 lần thì khóa tài khoản 15 phút (tham số P11). Ghi nhật ký thất bại, quay lại bước 2.
- **A3 – Tài khoản đang bị khóa tạm** (bước 5): hệ thống báo thời điểm mở khóa, ghi nhật ký, kết thúc use case. Hết thời gian khóa thì tài khoản tự hoạt động lại.
- **A4 – Tài khoản bị vô hiệu hóa** (bước 5): hệ thống báo "Tài khoản đã ngừng hoạt động, liên hệ quản lý", ghi nhật ký, kết thúc.
- **A5 – Hủy**: nhân viên đóng màn hình đăng nhập; use case kết thúc, không ghi gì.

### Yêu cầu đặc biệt

- Không lưu mật khẩu dạng thô: lưu mật khẩu băm có muối riêng cho từng tài khoản (BR-G02).
- Ô mật khẩu được che khi nhập; mật khẩu không xuất hiện trong nhật ký.
- Khóa tạm sau 5 lần sai liên tiếp, trong 15 phút (BR-G03, P11).
- Thời gian phản hồi dưới 2 giây; kết nối qua HTTPS trong mạng nội bộ.

**Thuật ngữ chính (Glossary):** Tài khoản, Vai trò, Phiên đăng nhập, Nhật ký đăng nhập, Mật khẩu băm, Muối (salt).

## 2. Phân tích use case (Lesson 9)

### 2.1 Tìm lớp phân tích

Theo quy tắc: một lớp biên cho cặp tác nhân/use case, một lớp điều khiển cho use case, lớp thực thể lấy từ các danh từ in đậm trong luồng sự kiện.

| Stereotype | Lớp | Lý do |
| --- | --- | --- |
| «boundary» | LoginForm | Trao đổi thông tin với tác nhân Nhân viên (tên đăng nhập, mật khẩu, thông báo) |
| «control» | LoginController | Điều phối luồng sự kiện của use case Đăng nhập |
| «entity» | UserAccount (Tài khoản) | Giữ tên đăng nhập, mật khẩu băm, vai trò, trạng thái, số lần sai |
| «entity» | Session (Phiên đăng nhập) | Giữ ai đăng nhập, lúc nào, vai trò gì |
| «entity» | LoginRecord (Nhật ký đăng nhập) | Giữ từng lần thử đăng nhập và kết quả |

### 2.2 Phân phối hành vi – biểu đồ tuần tự luồng chính (mức phân tích)

Ở mức phân tích, thông báo viết dạng mô tả (bắt đầu bằng //), chưa có kiểu dữ liệu.

Biểu đồ: [`uml/mau-dang-nhap/seq_analysis.puml`](uml/mau-dang-nhap/seq_analysis.puml)

Luồng A2 (sai mật khẩu) có biểu đồ riêng: sau bước 6 không khớp, LoginController gửi "// ghi nhận một lần sai" tới UserAccount (tài khoản tự khóa khi đủ 5 lần), ghi nhật ký thất bại và trả thông báo chung cho LoginForm.

### 2.3 Trách nhiệm của lớp

Mỗi thông báo trên trở thành một trách nhiệm của lớp nhận. Áp dụng nguyên tắc "dữ liệu đi cùng chức năng": việc kiểm tra khóa, đếm lần sai và so mật khẩu đặt ở UserAccount vì nó giữ các dữ liệu đó.

| Lớp | Trách nhiệm |
| --- | --- |
| «boundary» LoginForm | nhận tên đăng nhập và mật khẩu, kiểm tra không để trống, hiển thị thông báo lỗi, mở màn hình theo vai trò |
| «control» LoginController | đăng nhập, điều phối kiểm tra tài khoản, tạo phiên, ghi nhật ký |
| «entity» UserAccount | cho biết còn hoạt động/bị khóa, kiểm tra mật khẩu, ghi nhận lần sai, đặt lại số lần sai |
| «entity» Session | lưu tài khoản, vai trò, thời điểm đăng nhập |
| «entity» LoginRecord | lưu tên đăng nhập, thời điểm, kết quả |

### 2.4 Biểu đồ lớp tham gia (VOPC) và cơ chế phân tích

Biểu đồ: [`uml/mau-dang-nhap/vopc.puml`](uml/mau-dang-nhap/vopc.puml)

**Cơ chế phân tích** (Lesson 9, mục 8.6) đánh dấu trên lớp:

| Lớp | Persistency | Security |
| --- | --- | --- |
| UserAccount | Có | Có (mật khẩu băm) |
| LoginRecord | Có | Có (chỉ quản lý xem) |
| Session | Không (trong bộ nhớ) | Có |

## 3. Nhận diện phần tử thiết kế (Lesson 10)

Lớp phân tích đơn giản thành lớp thiết kế; phần xác thực là dịch vụ phức tạp, dùng chung và cần đơn vị bảo mật chặt, nên được đóng gói thành **hệ thống con Authentication** có giao diện riêng. Nhờ đó LoginController không phải là một "Superman class" ôm cả băm mật khẩu, đếm lần sai và truy cập CSDL.

### 3.1 Chỉ định phần tử thiết kế

| Lớp phân tích | Phần tử thiết kế | Gói |
| --- | --- | --- |
| LoginForm | Lớp LoginForm (bản demo: ConsoleLoginForm) | ui |
| LoginController | Lớp LoginController | application |
| UserAccount, Session, LoginRecord | Lớp thực thể cùng tên, thêm Role, AccountStatus | domain |
| (trách nhiệm xác thực) | Hệ thống con Authentication, giao diện IAuthenticationService | auth |
| (cơ chế lưu trữ) | Giao diện IUserAccountRepository, ILoginRecordRepository | persistence |

Biểu đồ gói: [`uml/mau-dang-nhap/packages.puml`](uml/mau-dang-nhap/packages.puml)

### 3.2 Hệ thống con và giao diện

**IAuthenticationService** (tên phản ánh vai trò, thao tác phản ánh kết quả):

- `authenticate(username : String, password : char[]) : AuthResult` – xác thực, trả kết quả gồm trạng thái và phiên (nếu thành công).

Bên trong hệ thống con: AuthenticationService (hiện thực giao diện), PasswordHasher (băm và so mật khẩu), LockoutPolicy (số lần sai tối đa, thời gian khóa). Giao diện đóng vai trò **Façade** (Lesson 15): LoginController chỉ biết một thao tác, thay đổi bên trong không ảnh hưởng lớp gọi.

### 3.3 Cơ chế thiết kế và cài đặt

| Cơ chế phân tích | Cơ chế thiết kế | Cơ chế cài đặt |
| --- | --- | --- |
| Persistency | Repository (DAO) qua giao diện; chỉ lớp repository biết cấu trúc bảng | PostgreSQL qua JDBC; bản demo dùng bộ nhớ trong (InMemory...) |
| Security – mật khẩu | Băm có muối, so sánh thời gian hằng | PBKDF2WithHmacSHA256 (javax.crypto), muối 16 byte, 120.000 vòng lặp |
| Security – chống dò | Khóa tạm sau N lần sai; thông báo lỗi chung | LockoutPolicy(5 lần, 15 phút) |
| Thời gian | Đồng hồ được truyền vào (không gọi trực tiếp giờ hệ thống) | java.time.Clock, giúp kiểm thử việc hết khóa |

**Mẫu thiết kế áp dụng:** Façade (IAuthenticationService), tách giao diện – điều khiển theo tinh thần MVC (LoginForm chỉ hiển thị, LoginController xử lý), Repository cho truy cập dữ liệu.

## 4. Thiết kế use case (Lesson 11)

Thông báo dạng mô tả ở mức phân tích trở thành lời gọi thực có tham số và kiểu trả về. Hệ thống con Authentication được thể hiện bằng giao diện `:IAuthenticationService` và không có thông báo nào phát ra từ giao diện (Lesson 11, mục 10.1). Phần bên trong hệ thống con vẽ ở biểu đồ thứ hai.

### 4.1 Luồng chính – mức use case

Biểu đồ: [`uml/mau-dang-nhap/seq_design.puml`](uml/mau-dang-nhap/seq_design.puml)

### 4.2 Bên trong hệ thống con Authentication

Biểu đồ này mô tả cả luồng chính và luồng thay thế A2–A4 bằng các khối alt; có thao tác ghi dữ liệu (save, add) nên cần tính nguyên tử khi cài với CSDL thật (Lesson 11, mục 10.3).

Biểu đồ: [`uml/mau-dang-nhap/seq_subsystem.puml`](uml/mau-dang-nhap/seq_subsystem.puml)

**Ghi chú (script):**

- Bước 2.1 băm thử với một mật khẩu giả để thời gian phản hồi khi sai tên bằng khi sai mật khẩu, tránh lộ tên đăng nhập nào có thật.
- Bước 5.2: khi đủ 5 lần sai, UserAccount tự đặt `lockedUntil = now + 15 phút`; lần sai thứ 5 trả về LOCKED để nhân viên biết giờ mở khóa.
- Mật khẩu truyền dạng `char[]` và được xóa trắng sau khi dùng, không đi vào nhật ký.

## 5. Thiết kế lớp và dữ liệu (Lesson 13, 14)

### 5.1 Biểu đồ lớp thiết kế

Thuộc tính để private, chỉ mở thao tác cần cho lớp khác gọi (chọn mức nhìn thấy hạn chế nhất). Các lớp gọi qua giao diện (IAuthenticationService, IUserAccountRepository, PasswordHasher) nên thay được cài đặt mà không sửa lớp gọi.

Biểu đồ: [`uml/mau-dang-nhap/class_design.puml`](uml/mau-dang-nhap/class_design.puml)

Gói và phụ thuộc một chiều: `ui → application → auth → persistence → domain`. Gói domain không phụ thuộc gói nào (giao diện PasswordHasher và LockoutPolicy đặt ở domain để tránh phụ thuộc vòng với auth). Role, AccountStatus, LoginOutcome là kiểu liệt kê.

### 5.2 Biểu đồ trạng thái UserAccount

UserAccount cần statechart vì hành vi đăng nhập phụ thuộc trạng thái; trạng thái được thể hiện bằng thuộc tính `status`, `failedAttempts`, `lockedUntil` (Lesson 13, mục 12.4).

Biểu đồ: [`uml/mau-dang-nhap/state_account.puml`](uml/mau-dang-nhap/state_account.puml)

### 5.3 Ánh xạ sang CSDL quan hệ

Lớp cần lưu trữ thành bảng, mỗi thuộc tính lưu thành một cột (Lesson 14, mục 13.3). Session không lưu. Chỉ lớp repository biết các bảng này.

| Bảng | Cột | Ghi chú |
| --- | --- | --- |
| TAI\_KHOAN | ma\_tai\_khoan (PK), ten\_dang\_nhap (UNIQUE, NOT NULL), mat\_khau\_bam (BYTEA), muoi (BYTEA), vai\_tro, trang\_thai, so\_lan\_sai (INT, mặc định 0), khoa\_den (TIMESTAMP, NULL), ma\_nhan\_vien (FK) | Ánh xạ UserAccount; ten\_dang\_nhap lưu dạng chữ thường |
| NHAT\_KY\_DANG\_NHAP | ma\_nhat\_ky (PK), ten\_dang\_nhap, thoi\_gian, ket\_qua, thiet\_bi | Ánh xạ LoginRecord; chỉ INSERT, không UPDATE/DELETE |

Để chống hai thiết bị cùng ghi `so_lan_sai` sai lệch, câu lệnh cập nhật nên dùng phép tăng trong CSDL (`so_lan_sai = so_lan_sai + 1`) hoặc khóa lạc quan.

## 6. Chương trình minh họa

Chương trình Java (JDK 17+, không dùng thư viện ngoài) cài đúng các lớp, thao tác và phụ thuộc ở mục 3–5; giao diện dạng console. Mã nguồn, script chạy và các file PlantUML của mọi biểu đồ trong tài liệu này được gửi kèm (login-demo.zip).

### 6.1 Cấu trúc mã

```
login-demo/
├─ src/main/java/com/biahoi/login/
│  ├─ ui/ConsoleLoginForm.java              «boundary»
│  ├─ application/LoginController.java      «control»
│  ├─ auth/                                 hệ thống con Authentication
│  │  ├─ IAuthenticationService.java, AuthenticationService.java
│  │  └─ AuthResult.java, Pbkdf2PasswordHasher.java
│  ├─ persistence/                          cơ chế lưu trữ (giao diện + bản InMemory)
│  ├─ domain/                               «entity» UserAccount, Session, LoginRecord, ...
│  └─ Main.java                             lắp ráp và dữ liệu mẫu
├─ src/test/java/.../LoginUseCaseTest.java  10 kịch bản kiểm thử
├─ docs/*.puml                              5 biểu đồ PlantUML
└─ run.sh, run.bat, README.md
```

### 6.2 Đoạn mã then chốt: trách nhiệm nằm ở lớp giữ dữ liệu

```java
// UserAccount – «entity»: tự xử lý quy tắc khóa trên dữ liệu của mình
public void recordFailedAttempt(Instant now, LockoutPolicy policy) {
    failedAttempts++;
    if (failedAttempts >= policy.maxFailedAttempts()) {
        lockedUntil = now.plus(policy.lockDuration());
        failedAttempts = 0;
    }
}

// LoginController – «control»: chỉ biết giao diện của hệ thống con
public AuthResult login(String username, char[] password) {
    if (username == null || username.isBlank() || password == null || password.length == 0) {
        return AuthResult.failure(LoginOutcome.MISSING_INPUT);          // A1
    }
    AuthResult result = authService.authenticate(username.trim(), password);
    if (result.isSuccess()) currentSession = result.session();
    return result;
}
```

### 6.3 Cách chạy

- Linux/macOS: `./run.sh` (màn hình đăng nhập), `./run.sh test` (kiểm thử).
- Windows: `run.bat`, `run.bat test`.
- Tài khoản mẫu, mật khẩu `Bia@2026`: phucvu01 (Phục vụ), thungan01 (Thu ngân), quanca01 (Quản ca), nghiviec01 (đã vô hiệu hóa).

Phiên chạy mẫu:

```
=== HỆ THỐNG PHỤC VỤ BÀN – ĐĂNG NHẬP ===
Tên đăng nhập (q để thoát): phucvu01
Mật khẩu:
>> Tên đăng nhập hoặc mật khẩu không đúng.
Tên đăng nhập (q để thoát): nghiviec01
Mật khẩu:
>> Tài khoản đã ngừng hoạt động, vui lòng liên hệ quản lý.
Tên đăng nhập (q để thoát): thungan01
Mật khẩu:
>> Đăng nhập thành công. Xin chào thungan01!
>> Mở màn hình chính: Thu ngân

--- Nhật ký đăng nhập ---
2026-11-27T09:05:36Z  phucvu01  INVALID_CREDENTIALS
2026-11-27T09:05:36Z  nghiviec01  DISABLED
2026-11-27T09:05:36Z  thungan01  SUCCESS
```

### 6.4 Kết quả kiểm thử (10/10 đạt)

| # | Kịch bản | Luồng |
| --- | --- | --- |
| 1 | Đúng tên và mật khẩu → tạo phiên, đúng vai trò, nhật ký SUCCESS | Chính |
| 2 | Tên không phân biệt hoa thường, bỏ khoảng trắng thừa | Chính |
| 3 | Thiếu thông tin → không tính lần sai, không ghi nhật ký | A1 |
| 4 | Sai mật khẩu và sai tên trả cùng một thông báo | A2 |
| 5 | Sai 5 lần → khóa tới 12:15; đúng mật khẩu lúc đang khóa vẫn bị từ chối | A2 → A3 |
| 6 | Hết 15 phút (đồng hồ giả lập) → đăng nhập lại được | A3 |
| 7 | Đăng nhập đúng giữa chừng → bộ đếm lần sai về 0 | Chính |
| 8 | Tài khoản vô hiệu hóa → từ chối dù đúng mật khẩu | A4 |
| 9 | Không lưu mật khẩu thô; cùng mật khẩu nhưng muối và băm khác nhau | Yêu cầu đặc biệt |
| 10 | Mảng mật khẩu bị xóa trắng sau khi xác thực | Yêu cầu đặc biệt |

**Giới hạn của bản minh họa:** dữ liệu nằm trong bộ nhớ, tắt chương trình là mất; muốn dùng CSDL thật chỉ cần viết thêm lớp JDBC hiện thực IUserAccountRepository và ILoginRecordRepository, không sửa các lớp còn lại.

---
_Xuất từ Claude Doc: https://claude.ai/artifact/GBL4F6ccV2Uh2HEMfMvCJZ — mẫu use case Đăng nhập._
