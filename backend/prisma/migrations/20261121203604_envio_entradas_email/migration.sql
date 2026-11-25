-- AlterEnum
ALTER TYPE "TablaSistema" ADD VALUE 'OrdenesCompra';

-- AlterTable
ALTER TABLE "ordenes_compra" ADD COLUMN     "emailEnviadoEn" TIMESTAMP(3);
