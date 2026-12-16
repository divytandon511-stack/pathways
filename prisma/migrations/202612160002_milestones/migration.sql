CREATE TABLE "Milestone" (
  "workspaceId" TEXT NOT NULL REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "careerId" TEXT NOT NULL REFERENCES "Career"("id") ON UPDATE CASCADE,
  "step" INTEGER NOT NULL CHECK ("step" BETWEEN 0 AND 5),
  PRIMARY KEY ("workspaceId","careerId","step")
);
