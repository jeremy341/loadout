-- AlterTable
ALTER TABLE "ShopItem" ADD COLUMN     "altSourceUrl" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "priceSetAt" TIMESTAMP(3),
ADD COLUMN     "priceSourceUrl" TEXT NOT NULL DEFAULT '';
