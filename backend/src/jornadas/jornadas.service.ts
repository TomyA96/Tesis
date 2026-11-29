import { Injectable, NotFoundException, ConflictException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateJornadaDto } from './dtos/create.jornada.dto';
import { UpdateJornadaDto } from './dtos/update.jornada.dto';
import { ReprogramarJornadaDto } from './dtos/reprogramar.jornada.dto';
import { hallarSuperposiciones, seSuperponen, type Tramo } from './utils/superposicion';
import { faltantesParaPublicar } from './utils/publicacion';
import { problemaDeFechas } from './utils/limites';
import { bloquearEvento } from '../utils/bloqueo';
import { anularTicketsSinVender, lugaresOcupados, publicarLoteOnline, revalidarUsados } from '../entradas/utils/tickets';
import { generarDevolucionesPorCancelacion } from '../reembolsos/utils/devoluciones';
import { AvisosService } from '../avisos/avisos.service';
import { describirCambios, detalleEdicion, fechaHora, registrarAuditoria, simple } from '../auditorias/registrar';
import type { CodigoAccion } from '../auditorias/acciones';

// Una jornada en Borrador y lo que le falta para publicarse (vacío = está completa)
export type RevisionJornada = {
    id: number;
    nombre: string | null;
    fechaHoraInicio: Date;
    faltantes: string[];
    // Su única entrada es la boletería: se publica, pero solo va a haber venta en puerta
    soloBoleteria: boolean;
};

@Injectable()
export class JornadasService {
    constructor(
        private prisma: PrismaService,
        private avisos: AvisosService,
    ) {}

    findAllByEvento(idEvento: number) {
        return this.prisma.jornada.findMany({
            where: { idEvento },
            orderBy: { fechaHoraInicio: 'asc' }
        });
    }

    // «la jornada "Sábado" del 21/11/26 20:00 del evento "Fiesta"»: los ids no le dicen nada a quien lee la auditoría
    private async describir(db: Prisma.TransactionClient, j: { nombre: string | null; fechaHoraInicio: Date; idEvento: number }) {
        const evento = await db.evento.findUnique({ where: { id: j.idEvento }, select: { nombre: true } });
        return `la jornada ${j.nombre ? `"${j.nombre}" ` : ''}del ${fechaHora(j.fechaHoraInicio)} del evento "${evento?.nombre}"`;
    }

    private auditar(db: Prisma.TransactionClient, codigo: CodigoAccion, idJornada: number, descripcion: string | null) {
        return registrarAuditoria(db, { codigo, descripcion, tabla: 'Jornadas', idRegistro: idJornada });
    }

    async findOne(id: number, db: Prisma.TransactionClient = this.prisma) {
        const jornada = await db.jornada.findUnique({ where: { id } });
        if (!jornada) {
            throw new NotFoundException('No existe la jornada');
        }
        return jornada;
    }

    // Con el nombre de su evento: así la pantalla de Operaciones no tiene que pedir el evento entero
    async findOneConEvento(id: number) {
        const jornada = await this.prisma.jornada.findUnique({ where: { id }, include: { evento: { select: { nombre: true } } } });
        if (!jornada) {
            throw new NotFoundException('No existe la jornada');
        }
        return jornada;
    }

    // El fin puede caer en otro día (22:00 a 03:00), pero siempre es posterior al inicio
    private validarFechas(inicio: Date, fin: Date) {
        if (fin <= inicio) {
            throw new BadRequestException('La fecha de fin debe ser posterior a la de inicio');
        }
    }

    // Ni demasiado lejos ni demasiado larga (ver utils/limites). Se controla cuando las fechas se cargan o cambian
    private validarLimites(inicio: Date, fin: Date) {
        const problema = problemaDeFechas(inicio, fin);
        if (problema) {
            throw new BadRequestException(problema);
        }
    }

    // Una jornada nueva (o con fecha nueva) no puede empezar en el pasado
    private validarInicioFuturo(inicio: Date) {
        if (inicio <= new Date()) {
            throw new BadRequestException('La fecha de inicio debe ser posterior a la fecha actual');
        }
    }

