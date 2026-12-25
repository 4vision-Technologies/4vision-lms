-- Per-student teacher assignment, enrollment lifecycle status and course start date.
CREATE TYPE "EnrollmentStatus" AS ENUM ('ACTIVE', 'PENDING', 'COMPLETED', 'SUSPENDED');

ALTER TABLE "Enrollment"
  ADD COLUMN "teacherId" TEXT,
  ADD COLUMN "status" "EnrollmentStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "startDate" DATE;

CREATE INDEX "Enrollment_teacherId_idx" ON "Enrollment"("teacherId");
CREATE INDEX "Enrollment_courseId_idx" ON "Enrollment"("courseId");
CREATE INDEX "Enrollment_status_idx" ON "Enrollment"("status");

ALTER TABLE "Enrollment"
  ADD CONSTRAINT "Enrollment_teacherId_fkey"
  FOREIGN KEY ("teacherId") REFERENCES "User"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- Remove legacy staff/teacher enrollments so rosters only ever contain students.
DELETE FROM "Enrollment" e
USING "User" u
WHERE e."userId" = u."id" AND u."accountType" <> 'STUDENT';

DELETE FROM "EnrollmentRequest" r
USING "User" u
WHERE r."userId" = u."id" AND u."accountType" <> 'STUDENT';

-- Repair legacy fee snapshots where a multi-month course was priced at or
-- below a single month's fee. Deliberate discounts above that stay untouched.
UPDATE "Course"
SET "totalFee" = "monthlyFee" * "durationMonths"
WHERE "monthlyFee" > 0
  AND "durationMonths" > 1
  AND "totalFee" > 0
  AND "totalFee" <= "monthlyFee";

UPDATE "Course"
SET "installmentFee" = ROUND("totalFee"::numeric / "installmentCount")::int
WHERE "installmentCount" > 0
  AND "totalFee" > 0
  AND "installmentFee" <= 0;
