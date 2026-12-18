DO $$
BEGIN
  IF to_regclass('"LeaveRequest"') IS NULL
     AND to_regclass('"LicenseRequest"') IS NOT NULL THEN
    ALTER TABLE "LicenseRequest" RENAME TO "LeaveRequest";
  END IF;
END;
$$;

ALTER TABLE IF EXISTS "LeaveRequest"
  ADD COLUMN IF NOT EXISTS "date" DATE,
  ADD COLUMN IF NOT EXISTS "proofUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "proofType" TEXT;
