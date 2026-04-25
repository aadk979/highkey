-- SEC-012: Account lockout fields for brute-force protection
ALTER TABLE "accounts" ADD COLUMN     "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "locked_until" TIMESTAMP(3);

-- SEC-001: Database-level safety net to prevent stock from going negative.
-- The application already uses atomic updateMany with a gte guard,
-- but this CHECK constraint ensures stock can never go below 0 even
-- if a code path bypasses the application-level guard.
ALTER TABLE "products" ADD CONSTRAINT "products_available_stock_non_negative" CHECK ("available_stock" >= 0);
