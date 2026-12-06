-- Advance (partial-payment) orders: CodesApp keeps the advance itself because
-- Shopify only records a partial payment on Shopify Plus. total_outstanding is
-- capped at total_price - advance_amount (common/utils/order-advance.ts).
ALTER TABLE `shopify_orders`
  ADD COLUMN `advance_amount` DECIMAL(12,2) NULL,
  ADD COLUMN `advance_in_shopify` BOOLEAN NULL,
  ADD COLUMN `advance_at` DATETIME(3) NULL;
