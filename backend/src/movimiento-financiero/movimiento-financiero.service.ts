import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { MovimientoFinanciero, Prisma, TipoMovimiento } from '@prisma/client';
import { dia, describirCambios, detalleEdicion, plata, registrarAuditoria } from '../auditorias/registrar';
import type { CodigoAccion } from '../auditorias/acciones';
import { PrismaService } from '../prisma/prisma.service';
import { bloquearFinanzas } from '../utils/bloqueo';
import { tienePerfilAdministrador } from '../usuarios/utils/administradores';
import { CreateIngresoDto } from './dtos/create.ingreso.dto';
import { CreateGastoDto } from './dtos/create.gasto.dto';
import { UpdateIngresoDto } from './dtos/update.ingreso.dto';
import { UpdateGastoDto } from './dtos/update.gasto.dto';

const ZONA_ARGENTINA = 'America/Argentina/Buenos_Aires';

// Cuánto antes del evento y cuánto después se pueden fechar sus gastos e ingresos
const MESES_ANTES = 6;
const MESES_DESPUES = 2;
// Pasado este plazo desde la última jornada, solo el Administrador agrega, modifica o elimina
const MESES_DE_CORRECCION = 3;

// Día "AAAA-MM-DD" de un momento, en hora argentina (una jornada a las 23hs no se corre al día siguiente)
const diaArgentino = (momento: Date) => momento.toLocaleDateString('en-CA', { timeZone: ZONA_ARGENTINA });

// La fecha de un movimiento es solo un día (columna Date): se guarda como medianoche UTC
const diaDeMovimiento = (fecha: Date) => fecha.toISOString().slice(0, 10);

/*
    Suma meses a un día "AAAA-MM-DD". Si el día no existe en el mes de
    destino se queda en el último: 31/08 menos 6 meses es 28/02 (o 29), no 03/03.
*/
function sumarMeses(dia: string, meses: number): string {
    const [anio, mes, d] = dia.split('-').map(Number);
    const ultimoDelMes = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
    return new Date(Date.UTC(anio, mes - 1 + meses, Math.min(d, ultimoDelMes))).toISOString().slice(0, 10);
}

const formatoArgentino = (dia: string) => dia.split('-').reverse().join('/');


@Injectable()
export class MovimientoFinancieroService {
    constructor(private prisma: PrismaService) {}

    /*
        Se aplanan rubro y proveedor a su nombre (mismo criterio que ProveedoresService)
        para que la tabla del frontend los muestre sin pedir nada extra.
    */
    async findGastosPorEvento(idEvento: number) {
        await this.exigirEvento(idEvento);
        const gastos = await this.prisma.movimientoFinanciero.findMany({
            where: { idEvento, tipoMovimiento: 'Gasto' },
            include: { rubro: true, proveedor: true },
            // id como desempate: fecha ya no tiene hora, dos movimientos del mismo día empatan
            orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        });

        return gastos.map(({ rubro, proveedor, ...gasto }) => ({
            ...gasto,
            rubro: rubro.nombre,
            proveedor: proveedor?.nombre ?? null,
        }));
    }

    async findIngresosPorEvento(idEvento: number) {
        await this.exigirEvento(idEvento);
        const ingresos = await this.prisma.movimientoFinanciero.findMany({
            where: { idEvento, tipoMovimiento: 'Ingreso' },
            include: { rubro: true, fuente: true },
            // id como desempate: fecha ya no tiene hora, dos movimientos del mismo día empatan
            orderBy: [{ fecha: 'desc' }, { id: 'desc' }],
        });

        return ingresos.map(({ rubro, fuente, ...ingreso }) => ({
            ...ingreso,
            rubro: rubro.nombre,
            fuente: fuente?.nombre ?? null,
        }));
    }

