ALTER TABLE "User" ADD COLUMN "email" VARCHAR(254);

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

CREATE TABLE "RegistrationCode" (
    "email" VARCHAR(254) NOT NULL,
    "challengeId" UUID NOT NULL,
    "codeHash" CHAR(64) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RegistrationCode_pkey" PRIMARY KEY ("email")
);

CREATE INDEX "RegistrationCode_expiresAt_idx" ON "RegistrationCode"("expiresAt");
