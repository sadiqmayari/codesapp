-- DEX (Daraz Express): 8th courier. Adds `dex` to every CourierType column. Additive.
ALTER TABLE `shipments` MODIFY `courier_type` ENUM('trax','leopards','postex','rocket','mnp','manual','rapidxpk','tcs','dex') NOT NULL;
ALTER TABLE `courier_credentials` MODIFY `courier_type` ENUM('trax','leopards','postex','rocket','mnp','manual','rapidxpk','tcs','dex') NOT NULL;
ALTER TABLE `courier_city_mappings` MODIFY `courier_type` ENUM('trax','leopards','postex','rocket','mnp','manual','rapidxpk','tcs','dex') NOT NULL;
ALTER TABLE `loadsheet_batches` MODIFY `courier_type` ENUM('trax','leopards','postex','rocket','mnp','manual','rapidxpk','tcs','dex') NOT NULL;
ALTER TABLE `courier_invoices` MODIFY `courier_type` ENUM('trax','leopards','postex','rocket','mnp','manual','rapidxpk','tcs','dex') NOT NULL;
