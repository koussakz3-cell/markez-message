-- Migration 022: monthly and annual Premium billing periods.
BEGIN;
ALTER TABLE payment_requests
  ADD COLUMN IF NOT EXISTS billing_period TEXT NOT NULL DEFAULT 'monthly';
ALTER TABLE payment_requests
  DROP CONSTRAINT IF EXISTS payment_requests_amount_xaf_check;
ALTER TABLE payment_requests
  ADD CONSTRAINT payment_requests_billing_period_check
  CHECK (billing_period IN ('monthly', 'annual'));
ALTER TABLE payment_requests
  ADD CONSTRAINT payment_requests_amount_xaf_check
  CHECK ((billing_period = 'monthly' AND amount_xaf = 3000)
      OR (billing_period = 'annual' AND amount_xaf = 32400));
COMMIT;
