-- AlterEnum
ALTER TYPE "OrigenReembolso" ADD VALUE 'Online';

-- DropIndex
DROP INDEX "accesos_idTicket_key";

-- AlterTable
ALTER TABLE "accesos" ADD COLUMN     "estadoAnterior" "EstadoTicket";

-- CreateIndex
CREATE INDEX "accesos_idTicket_idx" ON "accesos"("idTicket");

