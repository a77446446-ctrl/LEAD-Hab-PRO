-- Миграция может быть запущена повторно после аварийного деплоя.
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "capturePhotos" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Category" ADD COLUMN IF NOT EXISTS "showReactions" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS "LeadMedia" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "leadId" TEXT,
  "position" INTEGER NOT NULL,
  "mimeType" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL CHECK ("bytes" > 0 AND "bytes" <= 5242880),
  "ready" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadMedia_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "LeadMedia_leadId_position_key" ON "LeadMedia"("leadId", "position");
CREATE INDEX IF NOT EXISTS "LeadMedia_leadId_ready_idx" ON "LeadMedia"("leadId", "ready");
CREATE INDEX IF NOT EXISTS "LeadMedia_createdAt_idx" ON "LeadMedia"("createdAt");