    /*
        Reglas de fechas para jornadas que se están CREANDO juntas (las que vienen
        con un evento nuevo): fin posterior al inicio, inicio futuro y que no se
        pisen entre ellas. Es público porque lo usa también EventosService.
    */
    validarFechasNuevas(jornadas: Tramo[]) {
        for (const jornada of jornadas) {
            this.validarFechas(jornada.fechaHoraInicio, jornada.fechaHoraFin);
            this.validarInicioFuturo(jornada.fechaHoraInicio);
            this.validarLimites(jornada.fechaHoraInicio, jornada.fechaHoraFin);
        }
        if (hallarSuperposiciones(jornadas).length > 0) {
            throw new BadRequestException('Hay jornadas que se superponen en el tiempo');
        }
    }

    /*
        Compara uno o más tramos contra las jornadas ya guardadas del evento
        (las guardadas se traen una sola vez). Una cancelada no cuenta: ya no
        va a suceder, así que su horario queda libre. `excluirId` es para
        cuando se mueve una jornada que ya existe: no debe chocar consigo misma.
    */
    private async validarSinSuperposicion(db: Prisma.TransactionClient, idEvento: number, tramos: Tramo[], excluirId?: number) {
        const otras = await db.jornada.findMany({
            where: {
                idEvento,
                estado: { not: 'Cancelado' },
                // undefined hace que Prisma ignore la condición
                id: excluirId === undefined ? undefined : { not: excluirId },
            },
            select: { fechaHoraInicio: true, fechaHoraFin: true },
        });
        if (tramos.some((tramo) => otras.some((otra) => seSuperponen(tramo, otra)))) {
            throw new ConflictException('La jornada se superpone con otra jornada del evento');
        }
    }

    // Las jornadas solo se agregan a un evento que existe y no está finalizado
    private async validarEventoAbierto(db: Prisma.TransactionClient, idEvento: number) {
        const evento = await db.evento.findUnique({ where: { id: idEvento } });
        if (!evento) {
            throw new NotFoundException('No existe el evento al que intentas agregar la jornada');
        }
        if (evento.estado === 'Finalizado') {
            throw new ConflictException('No se pueden agregar jornadas a un evento finalizado');
        }
        /*
            Si todas las jornadas que siguen en pie están suspendidas, el evento
            entero está frenado: agregar una fecha nueva sería saltearse la
            reprogramación. Con solo algunas suspendidas, el resto sigue y se
            le pueden sumar jornadas.
        */
        const vigentes = await db.jornada.findMany({
            where: { idEvento, estado: { in: ['Borrador', 'Activo', 'Suspendido'] } },
            select: { estado: true },
        });
        if (vigentes.length > 0 && vigentes.every((j) => j.estado === 'Suspendido')) {
            throw new ConflictException('Todas las jornadas del evento están suspendidas: reprogramalas en vez de agregar una nueva');
        }
    }

