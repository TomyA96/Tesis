import { useEffect, useState } from "react";
import { Users, UserCheck, Shield, AlertTriangle } from "lucide-react";
import LinkBtn from "../../../../ui/componentes/LinkBtn";
import Card from "../../../../ui/componentes/Card";
import GenericTable from "../../../../ui/componentes/GenericTable/GenericTable";
import type { Column } from "../../../../ui/componentes/GenericTable/GenericTable.types";
import ContenedorDatos from "../../../../ui/componentes/ContenedorDatos";
import Header from "../../../../ui/componentes/Header";
import EncabezadoPagina from "../../../../ui/componentes/EncabezadoPagina";
import Etiqueta, { type ColorEtiqueta } from "../../../../ui/componentes/Etiqueta";
import RequierePermiso from "../../../../ui/navegacion/RequierePermiso";
import { useAuth } from "../../../../context/AuthContext";
import { RUTAS } from "../../../../constantes/Rutas";
import { fechaCortaConDia, horaArgentina } from "../../../../utils/zonaHoraria";
import { columnasAuditoria } from "../../auditorias/components/columnasAuditoria";
import { getResumenSeguridad, type RegistroAuditoria, type ResumenSeguridad } from "../../../../services/auditoriasService";

type FilaActividad = ResumenSeguridad["actividad"][number];

const colorEstado: Record<FilaActividad["estado"], ColorEtiqueta> = {
    Activo: "verde",
    Inactivo: "gris",
    Bloqueado: "rojo",
};

const columnasActividad: Column<FilaActividad>[] = [
    {
        key: "usuario",
        label: "Usuario",
        render: (_, u) => (
            <div className="flex flex-col">
                <span className="font-medium text-gray-900">{u.usuario}</span>
                <span className="text-xs text-gray-500">{u.nombre}</span>
            </div>
        ),
    },
    {
        key: "estado",
        label: "Estado",
        render: (_, u) => <Etiqueta color={colorEstado[u.estado]}>{u.estado}</Etiqueta>,
    },
    {
        key: "ultimoAcceso",
        label: "Último ingreso",
        render: (_, u) =>
            u.ultimoAcceso ? `${fechaCortaConDia(u.ultimoAcceso)} ${horaArgentina(u.ultimoAcceso)}` : <span className="text-gray-400">Nunca</span>,
    },
    {
        key: "acciones7dias",
        label: "Acciones (7 días)",
        render: (_, u) => u.acciones7dias,
    },
];

// Las alertas no repiten la columna "Resultado": todas son fracasos
const columnasAlertas = columnasAuditoria.filter((c) => c.key !== "exito");

