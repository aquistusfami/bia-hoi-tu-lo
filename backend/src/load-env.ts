// Khi chạy ngoài Docker: nạp backend/.env trước mọi import khác. Trong Docker không có file này.
try {
  process.loadEnvFile();
} catch {
  // không có .env: dùng biến môi trường sẵn có
}
