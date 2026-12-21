import { useEffect, useState, useRef } from "react";
import clienteAxios from "../config/axios";
import { toast } from "react-toastify";
import { formatearMiles, formatearGuarani, limpiarFormato } from '../helpers/HelpersNumeros';
import { useAuth } from "../hooks/useAuth";

export default function ModalPrecioVenta({
    onClose,
    modo,
    precioVenta = {},
    refrescarPrecioVenta,
}) {
    const [nombre, setNombre] = useState(precioVenta.nombre || "");
    const [productoSeleccionado, setProductoSeleccionado] = useState(
        precioVenta.id_producto ? String(precioVenta.id_producto) : "",
    );

    const [codigo_barras, setCodigoBarras] = useState(
        precioVenta.codigo_barras || "",
    );
    const [tipoMonedaSeleccionada, setTipoMonedaSeleccionada] = useState(
        precioVenta.id_tipo_moneda ? String(precioVenta.id_tipo_moneda) : "",
    );
    const [tiposMoneda, setTiposMoneda] = useState([]);
    // Convertir el precio a entero sin decimales (la API puede devolver "18000.00")
    const [precio, setPrecio] = useState(
        precioVenta.precio ? String(Math.round(Number(precioVenta.precio))) : ""
    );
    //organizacion seleccionada
    const [organizacionSeleccionada, setOrganizacionSeleccionada] = useState(
        precioVenta.id_organizacion ? String(precioVenta.id_organizacion) : "",
    );
    const [organizaciones, setOrganizaciones] = useState([]);
    const { user } = useAuth({ middleware: 'auth' });
    const esAdminSistema = Number(user?.rol_id) === 1;
    const [sucursalSeleccionada, setSucursalSeleccionada] = useState(
        precioVenta.id_sucursal ? String(precioVenta.id_sucursal) : "",
    );
    const [sucursales, setSucursales] = useState([]);
    const [errores, setErrores] = useState({});
    const codigoBarrasRef = useRef(null);
    // Los datos por defecto y la carga del precio se aplican UNA sola vez por
    // apertura: el usuario (SWR) y el precio (listado) pueden llegar con otra
    // referencia y no deben pisar lo que el usuario ya eligió o escribió.
    const organizacionPredeterminadaRef = useRef(false);
    const formularioSincronizadoRef = useRef(false);

    const token = localStorage.getItem("CANTINAWEB_AUTH_TOKEN");

    // El Administrador de Sistema (o un usuario sin sucursal asignada) elige la
    // sucursal; el resto queda fijo en la suya, que es lo que valida el backend.
    const sucursalBloqueada = !esAdminSistema && !!user?.id_sucursal;
    // La organización solo la elige el Administrador de Sistema al crear: al
    // editar, el backend conserva la del registro.
    const organizacionBloqueada = !esAdminSistema || modo === 'editar';

    // Actualizar el estado del formulario cuando cambie el precio venta o el modo
    useEffect(() => {
        if (modo === "editar" && !formularioSincronizadoRef.current) {
            formularioSincronizadoRef.current = true;
            setNombre(precioVenta.nombre || "");
        }
    }, [precioVenta, modo]); // Dependencia en 'precioVenta' y 'modo'

    // Enfocar el campo de nombre cuando el modal se abra
    useEffect(() => {
        if (codigoBarrasRef.current) {
            codigoBarrasRef.current.focus();
        }
    }, []);
    // Función para manejar la creación o edición de la precioVenta
    const handleSubmit = async (e) => {
        e.preventDefault(); // Prevenir el comportamiento por defecto del formulario
        setErrores({}); // Resetear errores antes de la validación

        try {
            const precioVentaData = {
                nombre: nombre,
                id_producto: productoSeleccionado,
                codigo_barras: codigo_barras,
                id_tipo_moneda: tipoMonedaSeleccionada,
                precio: Math.round(Number(limpiarFormato(precio))),
                id_organizacion: organizacionSeleccionada,
                id_sucursal: sucursalSeleccionada,
            };

            if (modo === "crear") {
                // Crear un nuevo precioVenta
                await clienteAxios.post("api/crear_precio_venta", precioVentaData, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                    },
                });
                toast.success("Precio venta creado exitosamente.");
            } else {
                // Editar precioVenta existente
                await clienteAxios.put(
                    `api/update_precio_venta/${precioVenta.id}`,
                    precioVentaData,
                    {
                        headers: {
                            Authorization: `Bearer ${token}`,
                        },
                    },
                );
                toast.success("Precio venta actualizado exitosamente.");
            }

            // Refrescar la lista de Precio ventas en la vista principal
            if (
                refrescarPrecioVenta !== null &&
                typeof refrescarPrecioVenta === "function"
            ) {
                refrescarPrecioVenta();
            }

            // Cerrar el modal después de guardar
            onClose();
        } catch (error) {
            const mensaje = error.response?.data?.message || 'Error al guardar el precio venta';
            if (error.response && error.response.status === 422) {
                const erroresValidacion = error.response.data.errors;
                if (erroresValidacion && typeof erroresValidacion === 'object') {
                    setErrores(erroresValidacion);
                } else {
                    setErrores({ general: [mensaje] });
                    toast.error(mensaje);
                }
            } else {
                console.error('Error al guardar el precio venta', error);
                toast.error(mensaje);
            }
        }
    };

    // Cargar datos iniciales en paralelo desde la API
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const [orgRes, monRes] = await Promise.all([
                    clienteAxios.get("api/organizacion?all=true", { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get("api/tipo_moneda?all=true", { headers: { Authorization: `Bearer ${token}` } }),
                ]);
                setOrganizaciones(orgRes.data);
                setTiposMoneda(monRes.data);
            } catch (error) {
                console.error("Error al cargar los datos iniciales", error);
            }
        };

        fetchInitialData();
    }, []);

    // Al crear, la organización queda fija en la del usuario (no se puede elegir otra).
    useEffect(() => {
        if (!precioVenta?.id_organizacion && user?.id_organizacion
            && !organizacionPredeterminadaRef.current) {
            organizacionPredeterminadaRef.current = true;
            setOrganizacionSeleccionada(String(user.id_organizacion));
        }
    }, [user, precioVenta]);

    // Cargar las sucursales de la organización elegida. Si tiene una sola, se
    // asigna automáticamente (el precio queda para esa sucursal).
    useEffect(() => {
        const fetchSucursales = async () => {
            if (!organizacionSeleccionada) {
                setSucursales([]);
                return;
            }
            try {
                const { data } = await clienteAxios.get(`api/sucursales?id_organizacion=${organizacionSeleccionada}`, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                const lista = Array.isArray(data) ? data : [];
                setSucursales(lista);
                setSucursalSeleccionada((prev) => {
                    // Se conserva la sucursal si pertenece a la organización elegida.
                    if (prev && lista.some((s) => String(s.id) === String(prev))) {
                        return prev;
                    }
                    // Un usuario con sucursal asignada solo puede cotizar en la suya.
                    const propia = !esAdminSistema && user?.id_sucursal ? String(user.id_sucursal) : '';
                    if (propia && lista.some((s) => String(s.id) === propia)) {
                        return propia;
                    }
                    // Con una sola sucursal se usa automáticamente; con varias,
                    // se elige por defecto la principal.
                    const principal = lista.find((s) => s.es_principal) ?? lista[0];
                    return principal ? String(principal.id) : '';
                });
            } catch (error) {
                console.error('Error al cargar sucursales', error);
                setSucursales([]);
            }
        };
        fetchSucursales();
    }, [organizacionSeleccionada, token, esAdminSistema, user?.id_sucursal]);

    // Buscar producto por código de barras y autocompletar nombre
    useEffect(() => {
        const buscarProductoPorCodigo = async () => {
            if (codigo_barras && codigo_barras.length > 0) {
                try {
                    const { data } = await clienteAxios.get(
                        `/api/productos/buscar?codigo_barras=${codigo_barras}${esAdminSistema && organizacionSeleccionada ? `&id_organizacion=${organizacionSeleccionada}` : ''}`,
                        {
                            headers: {
                                Authorization: `Bearer ${token}`,
                            },
                        },
                    );
                    if (data && data.producto) {
                        setNombre(data.producto.nombre || "");
                        setProductoSeleccionado(String(data.producto.id));
                    } else {
                        setNombre("");
                        setProductoSeleccionado("");
                    }
                } catch (error) {
                    setNombre("");
                    setProductoSeleccionado("");
                }
            } else {
                setNombre("");
            }
        };
        buscarProductoPorCodigo();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [codigo_barras]);

    return (
        <div className="fixed inset-0 flex items-center justify-center z-50">
            {/* Fondo oscuro semi-transparente */}
            <div
                className="bg-gray-800 opacity-75 absolute inset-0"
                onClick={onClose}
            ></div>

            {/* Contenido del modal */}
            <div className="bg-white rounded-lg shadow-lg z-10 p-6 w-full max-w-md">
                <h2 className="text-xl font-bold mb-4 text-gray-800">
                    {modo === "crear" ? "Crear Precio Venta" : "Editar Precio Venta"}
                </h2>

                <form onSubmit={handleSubmit}>
                    {/* Campo para Codigo de barras */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Codigo de barras
                        </label>
                        <input
                            type="text"
                            ref={codigoBarrasRef}
                            className={`w-full px-3 py-2 border ${errores && errores.codigo_barras ? "border-red-500" : "border-gray-300"} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500`}
                            placeholder="Introduce el codigo de barras"
                            value={codigo_barras}
                            onChange={(e) => setCodigoBarras(e.target.value)}
                            autoComplete="off"
                        />
                        {errores &&
                            errores.codigo_barras &&
                            Array.isArray(errores.codigo_barras) && (
                                <p className="text-red-500 text-sm">
                                    {errores.codigo_barras[0]}
                                </p>
                            )}
                    </div>

                    {/* Campo para nombre */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Nombre
                        </label>
                        <input
                            type="text"
                            disabled
                            className={`w-full px-3 py-2 border ${(errores && errores.nombre) || (errores && errores.id_producto) ? "border-red-500" : "border-gray-300"} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500`}
                            placeholder="Introduce el nombre"
                            value={nombre}
                            readOnly
                        />
                        {errores && errores.nombre && Array.isArray(errores.nombre) && (
                            <p className="text-red-500 text-sm">{errores.nombre[0]}</p>
                        )}
                        {errores && errores.id_producto && Array.isArray(errores.id_producto) && (
                            <p className="text-red-500 text-sm">{errores.id_producto[0]}</p>
                        )}
                    </div>
                    
                    {/* Campo para Organizacion */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Organizacion
                        </label>
                        <select
                            disabled={organizacionBloqueada}
                            className={`w-full px-3 py-2 border ${errores.id_organizacion ? "border-red-500" : "border-gray-300"} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${organizacionBloqueada ? "bg-gray-100 text-gray-600" : "bg-white"}`}
                            value={organizacionSeleccionada}
                            onChange={(e) => setOrganizacionSeleccionada(e.target.value)}
                        >
                            <option value="">Seleccione una organizacion</option>
                            {organizaciones
                                .filter((organizacion) => esAdminSistema || String(organizacion.id) === String(user?.id_organizacion))
                                .map((organizacion) => (
                                    <option key={organizacion.id} value={organizacion.id}>
                                        {organizacion.RazonSocial}
                                    </option>
                                ))}
                        </select>
                        {errores.id_organizacion && (
                            <p className="text-red-500 text-sm">
                                {errores.id_organizacion[0]}
                            </p>
                        )}
                    </div>

                    {/* Campo para Sucursal (solo si la organización tiene más de una) */}
                    {sucursales.length > 1 && (
                        <div className="mb-4">
                            <label className="block text-sm font-medium text-gray-700 mb-1">
                                Sucursal
                            </label>
                            {/* Un usuario con sucursal asignada solo puede cotizar en la suya:
                                el combo queda fijo en esa sucursal. */}
                            <select
                                disabled={sucursalBloqueada}
                                className={`w-full px-3 py-2 border ${errores.id_sucursal ? "border-red-500" : "border-gray-300"} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${sucursalBloqueada ? "bg-gray-100 text-gray-600" : "bg-white"}`}
                                value={sucursalSeleccionada}
                                onChange={(e) => setSucursalSeleccionada(e.target.value)}
                            >
                                <option value="">Seleccione una sucursal</option>
                                {sucursales.map((sucursal) => (
                                    <option key={sucursal.id} value={sucursal.id}>
                                        {sucursal.nombre}
                                    </option>
                                ))}
                            </select>
                            {errores.id_sucursal && (
                                <p className="text-red-500 text-sm">
                                    {errores.id_sucursal[0]}
                                </p>
                            )}
                        </div>
                    )}

                    {/* Campo para Tipos de monedas */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Tipo de Moneda
                        </label>
                        <select
                            className={`w-full px-3 py-2 border ${errores.id_tipo_moneda ? "border-red-500" : "border-gray-300"} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500`}
                            value={tipoMonedaSeleccionada}
                            onChange={(e) => setTipoMonedaSeleccionada(e.target.value)}
                        >
                            <option value="">Seleccione un tipo de moneda</option>
                            {tiposMoneda.map((tipoMoneda) => (
                                <option key={tipoMoneda.id} value={tipoMoneda.id}>
                                    {tipoMoneda.nombre}
                                </option>
                            ))}
                        </select>
                        {errores.id_tipo_moneda && (
                            <p className="text-red-500 text-sm">
                                {errores.id_tipo_moneda[0]}
                            </p>
                        )}
                    </div>
                    {/* Campo para precio de venta */}
                    <div className="mb-4">
                        <label className="block text-sm font-medium text-gray-700 mb-1">
                            Precio de venta
                        </label>
                        <input
                            type="text"
                            min="0"
                            className={`w-full px-3 py-2 border ${errores && errores.precio ? "border-red-500" : "border-gray-300"} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500`}
                            placeholder="Introduce el precio de venta"
                            value={formatearGuarani(Number(precio))}
                            onChange={(e) => {
                                const valorDigitado = e.target.value;
                                // Eliminamos puntos y caracteres no numéricos
                                const soloNumeros = valorDigitado.replace(/\D/g, "");
                                setPrecio(soloNumeros);
                            }}
                        />
                        {errores &&
                            errores.precio &&
                            Array.isArray(errores.precio) && (
                                <p className="text-red-500 text-sm">
                                    {errores.precio[0]}
                                </p>
                            )}
                    </div>

                    {/* Botones para cerrar y guardar */}
                    <div className="flex justify-end space-x-3">
                        <button
                            type="button"
                            onClick={onClose}
                            className="bg-red-500 text-white rounded px-4 py-2 hover:bg-red-600 transition"
                        >
                            Cancelar
                        </button>
                        <button
                            type="submit"
                            className="bg-blue-500 text-white rounded px-4 py-2 hover:bg-blue-600 transition"
                        >
                            {modo === "crear" ? "Crear Precio Venta" : "Guardar Cambios"}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
