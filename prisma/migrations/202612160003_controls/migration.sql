-- CreateTable
CREATE TABLE "AccessPolicy" (
    "accountId" TEXT NOT NULL,
    "disabled" BOOLEAN NOT NULL DEFAULT false,
    "factor" TEXT,
    "recovery" TEXT,
    "counter" BIGINT,
    "consentAt" TIMESTAMP(3),
    "removalAt" TIMESTAMP(3),
    "feedback" JSONB,

    CONSTRAINT "AccessPolicy_pkey" PRIMARY KEY ("accountId")
);

-- CreateTable
CREATE TABLE "SchoolReview" (
    "schoolId" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3),
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SchoolReview_pkey" PRIMARY KEY ("schoolId")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL,
    "schoolId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "targetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequestWindow" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RequestWindow_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "AuditEvent_schoolId_createdAt_idx" ON "AuditEvent"("schoolId", "createdAt");

-- CreateIndex
CREATE INDEX "RequestWindow_expires_idx" ON "RequestWindow"("expires");

-- AddForeignKey
ALTER TABLE "AccessPolicy" ADD CONSTRAINT "AccessPolicy_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SchoolReview" ADD CONSTRAINT "SchoolReview_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditEvent" ADD CONSTRAINT "AuditEvent_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Extend only the existing dedicated snapshot reader's access.
DO $$
DECLARE reader name;
BEGIN
  FOR reader IN SELECT rolname FROM pg_roles
    WHERE rolname ~ '^pathways_backup_[0-9a-f]{10}$'
      AND has_table_privilege(oid, 'public."Account"', 'SELECT')
      AND NOT has_table_privilege(oid, 'public."Account"', 'INSERT')
  LOOP
    EXECUTE format('GRANT SELECT ON "AccessPolicy", "SchoolReview", "AuditEvent", "RequestWindow" TO %I', reader);
  END LOOP;
END $$;
