-- CreateTable
CREATE TABLE "ShopSale" (
    "id" TEXT NOT NULL DEFAULT 'shop',
    "percent" INTEGER NOT NULL,
    "endsAt" TIMESTAMP(3),
    "setById" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopSale_pkey" PRIMARY KEY ("id")
);
