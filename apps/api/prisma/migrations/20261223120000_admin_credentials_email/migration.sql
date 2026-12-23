-- Admin-created accounts with auto-generated credentials + credentials email tracking
ALTER TYPE "AccountStatus" ADD VALUE IF NOT EXISTS 'EMAIL_SENT';

ALTER TABLE "User"
  ADD COLUMN "passwordFingerprint" TEXT,
  ADD COLUMN "credentialsSentAt" TIMESTAMP(3),
  ADD COLUMN "credentialsEmailCount" INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX "User_passwordFingerprint_key" ON "User"("passwordFingerprint");
