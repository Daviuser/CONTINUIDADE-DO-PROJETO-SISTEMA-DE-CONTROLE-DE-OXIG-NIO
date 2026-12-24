BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "Patient" ADD COLUMN "beds" INTEGER NOT NULL DEFAULT 0 CHECK ("beds" >= 0);
CREATE TABLE "BedMovement" (
  "id" TEXT PRIMARY KEY,
  "patientId" TEXT NOT NULL REFERENCES "Patient"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "delta" INTEGER NOT NULL CHECK ("delta" <> 0),
  "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "createdById" TEXT NOT NULL,
  "responsibleName" TEXT NOT NULL,
  "requestKey" TEXT NOT NULL UNIQUE
);
CREATE INDEX "BedMovement_patientId_occurredAt_idx" ON "BedMovement"("patientId", "occurredAt");
COMMIT;
