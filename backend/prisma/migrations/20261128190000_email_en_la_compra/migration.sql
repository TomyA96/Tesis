-- Cada compra guarda el email con el que se hizo: sus entradas y avisos van ahí,
-- aunque después otra compra con el mismo DNI cambie el email del cliente.
ALTER TABLE "ordenes_compra" ADD COLUMN "emailComprador" TEXT;

-- Las compras que ya existían quedan con el email que su cliente tiene hoy
UPDATE "ordenes_compra" AS o SET "emailComprador" = c."email" FROM "clientes" AS c WHERE c."id" = o."idCliente";
