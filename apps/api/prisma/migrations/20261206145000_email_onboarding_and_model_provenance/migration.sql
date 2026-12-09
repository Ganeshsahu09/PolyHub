BEGIN;

ALTER TABLE "users"
  ADD COLUMN "emailVerifiedAt" TIMESTAMP(3),
  ADD COLUMN "emailVerificationRequired" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "models_3d" ADD COLUMN "provenance" JSONB;

CREATE TYPE "EmailChallengePurpose" AS ENUM ('VERIFY_EMAIL', 'RESET_PASSWORD');

CREATE TABLE "email_challenges" (
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "purpose" "EmailChallengePurpose" NOT NULL,
  "generation" TEXT NOT NULL,
  "digest" CHAR(64) NOT NULL,
  "sessionVersion" INTEGER NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0 CHECK ("attempts" BETWEEN 0 AND 5),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "resendAfter" TIMESTAMP(3) NOT NULL,
  "consumedAt" TIMESTAMP(3),
  CONSTRAINT "email_challenges_pkey" PRIMARY KEY ("userId", "purpose")
);

COMMIT;
