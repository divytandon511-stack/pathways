ALTER TABLE "Account" ADD COLUMN "resetDigest" TEXT, ADD COLUMN "resetExpires" TIMESTAMP(3);
CREATE UNIQUE INDEX "Account_resetDigest_key" ON "Account"("resetDigest");
