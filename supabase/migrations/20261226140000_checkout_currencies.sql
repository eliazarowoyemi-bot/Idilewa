-- The pricing page sells plans in GBP and shows indicative prices in USD,
-- EUR, JPY, CAD, AUD and NGN. Stripe charges the quote's chargeCurrency, which
-- can be any currency in src/billingCatalog.js. The original payment tables
-- only accepted NGN and USD, so every GBP/EUR/JPY/CAD/AUD checkout failed when
-- the payment row was inserted. Allow every currency the catalogue can charge.

BEGIN;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS payments_currency_check;
ALTER TABLE public.payments
  ADD CONSTRAINT payments_currency_check
  CHECK (currency IN ('ngn', 'usd', 'gbp', 'eur', 'jpy', 'cad', 'aud'));

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_currency_check;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_currency_check
  CHECK (currency IN ('ngn', 'usd', 'gbp', 'eur', 'jpy', 'cad', 'aud'));

COMMIT;