/*
    Panel de Seguridad: cuántos usuarios y perfiles hay, las alertas de las
    últimas 24 horas (inicios de sesión fallidos y accesos denegados), qué
    hizo cada usuario en la última semana y los últimos intentos fallidos.
    Todo sale de la auditoría (GET /auditorias/resumen).
*/
const PanelSeguridad = () => {
    // Las acciones rápidas se muestran según lo que el usuario puede hacer
    const { puede } = useAuth();
    const puedeCrearUsuario = puede("usuarios.ver") && puede("usuarios.crear");
    const puedeCrearPerfil = puede("perfiles.ver") && puede("perfiles.crear");
    const [resumen, setResumen] = useState<ResumenSeguridad | null>(null);
    const [error, setError] = useState("");

    useEffect(() => {
        getResumenSeguridad()
            .then(setResumen)
            .catch((err) => setError(err instanceof Error ? err.message : "No se pudo cargar el panel"));
    }, []);

    const t = resumen?.tarjetas;

    return (
        <main className="flex flex-col gap-6 px-6 pb-8">
            <EncabezadoPagina icono={<Shield />} seccion="Seguridad" titulo="Panel de seguridad" />

            {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

            {/* ── TARJETAS ─────────────────────────────────────────────────── */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Card title="Usuarios" content={t?.usuarios ?? "—"} icono={<Users className="h-5 w-5" />} colorIcono="blue" />
                <Card title="Usuarios activos" content={t?.usuariosActivos ?? "—"} icono={<UserCheck className="h-5 w-5" />} colorIcono="green" />
                <Card title="Perfiles" content={t?.perfiles ?? "—"} icono={<Shield className="h-5 w-5" />} colorIcono="purple" />
                <Card
                    title="Alertas (24 h)"
                    content={t?.alertas24h ?? "—"}
                    icono={<AlertTriangle className="h-5 w-5" />}
                    colorIcono={t && t.alertas24h > 0 ? "red" : "orange"}
                />
            </div>
            {t && t.alertas24h > 0 && (
                <p className="-mt-3 text-sm text-gray-600">
                    {t.loginsFallidos} inicio(s) de sesión fallido(s) y {t.accesosDenegados} acceso(s) denegado(s) en las últimas 24 horas.
                </p>
            )}

            {/* ── ACTIVIDAD + ACCIONES RÁPIDAS ─────────────────────────────── */}
            <ContenedorDatos>
                <Header titulo="Actividad de los usuarios" />
                <div className="flex flex-col gap-8 p-6 lg:flex-row">
                    <div className="min-w-0 flex-1">
                        {resumen ? (
                            <GenericTable<FilaActividad>
                                columns={columnasActividad}
                                data={resumen.actividad}
                                actions={(u) => (
                                    <LinkBtn variant="outline" size="sm" to={`${RUTAS.seguridad.auditorias}?usuario=${u.id}`}>
                                        Ver actividad
                                    </LinkBtn>
                                )}
                            />
                        ) : (
                            !error && <p className="py-10 text-center text-sm text-gray-500">Cargando…</p>
                        )}
                    </div>

                    <div className="flex min-w-fit flex-col gap-3 border-gray-100 lg:border-l lg:pl-8">
                        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-gray-400">Acciones rápidas</p>
                        {puedeCrearUsuario && <LinkBtn size="md" className="w-full" to={`${RUTAS.seguridad.usuarios}?crear=1`}>
                            Crear usuario
                        </LinkBtn>}
                        {puedeCrearPerfil && <LinkBtn size="md" className="w-full" to={`${RUTAS.seguridad.perfiles}?crear=1`}>
                            Crear perfil
                        </LinkBtn>}
                        {(puedeCrearUsuario || puedeCrearPerfil) && <hr className="my-1 border-gray-100" />}
                        {puede("usuarios.ver") && <LinkBtn variant="outline" size="md" className="w-full" to={RUTAS.seguridad.usuarios}>
                            Ver usuarios
                        </LinkBtn>}
                        {puede("perfiles.ver") && <LinkBtn variant="outline" size="md" className="w-full" to={RUTAS.seguridad.perfiles}>
                            Ver perfiles
                        </LinkBtn>}
                        <LinkBtn variant="outline" size="md" className="w-full" to={RUTAS.seguridad.auditorias}>
                            Ver auditoría
                        </LinkBtn>
                    </div>
                </div>
            </ContenedorDatos>

            {/* ── ALERTAS ──────────────────────────────────────────────────── */}
            <ContenedorDatos>
                <Header titulo="Últimos intentos fallidos" />
                {resumen && resumen.alertas.length > 0 ? (
                    <>
                        <GenericTable<RegistroAuditoria> columns={columnasAlertas} data={resumen.alertas} />
                        <div className="flex justify-end px-6 py-3">
                            <LinkBtn variant="outline" size="sm" to={`${RUTAS.seguridad.auditorias}?resultado=fracaso`}>
                                Ver todos los fracasos
                            </LinkBtn>
                        </div>
                    </>
                ) : (
                    <div className="flex items-center justify-center py-12 text-sm text-gray-400">
                        {resumen ? "No hubo intentos fallidos" : "Cargando…"}
                    </div>
                )}
            </ContenedorDatos>
        </main>
    );
};

const SeguridadHomePage = () => (
    <RequierePermiso permiso="auditorias.ver">
        <PanelSeguridad />
    </RequierePermiso>
);

export default SeguridadHomePage;
