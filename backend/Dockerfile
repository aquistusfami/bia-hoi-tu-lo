FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
# Mỗi lần khởi động: áp migration mới, nạp dữ liệu mẫu (upsert, chạy lại không sao), rồi chạy API.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed && node dist/main.js"]
