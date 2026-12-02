# Bài tập lớn PTTKHT - Bia hơi Tự Lo

- repo created...

> [!NOTE]
> bắt đầu thôi ae

## Chạy

Cần Docker. Trên máy làm máy chủ:

```bash
docker compose up -d --build
```

Mở `https://<IP máy chủ>` (máy khác cùng Wi-Fi dùng IP nội bộ của máy này). Lần đầu trình duyệt cảnh báo chứng chỉ vì chứng chỉ do máy chủ tự cấp trong LAN; chọn tiếp tục.

Tài khoản mẫu: `phucvu01`, `bep01`, `quaybia01`, `thungan01`, `quanca01`, mật khẩu `Bia@2026`.

Biến tùy chọn (file `.env` cạnh `docker-compose.yml`): `JWT_SECRET` (ít nhất 32 byte, nếu bỏ trống thì khởi động lại phải đăng nhập lại), `POSTGRES_PASSWORD`, `SEED_PASSWORD`, `HTTP_PORT`, `HTTPS_PORT`.

Lệnh phát triển: xem mục **Lệnh** trong [`CLAUDE.md`](CLAUDE.md). Tài liệu: [`docs/`](docs/).
