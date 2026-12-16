-- CreateTable
CREATE TABLE "StudentReview" (
    "accountId" TEXT NOT NULL,
    "decision" TEXT NOT NULL DEFAULT 'pending',
    "reference" TEXT,
    "reviewedBy" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewDue" TIMESTAMP(3),

    CONSTRAINT "StudentReview_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "GuidanceReview" (
    "counselorId" TEXT NOT NULL,
    "caseKey" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "reviewedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuidanceReview_pkey" PRIMARY KEY ("counselorId","caseKey","modelVersion")
);

-- CreateTable
CREATE TABLE "BackupReceipt" (
    "slot" TIMESTAMP(3) NOT NULL,
    "run" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BackupReceipt_pkey" PRIMARY KEY ("slot")
);

-- CreateIndex
CREATE INDEX "StudentReview_reviewDue_idx" ON "StudentReview"("reviewDue");

-- AddForeignKey
ALTER TABLE "StudentReview" ADD CONSTRAINT "StudentReview_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuidanceReview" ADD CONSTRAINT "GuidanceReview_counselorId_fkey" FOREIGN KEY ("counselorId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DO $$
DECLARE reader name;
BEGIN
  FOR reader IN SELECT rolname FROM pg_roles
    WHERE rolname ~ '^pathways_backup_[0-9a-f]{10}$'
      AND has_table_privilege(oid, 'public."Account"', 'SELECT')
      AND NOT has_table_privilege(oid, 'public."Account"', 'INSERT')
  LOOP
    EXECUTE format('GRANT SELECT ON "StudentReview", "GuidanceReview", "BackupReceipt" TO %I', reader);
  END LOOP;
END $$;
