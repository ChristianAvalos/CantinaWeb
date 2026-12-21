import { Suspense, lazy } from 'react';
import { createBrowserRouter, Navigate } from "react-router";
import Layout from "./layouts/Layout";
import AuthLayout from "./layouts/AuthLayout";
import PortalLayout from "./layouts/PortalLayout";
import ProtectedRoute from "./hooks/ProtectedRoute";
import Spinner from './components/Spinner';
import RouteError from './components/RouteError';

const Inicio = lazy(() => import("./views/Inicio"));
const Login = lazy(() => import("./views/Login"));
const Registro = lazy(() => import("./views/Registro"));
const Usuarios = lazy(() => import("./views/Usuarios"));
const Error = lazy(() => import("./views/Error"));
const InicioUsuarios = lazy(() => import("./views/InicioUsuarios"));
const RolesUsuarios = lazy(() => import("./views/RolesUsuarios"));
const UserReportRolesPermission = lazy(() => import("./report/UserReportRolesPermission"));
const Organizacion = lazy(() => import("./views/Organizacion"));
const DatosFacturacion = lazy(() => import("./views/DatosFacturacion"));
const ErrorEstadoUsuario = lazy(() => import("./views/ErrorEstadoUsuario"));
const Transacciones = lazy(() => import("./views/Transacciones"));
const Categorias = lazy(() => import("./views/Categorias"));
const Productos = lazy(() => import("./views/Productos"));
const Persona = lazy(() => import("./views/Personas"));
const Compras = lazy(() => import("./views/Compras"));
const Ventas = lazy(() => import("./views/Ventas"));
const VentasRapidas = lazy(() => import("./views/VentasRapidas"));
const Cobranzas = lazy(() => import("./views/Cobranzas"));
const PagosProveedores = lazy(() => import("./views/PagosProveedores"));
const Ajustes = lazy(() => import("./views/Ajustes"));
const PrecioVentas = lazy(() => import("./views/PrecioVentas"));
const HistorialInventario = lazy(() => import("./views/HistorialInventario"));
const CuentasAlumnos = lazy(() => import("./views/CuentasAlumnos"));
const PortalFamilia = lazy(() => import("./views/PortalFamilia"));

function withSuspense(element) {
    return <Suspense fallback={<Spinner />}>{element}</Suspense>;
}


const rutas = [
    {
        path: '/',
        element:  <Layout/>,
        errorElement: <RouteError/>,
        children: [
            {
                index:true,
                element: withSuspense(
                    <ProtectedRoute permission="Principal">
                        <Inicio/>
                    </ProtectedRoute>
                )
            },
            {
                path:'/usuarios',
                element: withSuspense(
                <ProtectedRoute permission="Herraminetas_usuarios">
                    <Usuarios/>
                </ProtectedRoute>
                )
            },
            {
                path:'/usuarios/roles',
                element: withSuspense(
                <ProtectedRoute permission="Herraminetas_usuarios">
                    <RolesUsuarios/>
                </ProtectedRoute>
                )
            },
            {
                path:'/error',
                element: withSuspense(<Error/>)
            },

            {
                path:'/iniciousuarios',
                element: withSuspense(<InicioUsuarios/>)
            },
            {
                path:'/usuarios/reporte',
                element: withSuspense(
                <ProtectedRoute permission="Reporte_Usuarios">
                    <UserReportRolesPermission/>
                </ProtectedRoute>
                )
            },
            {
                path:'/organizacion',
                element: withSuspense(
                <ProtectedRoute permission="Organizacion">
                    <Organizacion/>
                </ProtectedRoute>
                )
            },
            {
                path:'/datos-facturacion',
                element: withSuspense(
                <ProtectedRoute permission="Organizacion">
                    <DatosFacturacion/>
                </ProtectedRoute>
                )
            },
            {
                path:'/productos',
                element: withSuspense(
                <ProtectedRoute permission="Productos">
                    <Productos/>
                </ProtectedRoute>
                )
            },
            {
                path:'/compras',
                element: withSuspense(
                <ProtectedRoute permission="Compras">
                    <Compras/>
                </ProtectedRoute>
                )
            },
            {
                path:'/ventas',
                element: withSuspense(
                <ProtectedRoute permission="Ventas">
                    <Ventas/>
                </ProtectedRoute>
                )
            },
            {
                path:'/ventas-rapidas',
                element: withSuspense(
                <ProtectedRoute permission="Ventas">
                    <VentasRapidas/>
                </ProtectedRoute>
                )
            },
            {
                path:'/cobranzas',
                element: withSuspense(
                <ProtectedRoute permission="Ventas">
                    <Cobranzas/>
                </ProtectedRoute>
                )
            },
            {
                path:'/pagos-proveedores',
                element: withSuspense(
                <ProtectedRoute permission="Pagos_Proveedores">
                    <PagosProveedores/>
                </ProtectedRoute>
                )
            },
            {
                path:'/ajustes',
                element: withSuspense(
                <ProtectedRoute permission="Ajustes">
                    <Ajustes/>
                </ProtectedRoute>
                )
            },
            {
                path:'/transacciones',
                element: withSuspense(
                <ProtectedRoute permission="Transacciones" adminOnly>
                    <Transacciones/>
                </ProtectedRoute>
                )
            },
            {
                path:'/categorias',
                element: withSuspense(
                <ProtectedRoute permission="Categorias">
                    <Categorias/>
                </ProtectedRoute>
                )
            },
            {
                path:'/personas',
                element: withSuspense(
                <ProtectedRoute permission="Personas">
                    <Persona/>
                </ProtectedRoute>
                )
            },
            {
                path:'/precio-ventas',
                element: withSuspense(
                <ProtectedRoute permission="Precio_Ventas">
                    <PrecioVentas/>
                </ProtectedRoute>
                )
            },
            {
                path:'/historial-inventario',
                element: withSuspense(
                <ProtectedRoute permission="Historial_Inventario">
                    <HistorialInventario/>
                </ProtectedRoute>
                )
            },
            {
                path:'/cuentas-alumnos',
                element: withSuspense(
                <ProtectedRoute permission="Cuentas_Alumnos">
                    <CuentasAlumnos/>
                </ProtectedRoute>
                )
            },
        ]
    },
    {
        // Portal de alumnos y tutores: layout propio, sin menú del backoffice.
        path: '/familia',
        element: <PortalLayout />,
        errorElement: <RouteError />,
        children: [
            {
                index: true,
                element: withSuspense(
                    <ProtectedRoute permission="Portal_Familia">
                        <PortalFamilia />
                    </ProtectedRoute>
                )
            }
        ]
    },
    {
        path: '/auth',
        element: <AuthLayout />,
        errorElement: <RouteError />,
        children: [
            {
                path: '', // Ruta vacía para '/auth'
                element: <Navigate to="/auth/login" replace /> // Redirigir a '/auth/login'
            },
            {
                path:'/auth/login',
                element: withSuspense(<Login />)
            },
            {
                path: '/auth/registro',
                element: withSuspense(<Registro/>)
            }
        ]
    },
    {
        path:'/errorEstadoUsuario',
        element: withSuspense(<ErrorEstadoUsuario/>),
        errorElement: <RouteError/>
    }
]

// Vite expone el `base` (VITE_BASE_PATH) en BASE_URL, siempre con "/" final
// (ej. "/cantinaWeb/"); el router espera el basename sin barra final.
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';
const router = createBrowserRouter(rutas, { basename })

export default router