    async create(idEvento: number, data: CreateJornadaDto) {
        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            // Mientras el evento no se finalice, se le pueden seguir sumando jornadas
            await this.validarEventoAbierto(tx, idEvento);
            this.validarFechas(data.fechaHoraInicio, data.fechaHoraFin);
            this.validarInicioFuturo(data.fechaHoraInicio);
            this.validarLimites(data.fechaHoraInicio, data.fechaHoraFin);
            await this.validarSinSuperposicion(tx, idEvento, [data]);

            const jornada = await tx.jornada.create({ data: { ...data, idEvento } });
            await this.auditar(tx, 'jornadas.crear', jornada.id, `Agregó ${await this.describir(tx, jornada)}`);
            return jornada;
        }, { timeout: 20000 });
    }

    /*
        Agrega varias jornadas a un evento ya creado (las del generador).
        Mismas reglas que una sola, más que las nuevas no se pisen entre sí.
        Se crean en una transacción: todas o ninguna, así un error a la mitad
        no deja el evento con un lote cargado a medias.
    */
    async createVarias(idEvento: number, jornadas: CreateJornadaDto[]) {
        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            await this.validarEventoAbierto(tx, idEvento);
            // Fin posterior, inicio futuro y sin superposición entre las nuevas
            this.validarFechasNuevas(jornadas);
            // ...y ninguna nueva se pisa con las que el evento ya tenía
            await this.validarSinSuperposicion(tx, idEvento, jornadas);

            const creadas: Prisma.JornadaGetPayload<object>[] = [];
            for (const jornada of jornadas) {
                const creada = await tx.jornada.create({ data: { ...jornada, idEvento } });
                await this.auditar(tx, 'jornadas.crear', creada.id, `Agregó ${await this.describir(tx, creada)}`);
                creadas.push(creada);
            }
            return creadas;
        }, { timeout: 20000 });
    }

    async update(id: number, data: UpdateJornadaDto) {
        // Solo para saber de qué evento es: todo se revisa con el candado puesto
        const { idEvento } = await this.findOne(id);

        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            // La fila queda tomada: mientras se guarda, no puede publicarse
            await this.bloquearJornada(tx, id);
            const jornada = await this.findOne(id, tx);

            // Una jornada cerrada es historia: no se puede reescribir lo que ya pasó.
            if (jornada.estado === 'Finalizado' || jornada.estado === 'Cancelado') {
                throw new ConflictException('No se puede modificar una jornada finalizada o cancelada');
            }
            /*
                La fecha de una jornada que ya está en vivo o suspendida no se toca
                por acá: Activa debería resolverse suspendiendo primero, y
                Suspendida tiene su propio flujo (reprogramar) con sus propias
                validaciones.
            */
            if (jornada.estado !== 'Borrador' && (data.fechaHoraInicio || data.fechaHoraFin)) {
                throw new ConflictException('Solo se puede modificar la fecha de una jornada en Borrador. Para jornadas activas o suspendidas, usá Reprogramar.');
            }

            // Si solo mandan una de las dos fechas, la otra es la que ya estaba guardada
            const inicio = data.fechaHoraInicio ?? jornada.fechaHoraInicio;
            const fin = data.fechaHoraFin ?? jornada.fechaHoraFin;
            this.validarFechas(inicio, fin);

            // Solo se exige inicio futuro si la están moviendo: editar otro campo de una jornada ya vieja no debe fallar
            if (data.fechaHoraInicio) {
                this.validarInicioFuturo(data.fechaHoraInicio);
            }
            if (data.fechaHoraInicio || data.fechaHoraFin) {
                this.validarLimites(inicio, fin);
                await this.validarSinSuperposicion(tx, jornada.idEvento, [{ fechaHoraInicio: inicio, fechaHoraFin: fin }], id);
            }
            /*
                La capacidad no puede quedar por debajo de los lugares ya
                comprometidos por sus lotes: si no, la jornada tendría más tickets
                que lugares. Los tickets anulados no cuentan.
            */
            if (data.capacidad !== undefined) {
                const ocupados = (await lugaresOcupados(tx, [id])).get(id) ?? 0;
                if (data.capacidad < ocupados) {
                    throw new ConflictException(`La capacidad no puede ser menor a las ${ocupados} entradas ya asignadas a la jornada`);
                }
            }

            const actualizada = await tx.jornada.update({ where: { id }, data });
            await this.auditar(tx, 'jornadas.editar', id, detalleEdicion(await this.describir(tx, jornada), describirCambios(jornada, data, {
                nombre: 'Nombre',
                fechaHoraInicio: ['Inicio', fechaHora],
                fechaHoraFin: ['Fin', fechaHora],
                direccion: 'Dirección',
                capacidad: ['Capacidad', simple],
            })));
            return actualizada;
        }, { timeout: 20000 });
    }

    async remove(id: number) {
        const { idEvento } = await this.findOne(id);

        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            // Primero la jornada y después sus lotes, en el mismo orden que al publicar
            await this.bloquearJornada(tx, id);
            const jornada = await this.findOne(id, tx);

            if (jornada.estado !== 'Borrador') {
                throw new ConflictException('No puedes eliminar jornadas que estén publicadas o finalizadas');
            }

            const jornadasDelEvento = await tx.jornada.count({ where: { idEvento } });
            if (jornadasDelEvento === 1) {
                throw new ConflictException('Un evento necesita al menos una jornada: para quitar la última, eliminá el evento');
            }
            /*
                Si la jornada sigue en Borrador, nunca estuvo Activa — y para
                sacar una entrada de Borrador hace falta que la jornada esté
                Activa. Ninguna de sus entradas pudo publicarse ni tener tickets
                o ventas reales: son seguras de borrar en cascada.
            */
            await tx.entrada.deleteMany({ where: { idJornada: id } });
            const descripcion = `Eliminó ${await this.describir(tx, jornada)} (estaba en borrador)`;
            const eliminada = await tx.jornada.delete({ where: { id } });
            await this.auditar(tx, 'jornadas.eliminar', id, descripcion);
            return eliminada;
        }, { timeout: 20000 });
    }

    private async bloquearJornada(tx: Prisma.TransactionClient, id: number) {
        await tx.$queryRaw`SELECT id FROM jornadas WHERE id = ${id} FOR UPDATE`;
    }

    /*
        Revisa todas las jornadas en Borrador del evento y dice qué le falta a
        cada una para publicarse. Una sola consulta: de las entradas solo se
        trae si son de la boletería (para avisar si es lo único que tiene).
        La boletería cuenta como entrada: una jornada que solo vende en la
        puerta se puede publicar.

        Las canceladas no cuentan para "hay varias": ya no van a suceder, así
        que no hace falta distinguirse de ellas.
    */
    async revisarPublicacion(idEvento: number, db: Prisma.TransactionClient = this.prisma): Promise<RevisionJornada[]> {
        const jornadas = await db.jornada.findMany({
            where: { idEvento, estado: { not: 'Cancelado' } },
            orderBy: { fechaHoraInicio: 'asc' },
            include: { entradas: { where: { habilitada: true }, select: { esBoleteria: true } } },
        });
        const hayVarias = jornadas.length > 1;

        return jornadas
            .filter((jornada) => jornada.estado === 'Borrador')
            .map((jornada) => ({
                id: jornada.id,
                nombre: jornada.nombre,
                fechaHoraInicio: jornada.fechaHoraInicio,
                faltantes: faltantesParaPublicar(
                    { ...jornada, entradasHabilitadas: jornada.entradas.length },
                    hayVarias
                ),
                soloBoleteria: jornada.entradas.length > 0 && jornada.entradas.every((e) => e.esBoleteria),
            }));
    }

    /*
        El cambio de estado en sí: la jornada pasa a Activo y sus lotes ONLINE
        se publican (con todos sus tickets creados, a la venta). Los físicos
        quedan en Borrador hasta que se impriman, y la boletería no se toca:
        sus tickets se crean al vender en la puerta. Recibe la transacción de
        quien llama, así publicar una jornada sola y publicar varias junto con
        el evento usan exactamente el mismo paso. No valida si la jornada está
        completa: eso lo hace quien llama.

        Primero se marca la jornada (así se publica una sola vez) y se bloquean
        sus lotes; recién entonces se leen. Si no, un lote que se está editando
        o eliminando en ese momento se publicaría con los datos viejos.
    */
    async publicarEnTransaccion(tx: Prisma.TransactionClient, id: number) {
        const marcada = await tx.jornada.updateMany({
            where: { id, estado: 'Borrador' },
            data: { estado: 'Activo' },
        });
        if (marcada.count === 0) {
            throw new ConflictException('La jornada ya se publicó o cambió mientras tanto. Recargá la pantalla');
        }
        await tx.$queryRaw`SELECT id FROM entradas WHERE "idJornada" = ${id} FOR UPDATE`;

        const lotesOnline = await tx.entrada.findMany({
            where: { idJornada: id, estado: 'Borrador', habilitada: true, esFisica: false, esBoleteria: false },
        });
        for (const lote of lotesOnline) {
            await publicarLoteOnline(tx, lote);
        }
        return tx.jornada.findUniqueOrThrow({ where: { id } });
    }

    async publicar(id: number) {
        // Solo para saber de qué evento es: todo se revisa con el candado puesto
        const { idEvento } = await this.findOne(id);

        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            const jornada = await this.findOne(id, tx);

            if (jornada.estado !== 'Borrador') {
                throw new ConflictException('Solo se pueden publicar jornadas que estén en estado Borrador');
            }
            // Una jornada suelta solo se publica dentro de un evento ya publicado
            const evento = await tx.evento.findUnique({ where: { id: jornada.idEvento } });
            if (evento?.estado !== 'Activo') {
                throw new ConflictException('Publicá el evento antes de publicar sus jornadas');
            }
            // La imagen es del evento completo, no de cada jornada
            const imagenes = await tx.imagenEvento.count({ where: { idEvento: jornada.idEvento } });
            if (imagenes === 0) {
                throw new ConflictException('No se puede publicar una jornada si el evento no tiene una imagen publicitaria');
            }

            const revision = await this.revisarPublicacion(jornada.idEvento, tx);
            const faltantes = revision.find((r) => r.id === id)?.faltantes ?? [];
            if (faltantes.length > 0) {
                throw new ConflictException(`No se puede publicar la jornada: ${faltantes.join('. ')}`);
            }

            const publicada = await this.publicarEnTransaccion(tx, id);
            await this.auditar(tx, 'jornadas.publicar', id, `Publicó ${await this.describir(tx, jornada)}`);
            return publicada;
        // Con margen: crea todos los tickets, y antes puede esperar a que termine una edición de lote
        }, { timeout: 20000 });
    }

    async cancelar(id: number) {
        // Solo para saber de qué evento es: todo se revisa con el candado puesto
        const { idEvento } = await this.findOne(id);

        const cancelada = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            const jornada = await this.findOne(id, tx);

            if (jornada.estado !== 'Activo' && jornada.estado !== 'Suspendido') {
                throw new ConflictException('No es posible cancelar esta jornada');
            }
            /*
                Una jornada que ya empezó no se cancela: se hizo, aunque sea en
                parte. Si hay que cortarla (lluvia, un corte de luz) se suspende,
                y recién suspendida se decide: reprogramar, cancelar o finalizar.
            */
            if (jornada.estado === 'Activo' && jornada.fechaHoraInicio <= new Date()) {
                throw new ConflictException('La jornada ya empezó: no se puede cancelar. Suspendela o finalizala');
            }
            /*
                Una entrada en Borrador nunca se publicó — no tuvo existencia
                pública, no pudo venderse, y la jornada ya no va a volver a estar
                activa. Se borra en cascada, no queda como residuo inservible.
                El filtro por tickets es una red de seguridad: una entrada en
                Borrador nunca debería tener tickets asociados.
            */
            await tx.entrada.deleteMany({
                where: { idJornada: id, estado: 'Borrador', tickets: { none: {} } }
            });
            /*
                La jornada no se va a hacer: se anula lo que no se vendió online
                y lo que está en mano. Lo asignado a locales queda pendiente de
                su rendición (pudieron haber vendido algunos).
            */
            await anularTicketsSinVender(tx, [id]);
            // Lo vendido online queda pendiente de devolución (ver generarDevolucionesPorCancelacion)
            await generarDevolucionesPorCancelacion(tx, [id]);
            const actualizada = await tx.jornada.update({ where: { id }, data: { estado: 'Cancelado' } });
            await this.auditar(tx, 'jornadas.cancelar', id,
                `Canceló ${await this.describir(tx, jornada)}, con sus tickets sin vender anulados y las devoluciones generadas`);
            return actualizada;
        }, { timeout: 20000 });
        // Ya guardado: el mail a los compradores online sale aparte (si falla, no deshace la cancelación)
        this.avisos.avisarCancelacion([id]);
        return cancelada;
    }

    async suspender(id: number) {
        const { idEvento } = await this.findOne(id);

        const suspendida = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            const jornada = await this.findOne(id, tx);

            if (jornada.estado !== 'Activo') {
                throw new ConflictException('No es posible suspender esta jornada');
            }
            const actualizada = await tx.jornada.update({ where: { id }, data: { estado: 'Suspendido' } });
            await this.auditar(tx, 'jornadas.suspender', id, `Suspendió ${await this.describir(tx, jornada)}`);
            return actualizada;
        }, { timeout: 20000 });
        // Aviso a los compradores online, con el link para pedir la devolución si quieren
        this.avisos.avisarSuspension([id]);
        return suspendida;
    }

    async finalizar(id: number) {
        const { idEvento } = await this.findOne(id);

        return this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, idEvento);
            const jornada = await this.findOne(id, tx);

            /*
                Finalizar es "ya se hizo". Una suspendida también se puede
                finalizar si había llegado a empezar: por ejemplo, se suspendió
                por lluvia una hora antes del cierre y no se va a retomar. Mientras
                está suspendida conserva sus fechas originales, así que "empezó"
                se sabe por su hora de inicio.
            */
            if (jornada.estado !== 'Activo' && jornada.estado !== 'Suspendido') {
                throw new ConflictException('No es posible finalizar esta jornada');
            }
            if (jornada.fechaHoraInicio > new Date()) {
                throw new ConflictException(jornada.estado === 'Suspendido'
                    ? 'La jornada se suspendió antes de empezar: reprogramala o cancelala'
                    : 'La jornada todavía no empezó: si no se va a realizar, suspendela o cancelala');
            }
            // Mismo criterio que cancelar — ver el comentario ahí.
            await tx.entrada.deleteMany({
                where: { idJornada: id, estado: 'Borrador', tickets: { none: {} } }
            });
            /*
                Lo que no se vendió online y los físicos que quedaron en mano
                se anulan. Los asignados a locales se resuelven en la rendición
                con cada punto de venta.
            */
            await anularTicketsSinVender(tx, [id]);
            const finalizada = await tx.jornada.update({ where: { id }, data: { estado: 'Finalizado' } });
            await this.auditar(tx, 'jornadas.finalizar', id, `Finalizó ${await this.describir(tx, jornada)}`);
            return finalizada;
        }, { timeout: 20000 });
    }

    async reprogramar(id: number, data: ReprogramarJornadaDto) {
        const previa = await this.findOne(id);

        /*
            No se exige tener entradas a la venta: lo vendido pasa a la fecha
            nueva igual, y vender más es otra decisión. Mientras está
            suspendida no se le pueden cargar lotes; ya reprogramada (activa),
            sí.

            Si se había suspendido después de empezar, los que ya entraron
            vuelven a tener su entrada válida para la fecha nueva (ver
            revalidarUsados): si la jornada se rehace, todos pueden volver.
        */
        const { jornada, reprogramada } = await this.prisma.$transaction(async (tx) => {
            await bloquearEvento(tx, previa.idEvento);
            const jornada = await this.findOne(id, tx);

            if (jornada.estado !== 'Suspendido') {
                throw new ConflictException('Solo se pueden reprogramar jornadas que estén suspendidas');
            }
            if (data.fechaHoraInicio <= new Date()) {
                throw new ConflictException('La nueva fecha de inicio no puede ser anterior a la fecha actual');
            }
            if (data.fechaHoraFin <= data.fechaHoraInicio) {
                throw new ConflictException('La fecha de fin debe ser posterior a la de inicio');
            }
            this.validarLimites(data.fechaHoraInicio, data.fechaHoraFin);
            await this.validarSinSuperposicion(tx, jornada.idEvento, [data], id);

            const revalidados = await revalidarUsados(tx, id);
            const actualizada = await tx.jornada.update({
                where: { id },
                data: { ...data, estado: 'Activo' }
            });
            await this.auditar(tx, 'jornadas.reprogramar', id,
                `Reprogramó ${await this.describir(tx, jornada)}: ahora del ${fechaHora(data.fechaHoraInicio)} al ${fechaHora(data.fechaHoraFin)}` +
                (revalidados > 0 ? `. ${revalidados} ticket(s) que ya habían entrado vuelven a ser válidos para la fecha nueva` : ''));
            return { jornada, reprogramada: actualizada };
        }, { timeout: 20000 });
        // Ya guardada con la fecha nueva: el aviso a los compradores online
        this.avisos.avisarReprogramacion(id, jornada.fechaHoraInicio);
        return reprogramada;
    }
}