    async createIngreso(data: CreateIngresoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            // Revisar y guardar van juntos: el rubro y la fuente no cambian en el medio (ver utils/bloqueo.ts)
            await bloquearFinanzas(tx);
            await this.validarEvento(tx, data.idEvento);
            await this.validarPlazo(tx, data.idEvento, idUsuario);
            await this.validarFecha(tx, data.idEvento, data.fecha);
            await this.validarRubro(tx, data.idRubro, 'Ingreso');
            await this.validarFuente(tx, data.idFuente, data.idRubro);

            const ingreso = await tx.movimientoFinanciero.create({ data: { ...data, tipoMovimiento: 'Ingreso' } });
            await this.auditar(tx, 'ingresos.crear', ingreso, `Registró ${await this.resumen(tx, ingreso)}`);
            return ingreso;
        });
    }

    async createGasto(data: CreateGastoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            // Revisar y guardar van juntos: el rubro y el proveedor no cambian en el medio (ver utils/bloqueo.ts)
            await bloquearFinanzas(tx);
            await this.validarEvento(tx, data.idEvento);
            await this.validarPlazo(tx, data.idEvento, idUsuario);
            await this.validarFecha(tx, data.idEvento, data.fecha);
            await this.validarRubro(tx, data.idRubro, 'Gasto');
            await this.validarProveedor(tx, data.idProveedor, data.idRubro);

            const gasto = await tx.movimientoFinanciero.create({ data: { ...data, tipoMovimiento: 'Gasto' } });
            await this.auditar(tx, 'gastos.crear', gasto, `Registró ${await this.resumen(tx, gasto)}`);
            return gasto;
        });
    }

    /*
        Se combina lo que llega con lo que ya estaba guardado y se valida la
        combinación final. Rubro y fuente solo se revalidan si cambian: lo que no
        se toca no se vuelve a juzgar con las reglas de hoy (ej: una fuente que
        después se bloqueó no impide corregir el monto de un ingreso viejo).
    */
    async updateIngreso(id: number, data: UpdateIngresoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            // Se busca con el candado puesto: si otro lo acaba de borrar, responde que no existe
            await bloquearFinanzas(tx);
            const actual = await this.buscarMovimiento(tx, id, 'Ingreso');
            await this.validarPlazo(tx, actual.idEvento, idUsuario);
            await this.validarCambioDeFecha(tx, actual, data.fecha);

            const idRubroFinal = data.idRubro ?? actual.idRubro;
            const idFuenteFinal = data.idFuente ?? actual.idFuente;
            const cambioRubro = idRubroFinal !== actual.idRubro;
            const cambioFuente = idFuenteFinal !== actual.idFuente;

            if (cambioRubro) {
                await this.validarRubro(tx, idRubroFinal, 'Ingreso');
            }
            // Ingresos cargados antes de que existieran las fuentes: al editarlos se exige completarla
            if (idFuenteFinal === null) {
                throw new BadRequestException('El ingreso no tiene fuente asignada: indicá una para poder guardarlo');
            }
            if (cambioRubro || cambioFuente) {
                await this.validarFuente(tx, idFuenteFinal, idRubroFinal);
            }

            const actualizado = await tx.movimientoFinanciero.update({ where: { id }, data });
            await this.auditarEdicion(tx, 'ingresos.editar', actual, actualizado);
            return actualizado;
        });
    }

    async updateGasto(id: number, data: UpdateGastoDto, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            // Se busca con el candado puesto: si otro lo acaba de borrar, responde que no existe
            await bloquearFinanzas(tx);
            const actual = await this.buscarMovimiento(tx, id, 'Gasto');
            await this.validarPlazo(tx, actual.idEvento, idUsuario);
            await this.validarCambioDeFecha(tx, actual, data.fecha);

            const idRubroFinal = data.idRubro ?? actual.idRubro;
            const idProveedorFinal = data.idProveedor ?? actual.idProveedor;
            const cambioRubro = idRubroFinal !== actual.idRubro;
            const cambioProveedor = idProveedorFinal !== actual.idProveedor;

            if (cambioRubro) {
                await this.validarRubro(tx, idRubroFinal, 'Gasto');
            }
            if (idProveedorFinal === null) {
                throw new BadRequestException('El gasto no tiene proveedor asignado: indicá uno para poder guardarlo');
            }
            if (cambioRubro || cambioProveedor) {
                await this.validarProveedor(tx, idProveedorFinal, idRubroFinal);
            }

            const actualizado = await tx.movimientoFinanciero.update({ where: { id }, data });
            await this.auditarEdicion(tx, 'gastos.editar', actual, actualizado);
            return actualizado;
        });
    }

    async deleteIngreso(id: number, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            await bloquearFinanzas(tx);
            const ingreso = await this.buscarMovimiento(tx, id, 'Ingreso');
            await this.validarPlazo(tx, ingreso.idEvento, idUsuario);
            const resumen = await this.resumen(tx, ingreso);
            const eliminado = await tx.movimientoFinanciero.delete({ where: { id } });
            await this.auditar(tx, 'ingresos.eliminar', ingreso, `Eliminó ${resumen}`);
            return eliminado;
        });
    }

    async deleteGasto(id: number, idUsuario: number) {
        return this.prisma.$transaction(async (tx) => {
            await bloquearFinanzas(tx);
            const gasto = await this.buscarMovimiento(tx, id, 'Gasto');
            await this.validarPlazo(tx, gasto.idEvento, idUsuario);
            const resumen = await this.resumen(tx, gasto);
            const eliminado = await tx.movimientoFinanciero.delete({ where: { id } });
            await this.auditar(tx, 'gastos.eliminar', gasto, `Eliminó ${resumen}`);
            return eliminado;
        });
    }

    // ── Auditoría ────────────────────────────────────────────────────────────

    // Nombres de lo que referencia un movimiento (los ids no le dicen nada a quien lee la auditoría)
    private async nombres(tx: Prisma.TransactionClient, m: MovimientoFinanciero) {
        const [evento, rubro, proveedor, fuente] = await Promise.all([
            tx.evento.findUnique({ where: { id: m.idEvento }, select: { nombre: true } }),
            tx.rubro.findUnique({ where: { id: m.idRubro }, select: { nombre: true } }),
            m.idProveedor ? tx.proveedor.findUnique({ where: { id: m.idProveedor }, select: { nombre: true } }) : null,
            m.idFuente ? tx.fuenteIngreso.findUnique({ where: { id: m.idFuente }, select: { nombre: true } }) : null,
        ]);
        return { evento: evento?.nombre, rubro: rubro?.nombre, proveedor: proveedor?.nombre, fuente: fuente?.nombre };
    }

    // «el gasto de $1.500 del 18/11/2026 (proveedor "X", rubro "Y") del evento "Z"»
    private async resumen(tx: Prisma.TransactionClient, m: MovimientoFinanciero) {
        const n = await this.nombres(tx, m);
        const quien = m.tipoMovimiento === 'Gasto' ? `proveedor "${n.proveedor}"` : `fuente "${n.fuente}"`;
        return `el ${m.tipoMovimiento.toLowerCase()} de ${plata(m.monto)} del ${dia(m.fecha)} (${quien}, rubro "${n.rubro}") del evento "${n.evento}"`;
    }

    private auditar(tx: Prisma.TransactionClient, codigo: CodigoAccion, m: MovimientoFinanciero, descripcion: string | null) {
        return registrarAuditoria(tx, { codigo, descripcion, tabla: 'MovimientosFinancieros', idRegistro: m.id });
    }

    // Qué cambió: monto, fecha, factura, descripción y, por nombre, rubro y proveedor o fuente
    private async auditarEdicion(tx: Prisma.TransactionClient, codigo: CodigoAccion, antes: MovimientoFinanciero, despues: MovimientoFinanciero) {
        const cambios = describirCambios(antes, despues, {
            monto: ['Monto', plata],
            fecha: ['Fecha', dia],
            nroFactura: 'Factura',
            descripcion: 'Descripción',
        });
        const [nombresAntes, nombresDespues] = await Promise.all([this.nombres(tx, antes), this.nombres(tx, despues)]);
        const relaciones = describirCambios(nombresAntes, nombresDespues, { rubro: 'Rubro', proveedor: 'Proveedor', fuente: 'Fuente' });
        await this.auditar(tx, codigo, despues, detalleEdicion(await this.resumen(tx, antes), [...relaciones, ...cambios]));
    }

    // Chequear el tipo evita que, por ejemplo, la ruta de gastos borre un ingreso
    private async buscarMovimiento(db: Prisma.TransactionClient, id: number, tipo: TipoMovimiento) {
        const movimiento = await db.movimientoFinanciero.findUnique({ where: { id } });
        if (!movimiento || movimiento.tipoMovimiento !== tipo) {
            throw new NotFoundException(`No existe el ${tipo.toLowerCase()} indicado`);
        }
        return movimiento;
    }

    // Pedir los movimientos de un evento que no existe no es "una lista vacía"
    private async exigirEvento(idEvento: number) {
        if (!(await this.prisma.evento.findUnique({ where: { id: idEvento }, select: { id: true } }))) {
            throw new NotFoundException('El evento indicado no existe');
        }
    }

    private async validarEvento(db: Prisma.TransactionClient, idEvento: number) {
        const evento = await db.evento.findUnique({ where: { id: idEvento } });
        if (!evento) {
            throw new NotFoundException('El evento indicado no existe');
        }
        // Mientras el evento no se publique, sigue siendo un borrador
        if (evento.estado === 'Borrador') {
            throw new ConflictException('No se pueden registrar movimientos en un evento en borrador');
        }
        
    }

    /*
        La fecha de un gasto o ingreso tiene que caer entre 6 meses antes del
        primer día del evento y 2 meses después del último (contando todas sus
        jornadas). Fuera de esa ventana es casi seguro un error de tipeo
        (ej: el año 1900 o 2062) y desarma los informes por año.
    */
    private async validarFecha(db: Prisma.TransactionClient, idEvento: number, fecha: Date) {
        const { _min, _max } = await db.jornada.aggregate({
            where: { idEvento },
            _min: { fechaHoraInicio: true },
            _max: { fechaHoraFin: true },
        });
        // Un evento publicado siempre tiene jornadas; si no las tuviera no hay contra qué comparar
        if (!_min.fechaHoraInicio || !_max.fechaHoraFin) return;

        const desde = sumarMeses(diaArgentino(_min.fechaHoraInicio), -MESES_ANTES);
        const hasta = sumarMeses(diaArgentino(_max.fechaHoraFin), MESES_DESPUES);
        const dia = diaDeMovimiento(fecha);

        if (dia < desde || dia > hasta) {
            throw new BadRequestException(
                `La fecha tiene que estar entre el ${formatoArgentino(desde)} y el ${formatoArgentino(hasta)} ` +
                `(desde ${MESES_ANTES} meses antes del evento hasta ${MESES_DESPUES} meses después)`,
            );
        }
    }

    /*
        Cierre de las cuentas del evento: pasados 3 meses desde su última
        jornada ya no se agrega, modifica ni elimina nada, para que los
        informes de eventos viejos no cambien. El Administrador sí puede, para
        corregir un error real, y como todo cambio queda en la auditoría. El
        día en que se cumple el plazo todavía se puede.
    */
    private async validarPlazo(db: Prisma.TransactionClient, idEvento: number, idUsuario: number) {
        const { _max } = await db.jornada.aggregate({ where: { idEvento }, _max: { fechaHoraFin: true } });
        if (!_max.fechaHoraFin) return;

        const limite = sumarMeses(diaArgentino(_max.fechaHoraFin), MESES_DE_CORRECCION);
        if (diaArgentino(new Date()) <= limite || (await tienePerfilAdministrador(db, idUsuario))) return;

        throw new ForbiddenException(
            `Las cuentas de este evento se cerraron el ${formatoArgentino(limite)}, ${MESES_DE_CORRECCION} meses después ` +
            'de su última jornada: solo el Administrador puede agregar, modificar o eliminar gastos e ingresos',
        );
    }

    // Al editar solo se revisa si la fecha cambia: un movimiento viejo se puede corregir sin tocarla
    private async validarCambioDeFecha(db: Prisma.TransactionClient, actual: { idEvento: number; fecha: Date }, fechaNueva?: Date) {
        if (fechaNueva && diaDeMovimiento(fechaNueva) !== diaDeMovimiento(actual.fecha)) {
            await this.validarFecha(db, actual.idEvento, fechaNueva);
        }
    }

    private async validarRubro(db: Prisma.TransactionClient, idRubro: number, tipo: TipoMovimiento) {
        const rubro = await db.rubro.findUnique({ where: { id: idRubro } });
        if (!rubro) {
            throw new NotFoundException('El rubro indicado no existe');
        }
        // Un rubro Mixto admite los dos tipos; el resto solo el suyo.
        if (rubro.tipo !== 'Mixto' && rubro.tipo !== tipo) {
            throw new ConflictException(`El rubro ${rubro.nombre} no admite movimientos de tipo ${tipo}`);
        }
    }

    // Se trae solo la fila de la tabla intermedia del rubro elegido: si viene vacía, no están asociados.
    private async validarFuente(db: Prisma.TransactionClient, idFuente: number, idRubro: number) {
        const fuente = await db.fuenteIngreso.findUnique({
            where: { id: idFuente },
            include: { rubros: { where: { idRubro } } },
        });
        if (!fuente) {
            throw new NotFoundException('La fuente de ingreso indicada no existe');
        }
        if (fuente.estado === 'Bloqueado') {
            throw new ConflictException('No se puede asignar una fuente de ingreso bloqueada');
        }
        if (fuente.rubros.length === 0) {
            throw new ConflictException('La fuente no está asociada al rubro seleccionado');
        }
    }

    private async validarProveedor(db: Prisma.TransactionClient, idProveedor: number, idRubro: number) {
        const proveedor = await db.proveedor.findUnique({
            where: { id: idProveedor },
            include: { rubros: { where: { idRubro } } },
        });
        if (!proveedor) {
            throw new NotFoundException('El proveedor indicado no existe');
        }
        if (proveedor.estado === 'Bloqueado') {
            throw new ConflictException('No se puede asignar un proveedor bloqueado');
        }
        if (proveedor.rubros.length === 0) {
            throw new ConflictException('El proveedor no trabaja en el rubro seleccionado');
        }
    }
}
