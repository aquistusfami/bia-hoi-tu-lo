<div align="center">

# Bia hơi Tự Lo

**Hệ thống quản lý phục vụ bàn cho nhà hàng bia hơi**

Đón khách, gọi món, điều phối bếp và quầy bia, phục vụ, thanh toán, giao ca: mỗi vai trò dùng một màn hình riêng, mọi thiết bị trong quán cập nhật trực tiếp.

![NestJS](https://img.shields.io/badge/NestJS-12-E0234E?logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-7-2D3748?logo=prisma&logoColor=white)
![Docker Compose](https://img.shields.io/badge/Docker_Compose-một_lệnh-2496ED?logo=docker&logoColor=white)

![Sơ đồ bàn trên máy tính, gọi món trên điện thoại và trang khách theo dõi món qua QR](docs/anh-readme/preview.png)

</div>

Bài tập lớn môn **Phân tích và thiết kế hệ thống hướng đối tượng**, đề tài *Phân tích, thiết kế và xây dựng hệ thống thông tin quản lý phục vụ bàn tại một nhà hàng bia hơi*. Nhóm 5 người làm theo RUP rút gọn, lặp theo tuần: use case → phân tích → thiết kế → cơ sở dữ liệu → cài đặt → kiểm thử.

## Mục lục

- [Tính năng](#tính-năng)
- [Ảnh màn hình](#ảnh-màn-hình)
- [Chạy thử](#chạy-thử)
- [Phát triển](#phát-triển)
- [Kiến trúc](#kiến-trúc)
- [Tài liệu](#tài-liệu)
- [Nhóm thực hiện](#nhóm-thực-hiện)

## Tính năng

| Vai trò | Thiết bị | Việc làm trên hệ thống |
| --- | --- | --- |
| **Phục vụ** | Điện thoại | Nhận ca theo khu vực, xem sơ đồ bàn, đón khách mở phiên, gọi món và gọi thêm, mang món sẵn sàng ra bàn, đổi hoặc hủy món, chuyển bàn, kiểm đồ trả lại |
| **Bếp, quầy bia** | Máy tính bảng | Nhận phiếu theo bàn, chuyển món Đã gửi → Đang làm → Sẵn sàng (cả từng phần), báo hết món, xử lý yêu cầu hủy, xác nhận đồ trả |
| **Thu ngân** | Máy tính | Lập tạm tính, thu tiền mặt hoặc chuyển khoản, thanh toán hỗn hợp, xử lý khách bỏ về, chốt ca và đối soát tiền |
| **Quản ca** | Máy tính | Duyệt hủy món và miễn tiền bằng PIN, duyệt biên bản bàn giao ca, quản lý thực đơn, tài khoản, tham số, xem nhật ký thao tác |
| **Khách** | Điện thoại của khách | Quét QR trên bàn để theo dõi món đã gọi đang ở bước nào |

Thuế GTGT tính theo phương pháp khấu trừ, suất thuế gắn với nhóm món và có ngày hiệu lực. Mọi thao tác thay đổi dữ liệu đều được ghi nhật ký và nhật ký chỉ ghi thêm, không sửa được.

## Ảnh màn hình

### Phục vụ trên điện thoại

<table>
  <tr>
    <td align="center" width="33%"><img src="docs/anh-readme/goi-mon-dt.png" alt="Gọi món: chạm món để thêm vào giỏ, xác nhận đã đọc lại rồi gửi bếp/quầy"><br><sub>Gọi món: chạm để thêm vào giỏ, xác nhận đã đọc lại order rồi gửi bếp/quầy</sub></td>
    <td align="center" width="33%"><img src="docs/anh-readme/mang-mon-dt.png" alt="Mang món: danh sách món sẵn sàng theo bàn"><br><sub>Mang món: món sẵn sàng gom theo bàn</sub></td>
    <td align="center" width="33%"><img src="docs/anh-readme/qr-dt.png" alt="Trang khách theo dõi món qua QR"><br><sub>Khách quét QR trên bàn để theo dõi món</sub></td>
  </tr>
</table>

### Sơ đồ bàn

Trạng thái từng bàn theo khu vực: số khách, thời gian ngồi, số món đang chờ mang ra. Bàn chờ thanh toán và bàn ngừng sử dụng có màu riêng.

![Sơ đồ bàn theo khu vực](docs/anh-readme/so-do-ban.png)

### Bếp và quầy bia

Mỗi bàn một phiếu, món đang làm được đánh dấu. Bếp báo hết món ngay trên màn hình, và món hết sẽ biến khỏi thực đơn gọi món ở mọi máy phục vụ.

![Màn hình bếp](docs/anh-readme/bep.png)

<details>
<summary>Quầy bia trên máy tính bảng</summary>

![Màn hình quầy bia](docs/anh-readme/quay-bia.png)

</details>

### Thu ngân

Phiếu tạm tính tách thuế theo từng suất (8%, 10%). Thu ngân có thể thanh toán, tính lại, kiểm đồ lại hoặc in tạm tính.

![Phiếu tạm tính của thu ngân](docs/anh-readme/thanh-toan.png)

### Quản ca

Nhật ký thao tác lọc theo thời gian, người thực hiện, loại thao tác và đối tượng.

![Nhật ký thao tác](docs/anh-readme/nhat-ky.png)

## Chạy thử

Cần Docker. Trên máy đóng vai máy chủ của quán, chạy:

```bash
docker compose up -d --build
```

Mở `https://<IP máy chủ>`. Các máy khác trong cùng Wi-Fi dùng IP nội bộ của máy chủ. Lần đầu mở, trình duyệt sẽ cảnh báo chứng chỉ, vì chứng chỉ do máy chủ tự cấp trong mạng nội bộ. Chọn tiếp tục.

| Tài khoản | Vai trò |
| --- | --- |
| `phucvu01`, `phucvu02` | Phục vụ |
| `bep01` | Bếp |
| `quaybia01` | Quầy bia |
| `thungan01` | Thu ngân |
| `quanca01` | Quản ca |

Mật khẩu chung là `Bia@2026`. Mã PIN (đăng nhập nhanh và quản ca duyệt) có trong [`docs/05-co-so-du-lieu.md`](docs/05-co-so-du-lieu.md).

CSDL được sao lưu khi khởi động và mỗi ngày một lần vào thư mục `backups/`. Lệnh khôi phục ghi ở đầu [`backup/backup.sh`](backup/backup.sh).

Muốn xem cập nhật trực tiếp, hãy mở mỗi vai trò ở một trình duyệt hoặc cửa sổ ẩn danh riêng. Mỗi nhân viên phải **nhận ca** trước khi thao tác.

<details>
<summary>Biến môi trường tùy chọn</summary>

Đặt trong file `.env` cạnh `docker-compose.yml`:

| Biến | Ý nghĩa |
| --- | --- |
| `JWT_SECRET` | Khóa ký phiên đăng nhập, ít nhất 32 byte. Bỏ trống thì mỗi lần khởi động lại phải đăng nhập lại |
| `PHONE_KEY` | Khóa mã hóa số điện thoại khách đặt bàn (AES-256-GCM), dùng chung khi chạy nhiều lần. Bỏ trống thì suy khóa từ chuỗi kết nối CSDL (đủ cho bản thử); chạy thật phải đặt khóa riêng và không đổi |
| `POSTGRES_PASSWORD` | Mật khẩu PostgreSQL |
| `SEED_PASSWORD` | Mật khẩu của các tài khoản mẫu |
| `HTTP_PORT`, `HTTPS_PORT` | Cổng ra ngoài, mặc định 80 và 443 |
| `BACKUP_HOUR`, `BACKUP_KEEP_DAYS` | Giờ sao lưu hằng ngày và số ngày giữ bản sao lưu, mặc định 3 và 7 |

</details>

## Phát triển

Cần Node 24 trở lên và Docker.

```bash
docker compose up -d db                      # chỉ chạy CSDL, cổng 5432
cd backend && cp .env.example .env && npm ci
npx prisma migrate dev                       # áp migration, sinh Prisma Client
npx prisma db seed                           # dữ liệu mẫu
npm run start:dev                            # API ở http://localhost:3000/api

cd ../frontend && npm ci && npm run dev      # giao diện; /api được chuyển sang cổng 3000
```

| Lệnh | Chạy ở | Việc |
| --- | --- | --- |
| `npm test` | `backend/`, `frontend/` | Unit test (Vitest), file `*.spec.ts` đặt cạnh code |
| `npm run test:e2e` | `backend/` | Test đầu cuối qua HTTP, cần CSDL đã seed |
| `npm run lint` | `backend/`, `frontend/` | Kiểm tra code |

Kết quả chạy 31 kịch bản nghiệm thu được ghi trong [`docs/06-kiem-thu.md`](docs/06-kiem-thu.md).

## Kiến trúc

Một ứng dụng web responsive. Backend là **modular monolith** gồm 8 module. Mỗi module có controller, service và repository riêng. Các module chỉ gọi nhau qua service và không đọc bảng của module khác.

```mermaid
flowchart LR
  subgraph LAN["Mạng nội bộ của quán"]
    direction LR
    D["Điện thoại, máy tính bảng, máy tính<br/>(React)"] -- "HTTPS, WebSocket" --> C["Caddy"]
    C --> B
    subgraph B["Backend NestJS"]
      direction TB
      M1["Tài khoản và phân quyền"] ~~~ M2["Danh mục"] ~~~ M3["Đặt bàn"] ~~~ M4["Phiên và order"]
      M5["Điều phối bếp/quầy"] ~~~ M6["Thanh toán"] ~~~ M7["Ca và đối soát"] ~~~ M8["Nhật ký và báo cáo"]
    end
    B --> P[("PostgreSQL")]
  end
```

Một số quyết định kỹ thuật bám theo quy tắc nghiệp vụ trong [`docs/02-quy-tac-nghiep-vu.md`](docs/02-quy-tac-nghiep-vu.md):

| Kỹ thuật | Mục đích | Quy tắc |
| --- | --- | --- |
| Idempotency key khi gửi order | Mạng chập chờn, bấm gửi lại không tạo order trùng | BR-B06 |
| Khóa lạc quan trên hóa đơn và dòng món | Hai thu ngân hoặc hai phục vụ cùng sửa thì người sau nhận lỗi, không ghi đè | BR-E12 |
| Khóa phiên trước, dòng món sau | Không sửa được món nằm trong hóa đơn đã thu | BR-E08 |
| Kiểm quyền ở backend | Mọi route cần đăng nhập và có chính sách quyền riêng | BR-G01 |
| Nhật ký chỉ ghi thêm | Truy vết hủy món, miễn tiền, chênh lệch tiền | BR-G05 |
| Giờ theo máy chủ | Thời gian ngồi, thời điểm thu tiền không phụ thuộc đồng hồ thiết bị | BR-G10 |
| Tham số P01–P20 lưu trong CSDL | Đổi ngưỡng, thời hạn, thông tin in hóa đơn mà không cần sửa code; thay đổi có ngày hiệu lực và được ghi nhật ký | BR-H13 |

<details>
<summary>Cấu trúc thư mục</summary>

```
backend/
  prisma/              schema.prisma, migration có phiên bản, seed.ts
  src/
    auth/              tài khoản, đăng nhập, phân quyền
    catalog/           thực đơn, đơn vị bán, bàn, khu vực, tham số
    reservation/       đặt bàn
    session/           phiên phục vụ, order, phục vụ, đổi/hủy/trả món, QR
    dispatch/          phiếu bếp/quầy, trạng thái món, báo hết món
    payment/           hóa đơn, thanh toán, thuế, báo cáo doanh thu
    shift/             ca, bàn giao, chốt ca thu ngân
    audit/             nhật ký thao tác
    common/            đồng hồ, tham số, WebSocket, Prisma
  test/                test đầu cuối
frontend/src/          giao diện theo vai trò (React + Vite)
docs/                  nghiệp vụ, quy tắc, đặc tả, CSDL, kiểm thử
docs/uml/              biểu đồ PlantUML theo nhóm nghiệp vụ
docker-compose.yml     db + backend + web (Caddy, HTTPS)
```

</details>

## Tài liệu

| Tài liệu | Nội dung |
| --- | --- |
| [Tổng quan nghiệp vụ](docs/01-tong-quan-nghiep-vu.md) | Phạm vi, 6 tác nhân, 31 nghiệp vụ, vòng đời trạng thái, phân tầng phạm vi, 31 kịch bản nghiệm thu |
| [Quy tắc nghiệp vụ](docs/02-quy-tac-nghiep-vu.md) | Quy tắc BR-A đến BR-H, tham số P01–P20, công thức tính tiền và thuế, ma trận phân quyền |
| [Phân công](docs/03-phan-cong.md) | Ai làm gì, lịch theo tuần, bảng theo dõi |
| [Cơ sở dữ liệu](docs/05-co-so-du-lieu.md) | ERD, lược đồ quan hệ, dữ liệu mẫu |
| [Kiểm thử](docs/06-kiem-thu.md) | Kết quả 31 kịch bản nghiệm thu |
| [Đặc tả use case](docs/dac-ta/) | Đặc tả, phân tích và thiết kế theo từng nhóm nghiệp vụ |
| [Mô hình miền](docs/uml/mo-hinh-mien.md) | Các lớp miền và ánh xạ thuật ngữ Việt – Anh |
| [Biểu đồ UML](docs/uml/) | Use case, hoạt động, tuần tự, lớp, trạng thái, kiến trúc gói (PlantUML) |

**Phạm vi cài đặt:** làm đủ tầng *Bắt buộc*. Tầng *Nên có* làm theo thứ tự ưu tiên: đặt bàn, tách hóa đơn theo món, thanh toán hỗn hợp, ghép bàn, theo dõi món qua QR. Tầng *Mở rộng* (tách phiên, đặt cọc, hoàn tiền, khách tự gọi món qua QR, hóa đơn điện tử, chạy offline) chỉ được phân tích trong báo cáo, không cài đặt. Kho, nhập hàng, lương và kế toán nằm ngoài phạm vi đề tài.

## Nhóm thực hiện

| Thành viên | Nhóm nghiệp vụ | Việc dùng chung |
| --- | --- | --- |
| TV1 · [@aquistusfami](https://github.com/aquistusfami) (trưởng nhóm) | F + G: ca, bàn giao, chốt ca thu ngân, đăng nhập, phân quyền | Kiến trúc, khung dự án, Docker, ghép báo cáo |
| TV2 · [@hieund2006-goat](https://github.com/hieund2006-goat) | A + D: đặt bàn, đón khách, chuyển/ghép bàn, dọn bàn | Trạng thái bàn, đặt bàn, phiên; danh mục bàn |
| TV3 · [@ltwwhmai](https://github.com/ltwwhmai) | B: gọi món, gửi bếp/quầy, chế biến, báo hết món | Thời gian thực (WebSocket), chống order trùng, thực đơn |
| TV4 · [@mynth05](https://github.com/mynth05) | E + H: kiểm đồ, tạm tính, tách bill, thanh toán, thuế | Trạng thái hóa đơn, công thức tính tiền và thuế |
| TV5 · [@tris44](https://github.com/tris44) | C: phục vụ món, đổi/hủy/trả món, xử lý sự cố | Mô hình miền, CSDL, điều phối kiểm thử |

Quy ước làm việc: mỗi tính năng làm trên nhánh `feature/<tên>` và merge vào `main` qua pull request, cần ít nhất một người review. Commit ghi mã nghiệp vụ (NV) hoặc quy tắc (BR) liên quan. Code, tên bảng và tên lớp viết bằng tiếng Anh; giao diện và tài liệu viết bằng tiếng Việt.
