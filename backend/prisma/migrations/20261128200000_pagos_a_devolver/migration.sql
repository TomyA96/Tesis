-- Pagos que Mercado Pago confirma y no dan entradas (la compra ya estaba cancelada,
-- la reserva venció o se cobró otro monto): quedan anotados en la orden hasta que se devuelven.
ALTER TABLE "ordenes_compra"
    ADD COLUMN "pagoADevolverEn" TIMESTAMP(3),
    ADD COLUMN "pagoADevolverMotivo" TEXT,
    ADD COLUMN "pagoDevueltoEn" TIMESTAMP(3),
    ADD COLUMN "pagoDevueltoMedio" "MedioDevolucion";
