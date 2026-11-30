-- AlterTable
ALTER TABLE `bookings` ADD COLUMN `checkIn` DATE NULL,
    ADD COLUMN `checkOut` DATE NULL,
    ADD COLUMN `cleaningFee` DECIMAL(10, 2) NULL,
    ADD COLUMN `guests` INTEGER NULL,
    ADD COLUMN `nightlyRate` DECIMAL(10, 2) NULL,
    ADD COLUMN `nights` INTEGER NULL;

-- AlterTable
ALTER TABLE `services` ADD COLUMN `address` VARCHAR(300) NULL,
    ADD COLUMN `amenities` JSON NULL,
    ADD COLUMN `area` VARCHAR(100) NULL,
    ADD COLUMN `bathrooms` INTEGER NULL,
    ADD COLUMN `bedrooms` INTEGER NULL,
    ADD COLUMN `beds` INTEGER NULL,
    ADD COLUMN `cancellationPolicy` ENUM('FLEXIBLE', 'MODERATE', 'STRICT') NOT NULL DEFAULT 'MODERATE',
    ADD COLUMN `checkInTime` VARCHAR(10) NULL,
    ADD COLUMN `checkOutTime` VARCHAR(10) NULL,
    ADD COLUMN `city` VARCHAR(100) NULL,
    ADD COLUMN `cleaningFee` DECIMAL(10, 2) NOT NULL DEFAULT 0,
    ADD COLUMN `country` VARCHAR(100) NULL DEFAULT 'Bangladesh',
    ADD COLUMN `houseRules` TEXT NULL,
    ADD COLUMN `latitude` DOUBLE NULL,
    ADD COLUMN `longitude` DOUBLE NULL,
    ADD COLUMN `maxGuests` INTEGER NULL,
    ADD COLUMN `maxNights` INTEGER NULL,
    ADD COLUMN `minNights` INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN `propertyType` ENUM('APARTMENT', 'HOUSE', 'HOTEL_ROOM', 'TRAVEL_PACKAGE') NULL,
    MODIFY `priceType` ENUM('FIXED', 'HOURLY', 'CUSTOM', 'PER_NIGHT', 'PER_PERSON') NOT NULL DEFAULT 'FIXED';

-- CreateTable
CREATE TABLE `service_blocks` (
    `id` INTEGER NOT NULL AUTO_INCREMENT,
    `serviceId` INTEGER NOT NULL,
    `startDate` DATE NOT NULL,
    `endDate` DATE NOT NULL,
    `reason` VARCHAR(300) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `service_blocks_serviceId_startDate_endDate_idx`(`serviceId`, `startDate`, `endDate`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `bookings_serviceId_checkIn_checkOut_idx` ON `bookings`(`serviceId`, `checkIn`, `checkOut`);

-- CreateIndex
CREATE INDEX `services_city_idx` ON `services`(`city`);

-- CreateIndex
CREATE INDEX `services_propertyType_idx` ON `services`(`propertyType`);

-- AddForeignKey
ALTER TABLE `service_blocks` ADD CONSTRAINT `service_blocks_serviceId_fkey` FOREIGN KEY (`serviceId`) REFERENCES `services`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
