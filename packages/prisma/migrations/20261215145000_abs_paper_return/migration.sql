-- Preserve the paper return separately from the original and any digital seal.
CREATE TABLE "AbsPaperReturn" (
  "envelopeId" TEXT NOT NULL,
  "recipientId" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sha256" VARCHAR(64) NOT NULL CHECK ("sha256" ~ '^[0-9a-f]{64}$'),
  "encryptedPdf" TEXT NOT NULL,
  CONSTRAINT "AbsPaperReturn_pkey" PRIMARY KEY ("envelopeId"),
  CONSTRAINT "AbsPaperReturn_envelopeId_fkey" FOREIGN KEY ("envelopeId")
    REFERENCES "Envelope"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
ALTER TABLE "AbsPaperReturn" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "AbsPaperReturn" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "AbsPaperReturn" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "AbsPaperReturn" FROM authenticated;
  END IF;
END $$;
