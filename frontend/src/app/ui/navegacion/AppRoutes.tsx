import { lazy, Suspense } from "react";
import { Routes, Route, Outlet } from "react-router-dom";
import { PERMISOS_DE_OPERACIONES } from "../../features/operaciones/operaciones.config";
import { PERMISOS_ADMINISTRAR_EVENTO, PERMISOS_DEL_INICIO } from "../../features/administracion/administracion.config";
import ProtectedRoute from "./ProtectedRoute";
import LoginPage from "../../features/auth/pages/LoginPage";
import HomePage from "../../features/publico/pages/HomePage";
import EventoDetallePage from "../../features/publico/pages/EventoDetallePage";
import PublicLayout from "../../layouts/PublicLayout";
import CompraPage from "../../features/publico/pages/CompraPage";
import RequierePermiso from "./RequierePermiso";
import ResultadoCompraPage from "../../features/publico/pages/ResultadoCompraPage";
import DevolucionPage from "../../features/publico/pages/DevolucionPage";

/*
    Todo lo de /admin se carga con lazy() en vez de import estático: así
    un visitante de la home pública nunca descarga el código del panel de
    administración, solo el de las rutas que realmente visita. LoginPage y
    HomePage quedan como imports normales porque son lo primero que
    cualquiera necesita, sin sentido en retrasarlas con una carga aparte.
*/
const DashboardLayout = lazy(() => import("../../layouts/DashboardLayout"));
const Dashboard = lazy(() => import("../../features/dashboard/pages/Dashboard"));
const AdministracionHomePage = lazy(() => import("../../features/administracion/pages/AdministracionHomePage"));
const EventosHomePage = lazy(() => import("../../features/eventos/pages/EventosHomePage"));
const SeguridadHomePage = lazy(() => import("../../features/seguridad/dashboard/pages/SeguridadHomePage"));
const UsuariosPage = lazy(() => import("../../features/seguridad/usuarios/pages/UsuariosPage"));
const PerfilesPage = lazy(() => import("../../features/seguridad/perfiles/pages/PerfilesPage"));
const AuditoriasPage = lazy(() => import("../../features/seguridad/auditorias/pages/AuditoriasPage"));
const ProveedoresPage = lazy(() => import("../../features/administracion/pages/ProveedoresPage"));
const FuentesIngresoPage = lazy(() => import("../../features/administracion/pages/FuentesIngresoPage"));
const PuntosVentaPage = lazy(() => import("../../features/eventos/pages/PuntosVentaPage"));
const TicketsPage = lazy(() => import("../../features/eventos/pages/TicketsPage"));
const RendicionesPage = lazy(() => import("../../features/eventos/pages/RendicionesPage"));
const ReembolsosPage = lazy(() => import("../../features/eventos/pages/ReembolsosPage"));
const EventoPage = lazy(() => import("../../features/eventos/pages/EventoPage"));
const JornadaPage = lazy(() => import("../../features/eventos/pages/JornadaPage"));
const VentasPage = lazy(() => import("../../features/eventos/pages/VentasPage"));
const OrdenesOnlinePage = lazy(() => import("../../features/eventos/pages/OrdenesOnlinePage"));
const ProductosPage = lazy(() => import("../../features/administracion/pages/ProductosPage"));
const RubrosPage = lazy(() => import("../../features/administracion/pages/RubrosPage"));
const AdministrarEventoPage = lazy(() => import("../../features/administracion/pages/AdministrarEventoPage"));
const InformesHomePage = lazy(() => import("../../features/informes/pages/InformesHomePage"));
const InformeEventoLayout = lazy(() => import("../../features/informes/pages/InformeEventoLayout"));
const InformeGeneralEventoPage = lazy(() => import("../../features/informes/pages/InformeGeneralEventoPage"));
const InformeEntradasEventoPage = lazy(() => import("../../features/informes/pages/InformeEntradasEventoPage"));
const InformeBuffetEventoPage = lazy(() => import("../../features/informes/pages/InformeBuffetEventoPage"));
const FinanzasEventoPage = lazy(() => import("../../features/informes/pages/FinanzasEventoPage"));
const OperacionesHomePage = lazy(() => import("../../features/operaciones/pages/OperacionesHomePage"));
const OperacionesJornadaLayout = lazy(() => import("../../features/operaciones/pages/OperacionesJornadaLayout"));
const ControlAccesos = lazy(() => import("../../features/operaciones/pages/ControlAccesos"));
const VentaEntradas = lazy(() => import("../../features/operaciones/pages/VentaEntradas"));
const PanelVentas = lazy(() => import("../../features/operaciones/pages/PanelVentas"));

