-- Yêu cầu trả đồ chai/lon/két chờ quầy bia xác nhận (UC-E01 bước 5–7, BR-C08, BR-E02, BR-E04).
-- Bảng thuộc module session. Phần trên do prisma migrate dev --create-only sinh; phần cuối viết tay.

-- CreateEnum
CREATE TYPE "ReturnRequestStatus" AS ENUM ('PENDING', 'CONFIRMED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "return_request" (
    "id" SERIAL NOT NULL,
    "order_line_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "confirmed_qty" INTEGER,
    "status" "ReturnRequestStatus" NOT NULL DEFAULT 'PENDING',
    "requested_by_id" INTEGER NOT NULL,
    "confirmed_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "return_request_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "return_request_order_line_id_idx" ON "return_request"("order_line_id");

-- CreateIndex
CREATE INDEX "return_request_status_idx" ON "return_request"("status");

-- CreateIndex
CREATE UNIQUE INDEX "return_request_pending_line_key" ON "return_request"("order_line_id") WHERE (status = 'PENDING');

-- AddForeignKey
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===== Viết tay: Prisma không sinh CHECK =====
-- Số ghi > 0; số quầy bia xác nhận trong 0..quantity (UC-E01 A4: chỉ được nhận ít hơn hoặc bằng số đã ghi).
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_quantity_check" CHECK (
  "quantity" > 0
  AND ("confirmed_qty" IS NULL OR "confirmed_qty" BETWEEN 0 AND "quantity")
);

-- Cột theo trạng thái (biểu đồ trạng thái Yêu cầu trả đồ). status NOT NULL nên CASE luôn ra TRUE/FALSE.
-- PENDING: chưa xử lý, ba cột kết quả NULL. CONFIRMED: đủ số nhận, người xác nhận, thời điểm.
-- WITHDRAWN: chỉ có thời điểm rút, không có số nhận hay người xác nhận.
ALTER TABLE "return_request" ADD CONSTRAINT "return_request_status_check" CHECK (
  CASE "status"
    WHEN 'PENDING' THEN "confirmed_qty" IS NULL AND "confirmed_by_id" IS NULL AND "resolved_at" IS NULL
    WHEN 'CONFIRMED' THEN "confirmed_qty" IS NOT NULL AND "confirmed_by_id" IS NOT NULL AND "resolved_at" IS NOT NULL
    WHEN 'WITHDRAWN' THEN "resolved_at" IS NOT NULL AND "confirmed_qty" IS NULL AND "confirmed_by_id" IS NULL
  END
);
