-- DEX packageCode (courier's own package id) for label / cancel / advice.
ALTER TABLE `shipments` ADD COLUMN `courier_ref` VARCHAR(128) NULL AFTER `courier_tracking_number`;
