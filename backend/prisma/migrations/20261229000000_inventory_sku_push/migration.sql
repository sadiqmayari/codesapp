-- Push the item code into the store SKU: per-listing push outcome (additive).
ALTER TABLE `inventory_variants`
  ADD COLUMN `sku_push_status` VARCHAR(12) NULL,
  ADD COLUMN `sku_push_error` VARCHAR(500) NULL;
