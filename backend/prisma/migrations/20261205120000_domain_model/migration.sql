-- Việc 8 (issue #15): toàn bộ bảng còn lại của mô hình miền (docs/uml/mo-hinh-mien.puml).
-- Phần đầu do Prisma sinh từ schema.prisma (gồm unique một phần BR-D09, BR-F01), phần cuối viết tay cho CHECK.

-- CreateEnum
CREATE TYPE "TableStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'NEEDS_CLEANING', 'OUT_OF_SERVICE');

-- CreateEnum
CREATE TYPE "ReservationStatus" AS ENUM ('BOOKED', 'CHECKED_IN', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('SERVING', 'AWAITING_PAYMENT', 'PAID', 'CLOSED');

-- CreateEnum
CREATE TYPE "OrderLineStatus" AS ENUM ('NOT_SENT', 'SENT', 'IN_PROGRESS', 'READY', 'SERVED', 'CANCELLED', 'RETURNED');

-- CreateEnum
CREATE TYPE "CancelRequestStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'AWAITING_APPROVAL', 'APPROVED', 'DENIED');

-- CreateEnum
CREATE TYPE "PrepStation" AS ENUM ('KITCHEN', 'BAR');

-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('OPEN', 'PARTIALLY_PAID', 'PAID');

-- CreateEnum
CREATE TYPE "SplitMode" AS ENUM ('NONE', 'BY_ITEM', 'EQUAL', 'BY_AMOUNT');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'CARD');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ExcessStatus" AS ENUM ('AWAITING_REFUND', 'REFUNDED');

-- CreateEnum
CREATE TYPE "ShiftStatus" AS ENUM ('OPEN', 'HANDED_OVER', 'CLOSED');

-- CreateTable
CREATE TABLE "area" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "area_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dining_table" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "capacity" INTEGER NOT NULL,
    "status" "TableStatus" NOT NULL DEFAULT 'AVAILABLE',
    "area_id" INTEGER NOT NULL,

    CONSTRAINT "dining_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_group" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "tax_group_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "menu_item" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "station" "PrepStation" NOT NULL,
    "is_alcohol" BOOLEAN NOT NULL DEFAULT false,
    "sold_out" BOOLEAN NOT NULL DEFAULT false,
    "quick_serve" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "tax_group_id" INTEGER NOT NULL,

    CONSTRAINT "menu_item_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_unit" (
    "id" SERIAL NOT NULL,
    "menu_item_id" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "bottles_per_unit" INTEGER,
    "refund_per_bottle" INTEGER,

    CONSTRAINT "sale_unit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservation" (
    "id" SERIAL NOT NULL,
    "customer_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "arrival_time" TIMESTAMPTZ NOT NULL,
    "note" TEXT,
    "status" "ReservationStatus" NOT NULL DEFAULT 'BOOKED',
    "extended_until" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservation_table" (
    "reservation_id" INTEGER NOT NULL,
    "table_id" INTEGER NOT NULL,

    CONSTRAINT "reservation_table_pkey" PRIMARY KEY ("reservation_id","table_id")
);

-- CreateTable
CREATE TABLE "service_session" (
    "id" SERIAL NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "opened_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ,
    "status" "SessionStatus" NOT NULL DEFAULT 'SERVING',
    "close_reason" TEXT,
    "qr_token" TEXT NOT NULL,
    "assigned_staff_id" INTEGER NOT NULL,
    "reservation_id" INTEGER,
    "line_version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "service_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "session_table" (
    "id" SERIAL NOT NULL,
    "session_id" INTEGER NOT NULL,
    "table_id" INTEGER NOT NULL,
    "attached_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "detached_at" TIMESTAMPTZ,

    CONSTRAINT "session_table_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_order" (
    "id" SERIAL NOT NULL,
    "session_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by_id" INTEGER NOT NULL,
    "request_key" TEXT,
    "sent_at" TIMESTAMPTZ,
    "sent_by_id" INTEGER,

    CONSTRAINT "customer_order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_line" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "sale_unit_id" INTEGER NOT NULL,
    "prep_ticket_id" INTEGER,
    "unit_price" INTEGER NOT NULL,
    "note" TEXT,
    "status" "OrderLineStatus" NOT NULL DEFAULT 'NOT_SENT',
    "qty_ordered" INTEGER NOT NULL,
    "qty_sent" INTEGER NOT NULL DEFAULT 0,
    "qty_prepared" INTEGER NOT NULL DEFAULT 0,
    "qty_served" INTEGER NOT NULL DEFAULT 0,
    "qty_cancelled" INTEGER NOT NULL DEFAULT 0,
    "qty_returned" INTEGER NOT NULL DEFAULT 0,
    "qty_waived" INTEGER NOT NULL DEFAULT 0,
    "replaces_id" INTEGER,
    "ready_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "order_line_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cancel_request" (
    "id" SERIAL NOT NULL,
    "order_line_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CancelRequestStatus" NOT NULL DEFAULT 'PENDING',
    "stoppable_qty" INTEGER,
    "requested_by_id" INTEGER NOT NULL,
    "confirmed_by_id" INTEGER,
    "approved_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "cancel_request_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prep_ticket" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "station" "PrepStation" NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "print_count" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "prep_ticket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice" (
    "id" SERIAL NOT NULL,
    "code" TEXT NOT NULL,
    "session_id" INTEGER NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'OPEN',
    "split_mode" "SplitMode" NOT NULL DEFAULT 'NONE',
    "assigned_amount" INTEGER,
    "issued_at" TIMESTAMPTZ,
    "discount_amount" INTEGER NOT NULL DEFAULT 0,
    "discount_reason" TEXT,
    "discount_approved_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "version" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_line" (
    "invoice_id" INTEGER NOT NULL,
    "order_line_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "invoice_line_pkey" PRIMARY KEY ("invoice_id","order_line_id")
);

-- CreateTable
CREATE TABLE "payment" (
    "id" SERIAL NOT NULL,
    "invoice_id" INTEGER NOT NULL,
    "shift_id" INTEGER NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" INTEGER NOT NULL,
    "allocated_amount" INTEGER NOT NULL,
    "excess_amount" INTEGER NOT NULL DEFAULT 0,
    "excess_status" "ExcessStatus",
    "excess_refund_ref" TEXT,
    "excess_refund_reason" TEXT,
    "tendered_amount" INTEGER,
    "change_amount" INTEGER,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "reference" TEXT,
    "paid_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tax_rate" (
    "id" SERIAL NOT NULL,
    "tax_group_id" INTEGER NOT NULL,
    "rate" DECIMAL(5,2) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,

    CONSTRAINT "tax_rate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift" (
    "id" SERIAL NOT NULL,
    "staff_id" INTEGER NOT NULL,
    "supervisor_id" INTEGER NOT NULL,
    "started_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ,
    "status" "ShiftStatus" NOT NULL DEFAULT 'OPEN',

    CONSTRAINT "shift_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shift_area" (
    "shift_id" INTEGER NOT NULL,
    "area_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shift_area_pkey" PRIMARY KEY ("shift_id","area_id")
);

-- CreateTable
CREATE TABLE "handover" (
    "id" SERIAL NOT NULL,
    "from_shift_id" INTEGER NOT NULL,
    "to_shift_id" INTEGER,
    "intended_receiver_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collected_on_behalf" INTEGER NOT NULL DEFAULT 0,
    "cash_difference" INTEGER,
    "note" TEXT,
    "snapshot" JSONB NOT NULL,
    "confirmed_at" TIMESTAMPTZ,
    "approved_by_id" INTEGER,

    CONSTRAINT "handover_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "handover_addendum" (
    "id" SERIAL NOT NULL,
    "handover_id" INTEGER NOT NULL,
    "author_id" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "handover_addendum_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cash_closing" (
    "id" SERIAL NOT NULL,
    "shift_id" INTEGER NOT NULL,
    "counted_cash" INTEGER NOT NULL,
    "explanation" TEXT,
    "confirmed_by_id" INTEGER,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cash_closing_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "area_name_key" ON "area"("name");

-- CreateIndex
CREATE UNIQUE INDEX "dining_table_code_key" ON "dining_table"("code");

-- CreateIndex
CREATE INDEX "dining_table_area_id_idx" ON "dining_table"("area_id");

-- CreateIndex
CREATE UNIQUE INDEX "tax_group_name_key" ON "tax_group"("name");

-- CreateIndex
CREATE UNIQUE INDEX "menu_item_name_key" ON "menu_item"("name");

-- CreateIndex
CREATE INDEX "menu_item_tax_group_id_idx" ON "menu_item"("tax_group_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_unit_menu_item_id_name_key" ON "sale_unit"("menu_item_id", "name");

-- CreateIndex
CREATE INDEX "reservation_arrival_time_idx" ON "reservation"("arrival_time");

-- CreateIndex
CREATE INDEX "reservation_table_table_id_idx" ON "reservation_table"("table_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_session_qr_token_key" ON "service_session"("qr_token");

-- CreateIndex
CREATE UNIQUE INDEX "service_session_reservation_id_key" ON "service_session"("reservation_id");

-- CreateIndex
CREATE INDEX "service_session_status_idx" ON "service_session"("status");

-- CreateIndex
CREATE INDEX "service_session_assigned_staff_id_idx" ON "service_session"("assigned_staff_id");

-- CreateIndex
CREATE INDEX "session_table_session_id_idx" ON "session_table"("session_id");

-- CreateIndex
CREATE UNIQUE INDEX "session_table_open_table_key" ON "session_table"("table_id") WHERE ("detached_at" IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "customer_order_request_key_key" ON "customer_order"("request_key");

-- CreateIndex
CREATE INDEX "customer_order_session_id_idx" ON "customer_order"("session_id");

-- CreateIndex
CREATE INDEX "order_line_order_id_idx" ON "order_line"("order_id");

-- CreateIndex
CREATE INDEX "order_line_status_idx" ON "order_line"("status");

-- CreateIndex
CREATE INDEX "cancel_request_order_line_id_idx" ON "cancel_request"("order_line_id");

-- CreateIndex
CREATE INDEX "cancel_request_status_idx" ON "cancel_request"("status");

-- CreateIndex
CREATE UNIQUE INDEX "prep_ticket_order_id_station_key" ON "prep_ticket"("order_id", "station");

-- CreateIndex
CREATE UNIQUE INDEX "invoice_code_key" ON "invoice"("code");

-- CreateIndex
CREATE INDEX "invoice_session_id_idx" ON "invoice"("session_id");

-- CreateIndex
CREATE INDEX "invoice_line_order_line_id_idx" ON "invoice_line"("order_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_reference_key" ON "payment"("reference");

-- CreateIndex
CREATE INDEX "payment_invoice_id_idx" ON "payment"("invoice_id");

-- CreateIndex
CREATE INDEX "payment_shift_id_idx" ON "payment"("shift_id");

-- CreateIndex
CREATE INDEX "tax_rate_tax_group_id_valid_from_idx" ON "tax_rate"("tax_group_id", "valid_from");

-- CreateIndex
CREATE INDEX "shift_staff_id_idx" ON "shift"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "shift_open_staff_key" ON "shift"("staff_id") WHERE (status = 'OPEN');

-- CreateIndex
CREATE INDEX "shift_area_area_id_idx" ON "shift_area"("area_id");

-- CreateIndex
CREATE UNIQUE INDEX "handover_from_shift_id_key" ON "handover"("from_shift_id");

-- CreateIndex
CREATE INDEX "handover_to_shift_id_idx" ON "handover"("to_shift_id");

-- CreateIndex
CREATE INDEX "handover_addendum_handover_id_idx" ON "handover_addendum"("handover_id");

-- CreateIndex
CREATE UNIQUE INDEX "cash_closing_shift_id_key" ON "cash_closing"("shift_id");

-- AddForeignKey
ALTER TABLE "dining_table" ADD CONSTRAINT "dining_table_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "menu_item" ADD CONSTRAINT "menu_item_tax_group_id_fkey" FOREIGN KEY ("tax_group_id") REFERENCES "tax_group"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_unit" ADD CONSTRAINT "sale_unit_menu_item_id_fkey" FOREIGN KEY ("menu_item_id") REFERENCES "menu_item"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_table" ADD CONSTRAINT "reservation_table_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservation_table" ADD CONSTRAINT "reservation_table_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_table" ADD CONSTRAINT "session_table_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "service_session"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "session_table" ADD CONSTRAINT "session_table_table_id_fkey" FOREIGN KEY ("table_id") REFERENCES "dining_table"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "service_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_order" ADD CONSTRAINT "customer_order_sent_by_id_fkey" FOREIGN KEY ("sent_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "customer_order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_sale_unit_id_fkey" FOREIGN KEY ("sale_unit_id") REFERENCES "sale_unit"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_prep_ticket_id_fkey" FOREIGN KEY ("prep_ticket_id") REFERENCES "prep_ticket"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_replaces_id_fkey" FOREIGN KEY ("replaces_id") REFERENCES "order_line"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancel_request" ADD CONSTRAINT "cancel_request_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancel_request" ADD CONSTRAINT "cancel_request_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancel_request" ADD CONSTRAINT "cancel_request_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancel_request" ADD CONSTRAINT "cancel_request_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prep_ticket" ADD CONSTRAINT "prep_ticket_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "customer_order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "service_session"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_discount_approved_by_id_fkey" FOREIGN KEY ("discount_approved_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_order_line_id_fkey" FOREIGN KEY ("order_line_id") REFERENCES "order_line"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment" ADD CONSTRAINT "payment_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tax_rate" ADD CONSTRAINT "tax_rate_tax_group_id_fkey" FOREIGN KEY ("tax_group_id") REFERENCES "tax_group"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift" ADD CONSTRAINT "shift_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift" ADD CONSTRAINT "shift_supervisor_id_fkey" FOREIGN KEY ("supervisor_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_area" ADD CONSTRAINT "shift_area_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shift"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shift_area" ADD CONSTRAINT "shift_area_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "area"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover" ADD CONSTRAINT "handover_from_shift_id_fkey" FOREIGN KEY ("from_shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover" ADD CONSTRAINT "handover_to_shift_id_fkey" FOREIGN KEY ("to_shift_id") REFERENCES "shift"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover" ADD CONSTRAINT "handover_intended_receiver_id_fkey" FOREIGN KEY ("intended_receiver_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover" ADD CONSTRAINT "handover_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_addendum" ADD CONSTRAINT "handover_addendum_handover_id_fkey" FOREIGN KEY ("handover_id") REFERENCES "handover"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "handover_addendum" ADD CONSTRAINT "handover_addendum_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_closing" ADD CONSTRAINT "cash_closing_shift_id_fkey" FOREIGN KEY ("shift_id") REFERENCES "shift"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cash_closing" ADD CONSTRAINT "cash_closing_confirmed_by_id_fkey" FOREIGN KEY ("confirmed_by_id") REFERENCES "account"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===== Viết tay: ràng buộc CHECK, Prisma chưa biểu diễn được (docs/05-co-so-du-lieu.md, mục 4) =====

-- Số lượng, tiền không âm, quan hệ giữa các số lượng của dòng món (BR-C01 bản chốt ở PR #55, BR-C07, BR-E03).
-- Không có qty_prepared <= qty_ordered - qty_cancelled vì hủy món đã làm không giảm số đã chuẩn bị
ALTER TABLE "dining_table" ADD CONSTRAINT "dining_table_capacity_check" CHECK ("capacity" > 0);
ALTER TABLE "reservation" ADD CONSTRAINT "reservation_guest_count_check" CHECK ("guest_count" >= 1);
ALTER TABLE "service_session" ADD CONSTRAINT "service_session_guest_count_check" CHECK ("guest_count" >= 1);
ALTER TABLE "sale_unit" ADD CONSTRAINT "sale_unit_price_check" CHECK ("price" >= 0 AND ("refund_per_bottle" IS NULL OR "refund_per_bottle" >= 0) AND ("bottles_per_unit" IS NULL OR "bottles_per_unit" > 0));
ALTER TABLE "order_line" ADD CONSTRAINT "order_line_qty_check" CHECK (
  "unit_price" >= 0
  AND "qty_ordered" > 0
  AND "qty_sent" >= 0 AND "qty_prepared" >= 0 AND "qty_served" >= 0
  AND "qty_cancelled" >= 0 AND "qty_returned" >= 0 AND "qty_waived" >= 0
  AND "qty_cancelled" <= "qty_ordered"
  AND "qty_sent" <= "qty_ordered"
  AND "qty_served" <= "qty_prepared"
  AND "qty_prepared" <= "qty_ordered"
  AND "qty_served" + "qty_cancelled" <= "qty_ordered"
  AND "qty_returned" + "qty_waived" <= "qty_served"
);
ALTER TABLE "cancel_request" ADD CONSTRAINT "cancel_request_quantity_check" CHECK ("quantity" > 0 AND ("stoppable_qty" IS NULL OR "stoppable_qty" >= 0));
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_amount_check" CHECK ("discount_amount" >= 0 AND ("assigned_amount" IS NULL OR "assigned_amount" >= 0));
ALTER TABLE "invoice_line" ADD CONSTRAINT "invoice_line_quantity_check" CHECK ("quantity" > 0);
-- Thanh toán (BR-E09, chốt ở #53): số thực nhận = phần vào hóa đơn + phần chuyển khoản dư, tiền mặt: khách đưa - tiền thối = số thực nhận.
ALTER TABLE "payment" ADD CONSTRAINT "payment_amount_check" CHECK (
  "amount" > 0
  AND "allocated_amount" >= 0 AND "excess_amount" >= 0
  AND "allocated_amount" + "excess_amount" = "amount"
  AND ("excess_status" IS NULL) = ("excess_amount" = 0)
  AND ("tendered_amount" IS NULL OR ("tendered_amount" >= 0 AND "tendered_amount" - COALESCE("change_amount", 0) = "amount"))
  AND ("change_amount" IS NULL OR "change_amount" >= 0)
);
ALTER TABLE "tax_rate" ADD CONSTRAINT "tax_rate_check" CHECK ("rate" >= 0 AND ("valid_to" IS NULL OR "valid_to" >= "valid_from"));
ALTER TABLE "cash_closing" ADD CONSTRAINT "cash_closing_counted_cash_check" CHECK ("counted_cash" >= 0);
ALTER TABLE "handover" ADD CONSTRAINT "handover_collected_check" CHECK ("collected_on_behalf" >= 0);
