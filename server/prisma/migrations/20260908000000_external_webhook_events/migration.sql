CREATE TABLE "ExternalWebhookEvent" (
 "id" TEXT NOT NULL,
 "provider" TEXT NOT NULL,
 "type" TEXT NOT NULL,
 "paymentId" UUID NOT NULL,
 "outcome" TEXT NOT NULL,
 "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ExternalWebhookEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ExternalWebhookEvent_paymentId_createdAt_idx" ON "ExternalWebhookEvent"("paymentId", "createdAt");