const AppRoutes = () => {
    return(
        <Routes>

            <Route element={<PublicLayout/>}>
                <Route path="/" element={<HomePage/>} />
                <Route path="/eventos/:idEvento" element={<EventoDetallePage/>} />
                <Route path="/eventos/:idEvento/comprar" element={<CompraPage/>} />
                <Route path="/compra/resultado" element={<ResultadoCompraPage/>} />
                <Route path="/compra/devolucion" element={<DevolucionPage/>} />
            </Route>
            <Route path="/login" element={<LoginPage />} />
            <Route element={<ProtectedRoute/>}>
                <Route
                    path="/admin"
                    element={
                        <Suspense fallback={<div className="p-8 text-sm text-gray-500">Cargando…</div>}>
                            <DashboardLayout />
                        </Suspense>
                    }
                >
                        <Route index element={<Dashboard />} />
                        <Route path="seguridad">
                        <Route index element={<SeguridadHomePage />}/>
                        <Route path="usuarios" element={<UsuariosPage />} />
                        <Route path="perfiles" element={<PerfilesPage />} />
                        <Route path="auditorias" element={<AuditoriasPage />} />
                    </Route>
                    <Route path="eventos">
                        <Route index element={<RequierePermiso permiso="eventos.ver"><EventosHomePage /></RequierePermiso>}/>
                        <Route path="crear" element={<RequierePermiso permiso={["eventos.ver", "eventos.crear"]}><EventoPage /></RequierePermiso>} />
                        <Route path="puntos-venta" element={<RequierePermiso permiso="puntosVenta.ver"><PuntosVentaPage /></RequierePermiso>} />
                        <Route path=":idEvento" element={<RequierePermiso permiso="eventos.ver"><EventoPage /></RequierePermiso>} />
                        <Route path=":idEvento/jornadas/:idJornada" element={<RequierePermiso permiso="eventos.ver"><JornadaPage /></RequierePermiso>} />
                        <Route path=":idEvento/jornadas/:idJornada/ventas" element={<RequierePermiso permiso="ventas.ver"><VentasPage /></RequierePermiso>} />
                        <Route path=":idEvento/ordenes" element={<RequierePermiso permiso="ventas.ver"><OrdenesOnlinePage /></RequierePermiso>} />
                        <Route path=":idEvento/tickets" element={<RequierePermiso permiso={["eventos.ver", "entradas.ver", "tickets.ver"]}><TicketsPage /></RequierePermiso>} />
                        <Route path=":idEvento/rendiciones" element={<RequierePermiso permiso={["eventos.ver", "rendiciones.ver"]}><RendicionesPage /></RequierePermiso>} />
                        <Route path=":idEvento/reembolsos" element={<RequierePermiso permiso="reembolsos.aprobar"><ReembolsosPage /></RequierePermiso>} />
                        <Route path=":idEvento/administracion" element={<RequierePermiso permiso="eventos.ver" alguno={PERMISOS_ADMINISTRAR_EVENTO}><AdministrarEventoPage /></RequierePermiso>} />
                        {/* El layout carga el informe una vez y se lo pasa a las cuatro pestañas */}
                        <Route path=":idEvento/informes" element={<RequierePermiso permiso="informes.ver"><InformeEventoLayout /></RequierePermiso>}>
                            <Route index element={<InformeGeneralEventoPage />} />
                            <Route path="entradas" element={<InformeEntradasEventoPage />} />
                            <Route path="buffet" element={<InformeBuffetEventoPage />} />
                            <Route path="finanzas" element={<FinanzasEventoPage />} />
                        </Route>
                    </Route>
                        <Route path="administracion">
                        <Route index element={<RequierePermiso permiso="eventos.ver" alguno={PERMISOS_DEL_INICIO}><AdministracionHomePage /></RequierePermiso>} />
                        <Route path="productos" element={<RequierePermiso permiso="productos.ver"><ProductosPage /></RequierePermiso>} />
                        <Route path="proveedores" element={<RequierePermiso permiso="proveedores.ver"><ProveedoresPage /></RequierePermiso>} />
                        <Route path="fuentes-ingreso" element={<RequierePermiso permiso="fuentes.ver"><FuentesIngresoPage /></RequierePermiso>} />
                        <Route path="rubros" element={<RequierePermiso permiso="rubros.ver"><RubrosPage /></RequierePermiso>} />
                    </Route>
                    <Route path="informes">
                        <Route index element={<RequierePermiso permiso="informes.ver"><InformesHomePage /></RequierePermiso>} />
                    </Route>
                    {/* Sin permisos de Operaciones no se llega a ninguna de sus pantallas (ni se pide la jornada) */}
                    <Route path="operaciones" element={<RequierePermiso alguno={PERMISOS_DE_OPERACIONES}><Outlet /></RequierePermiso>}>
                        <Route index element={<OperacionesHomePage />} />
                        <Route path="jornadas/:idJornada" element={<OperacionesJornadaLayout />}>
                            <Route path="accesos" element={<RequierePermiso permiso="accesos.registrar"><ControlAccesos /></RequierePermiso>} />
                            <Route path="venta-entradas" element={<RequierePermiso permiso="entradas.vender"><VentaEntradas /></RequierePermiso>} />
                            <Route path="buffet" element={<RequierePermiso permiso="buffet.vender"><PanelVentas /></RequierePermiso>} />
                        </Route>
                    </Route>


                </Route>
            </Route>
        </Routes>
    )
}

export default AppRoutes;
