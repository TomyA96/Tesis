-- AlterEnum
BEGIN;
CREATE TYPE "TablaSistema_new" AS ENUM ('Usuarios', 'Perfiles', 'Eventos', 'Jornadas', 'Entradas', 'Tickets', 'OrdenesCompra', 'Reembolsos', 'Rendiciones', 'MovimientosFinancieros', 'Productos', 'Rubros', 'Proveedores', 'FuentesIngreso', 'PuntosVenta');
ALTER TABLE "auditorias" ALTER COLUMN "tabla" TYPE "TablaSistema_new" USING ("tabla"::text::"TablaSistema_new");
ALTER TYPE "TablaSistema" RENAME TO "TablaSistema_old";
ALTER TYPE "TablaSistema_new" RENAME TO "TablaSistema";
DROP TYPE "public"."TablaSistema_old";
COMMIT;

-- AlterTable
ALTER TABLE "auditorias" ADD COLUMN     "exito" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ip" TEXT,
ADD COLUMN     "usuarioIngresado" TEXT,
ALTER COLUMN "idUsuario" DROP NOT NULL,
ALTER COLUMN "descripcion" SET NOT NULL,
ALTER COLUMN "idRegistro" DROP NOT NULL,
ALTER COLUMN "tabla" DROP NOT NULL;

-- CreateIndex
CREATE INDEX "auditorias_fecha_idx" ON "auditorias"("fecha");

-- CreateIndex
CREATE INDEX "auditorias_idUsuario_fecha_idx" ON "auditorias"("idUsuario", "fecha");

-- CreateIndex
CREATE INDEX "auditorias_tabla_idRegistro_idx" ON "auditorias"("tabla", "idRegistro");

-- CreateIndex
CREATE INDEX "auditorias_usuarioIngresado_fecha_idx" ON "auditorias"("usuarioIngresado", "fecha");

