-- Добавляем поля, которые текущие лента, архив и история платежей уже читают через Prisma.
ALTER TABLE "Lead" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Purchase" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);
ALTER TABLE "Transaction" ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Lead_categoryId_status_deletedAt_createdAt_idx"
  ON "Lead"("categoryId", "status", "deletedAt", "createdAt");
CREATE INDEX IF NOT EXISTS "Lead_deletedAt_idx" ON "Lead"("deletedAt");
CREATE INDEX IF NOT EXISTS "Purchase_userId_deletedAt_idx" ON "Purchase"("userId", "deletedAt");
CREATE INDEX IF NOT EXISTS "Purchase_leadId_idx" ON "Purchase"("leadId");
CREATE INDEX IF NOT EXISTS "Transaction_userId_deletedAt_createdAt_idx"
  ON "Transaction"("userId", "deletedAt", "createdAt");

-- В старых установках сумма заказа хранится в amountKopecks.
ALTER TABLE "PaymentOrder" ADD COLUMN IF NOT EXISTS "amount" INTEGER;
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = current_schema() AND table_name = 'PaymentOrder' AND column_name = 'amountKopecks'
  ) THEN
    UPDATE "PaymentOrder" SET "amount" = "amountKopecks"::INTEGER WHERE "amount" IS NULL;
    ALTER TABLE "PaymentOrder" ALTER COLUMN "amountKopecks" DROP NOT NULL;
  END IF;
END $$;
ALTER TABLE "PaymentOrder" ALTER COLUMN "amount" SET NOT NULL;
