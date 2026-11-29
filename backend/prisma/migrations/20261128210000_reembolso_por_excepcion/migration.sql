-- Devoluciones por excepción: las que se cargan desde el panel sobre una jornada
-- que no está suspendida ni cancelada (una compra duplicada, por ejemplo)
ALTER TYPE "OrigenReembolso" ADD VALUE 'Excepcion';
