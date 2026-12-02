-- CreateEnum
CREATE TYPE "SavingsKind" AS ENUM ('general', 'goal');

-- CreateEnum
CREATE TYPE "SavingsStatus" AS ENUM ('active', 'used', 'cancelled');

-- CreateEnum
CREATE TYPE "SavingsMovementType" AS ENUM ('deposit', 'withdrawal');

-- CreateEnum
CREATE TYPE "ReminderFrequency" AS ENUM ('weekly', 'monthly', 'yearly');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "lastExportAt" VARCHAR(19),
ADD COLUMN     "lastExportRevision" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "openingCents" BIGINT NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "Budget" (
    "userId" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "amountCents" BIGINT NOT NULL,

    CONSTRAINT "Budget_pkey" PRIMARY KEY ("userId","month")
);

-- CreateTable
CREATE TABLE "CategoryBudget" (
    "userId" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "category" VARCHAR(200) NOT NULL,
    "amountCents" BIGINT NOT NULL,

    CONSTRAINT "CategoryBudget_pkey" PRIMARY KEY ("userId","month","category")
);

-- CreateTable
CREATE TABLE "SavingsBucket" (
    "userId" UUID NOT NULL,
    "id" VARCHAR(200) NOT NULL,
    "kind" "SavingsKind" NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "targetCents" BIGINT,
    "targetDate" CHAR(10),
    "createdAt" VARCHAR(19) NOT NULL,
    "status" "SavingsStatus" NOT NULL,

    CONSTRAINT "SavingsBucket_pkey" PRIMARY KEY ("userId","id")
);

-- CreateTable
CREATE TABLE "SavingsMovement" (
    "userId" UUID NOT NULL,
    "id" VARCHAR(200) NOT NULL,
    "bucketId" VARCHAR(200) NOT NULL,
    "type" "SavingsMovementType" NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "occurredAt" VARCHAR(19) NOT NULL,
    "note" VARCHAR(4000) NOT NULL,

    CONSTRAINT "SavingsMovement_pkey" PRIMARY KEY ("userId","id")
);

-- CreateTable
CREATE TABLE "BillTemplate" (
    "userId" UUID NOT NULL,
    "id" VARCHAR(200) NOT NULL,
    "name" VARCHAR(40) NOT NULL,
    "type" "TransactionType" NOT NULL,
    "amountCents" BIGINT NOT NULL,
    "category" VARCHAR(200) NOT NULL,
    "note" VARCHAR(4000) NOT NULL,
    "includeInBudget" BOOLEAN NOT NULL,
    "frequency" "ReminderFrequency",
    "startDate" CHAR(10),
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "lastHandledDate" CHAR(10),

    CONSTRAINT "BillTemplate_pkey" PRIMARY KEY ("userId","id")
);

-- CreateIndex
CREATE INDEX "SavingsMovement_userId_bucketId_occurredAt_id_idx" ON "SavingsMovement"("userId", "bucketId", "occurredAt", "id");

-- AddForeignKey
ALTER TABLE "Budget" ADD CONSTRAINT "Budget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CategoryBudget" ADD CONSTRAINT "CategoryBudget_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsBucket" ADD CONSTRAINT "SavingsBucket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavingsMovement" ADD CONSTRAINT "SavingsMovement_userId_bucketId_fkey" FOREIGN KEY ("userId", "bucketId") REFERENCES "SavingsBucket"("userId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BillTemplate" ADD CONSTRAINT "BillTemplate_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
