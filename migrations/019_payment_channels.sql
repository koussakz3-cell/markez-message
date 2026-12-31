-- Migration 019: add manually verifiable payment channels without pretending to process them automatically.
BEGIN;
ALTER TABLE payment_requests DROP CONSTRAINT IF EXISTS payment_requests_method_check;
ALTER TABLE payment_requests
  ADD CONSTRAINT payment_requests_method_check
  CHECK (method IN ('orange','momo','visa','mastercard','amex','paypal'));
COMMIT;
