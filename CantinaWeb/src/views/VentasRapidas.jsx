import { useState, useEffect, useRef, useCallback } from 'react';
import clienteAxios from '../config/axios';
import { toast } from 'react-toastify';
import { formatearGuarani,formatearMiles, formatearDecimalSinCeros } from '../helpers/HelpersNumeros';
import { useAuth } from '../hooks/useAuth';
import AlertaModal from '../components/AlertaModal';
import ModalComprobante from '../components/ModalComprobante';
import ModalPersona from '../components/ModalPersona';

// Solo el alumno tiene cuenta corriente; un tutor o cliente es venta común.
const esTipoAlumno = (tipo) => (tipo || '').trim().toLowerCase() === 'alumno';

// ─── Debounce helper ────────────────────────────────────────────────
function useDebounce(value, delay = 300) {
    const [debounced, setDebounced] = useState(value);
    useEffect(() => {
        const id = setTimeout(() => setDebounced(value), delay);
        return () => clearTimeout(id);
    }, [value, delay]);
    return debounced;
}

// ─── Ícono SVG inline ───────────────────────────────────────────────
const IconSearch = () => (
    <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
    </svg>
);
const IconTrash = () => (
    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
    </svg>
);
const IconBarcode = () => (
    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/15 ring-1 ring-inset ring-white/20">
        <i className="fas fa-barcode h-4 w-4 text-[0.95rem] text-center" aria-hidden="true" />
    </span>
);
const IconCart = () => (
    // <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
    //     <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z" />
    // </svg>

    <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/15 ring-1 ring-inset ring-white/20">
        <i className="fas fa-cart-shopping h-4 w-4 text-[0.95rem] text-center" aria-hidden="true" />
    </span>
);
const IconCash = () => (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
    </svg>
);
const IconUser = () => (
    <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
    </svg>
);

// ─── Componente principal ───────────────────────────────────────────
export default function VentasRapidas() {
    const { user } = useAuth({ middleware: 'auth' });
    const token = localStorage.getItem('CANTINAWEB_AUTH_TOKEN');
    const searchInputRef = useRef(null);

    // ─── Estados de organización / sucursal de venta ───────────────
    // El POS siempre vende en una sucursal concreta (ahí se descuenta el stock).
    // El Administrador de Sistema puede elegir cualquier organización con su
    // sucursal; el resto queda fijo en la suya.
    const [organizaciones, setOrganizaciones] = useState([]);
    const [organizacionSeleccionada, setOrganizacionSeleccionada] = useState('');
    const [sucursales, setSucursales] = useState([]);
    const [sucursalSeleccionada, setSucursalSeleccionada] = useState('');

    // Comprobante a emitir: Ticket por defecto; Factura cuando el cliente la pide
    // (exige cliente con RUC y timbrado vigente).
    const [tipoComprobante, setTipoComprobante] = useState('');
    const [comprobantes, setComprobantes] = useState([]);
    const [timbradoVigente, setTimbradoVigente] = useState(true);
    const esFactura = comprobantes.find((c) => String(c.id) === String(tipoComprobante))?.nombre?.trim().toLowerCase() === 'factura';
    const esAdminSistema = Number(user?.rol_id) === 1;
    // El Administrador de Organización (rol 3) puede elegir la sucursal dentro de
    // su organización. Un vendedor (rol 2) solo cobra: no elige nada.
    const esAdminOrganizacion = Number(user?.rol_id) === 3;
    const puedeElegirSucursal = esAdminSistema || esAdminOrganizacion;
    const organizacionPredeterminadaRef = useRef(false);
    const sucursalAnteriorRef = useRef(null);

    // ─── Estados del carrito ───────────────────────────────────────
    const [cart, setCart] = useState([]);

    // ─── Estados de búsqueda ──────────────────────────────────────
    const [searchTerm, setSearchTerm] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [showDropdown, setShowDropdown] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState(-1);
    const [isSearching, setIsSearching] = useState(false);
    const searchContainerRef = useRef(null);

    const debouncedSearch = useDebounce(searchTerm, 250);

    // ─── Estados de pago ──────────────────────────────────────────
    const [formaPago, setFormaPago] = useState([]);
    // El POS solo cobra al contado: selectedTipoPago se fija al id de "Contado"
    const [selectedTipoPago, setSelectedTipoPago] = useState('');
    const [selectedFormaPago, setSelectedFormaPago] = useState('');
    // Venta a cuenta corriente: queda como deuda del alumno seleccionado.
    const [cargarACuenta, setCargarACuenta] = useState(false);

    // ─── Estados de cliente ───────────────────────────────────────
    const [clientes, setClientes] = useState([]);
    const [clienteSearch, setClienteSearch] = useState('');
    const [selectedCliente, setSelectedCliente] = useState({ id: '', nombre: 'Consumidor Final' });
    const [showClienteDropdown, setShowClienteDropdown] = useState(false);
    const clienteContainerRef = useRef(null);

    // ─── Alta rápida de cliente desde el POS ──────────────────────
    // El vendedor no tiene el módulo Personas: si el cliente no existe, se crea
    // aquí y queda seleccionado para la venta (Factura).
    const [mostrarModalPersona, setMostrarModalPersona] = useState(false);
    const [personaInicialPOS, setPersonaInicialPOS] = useState({});

    // ─── Estados de alerta ────────────────────────────────────────
    const [mostrarAlerta, setMostrarAlerta] = useState(false);
    const [alertaConfig, setAlertaConfig] = useState({ tipo: 'informativo', mensaje: '', onConfirm: null });

    // ─── Estado de carga / proceso de pago ───────────────────────
    const [isProcessing, setIsProcessing] = useState(false);
    const [ventaCompletada, setVentaCompletada] = useState(false);
    const [ultimaVentaId, setUltimaVentaId] = useState(null);
    const [pagoRecibido, setPagoRecibido] = useState('');
    const [vuelto, setVuelto] = useState(0);

    // ─── Comprobante de venta (imprimir tras cobrar) ─────────────
    const [comprobanteDatos, setComprobanteDatos] = useState(null);
    const [mostrarComprobante, setMostrarComprobante] = useState(false);

    // ─── Ref para toast pendiente (evita duplicados por StrictMode) ──
    const pendingToastRef = useRef(null);
    const [toastTick, setToastTick] = useState(0);

    // ─── Totales calculados (precios con IVA incluido) ──────────
    const total = cart.reduce((acc, item) => acc + item.subtotal, 0);
    // IVA contenido en cada línea, según la condición fiscal del producto.
    const iva = Math.round(cart.reduce((acc, item) => {
        const tipo = item.tipo_iva || '10';
        if (tipo === 'exenta') return acc;
        const alicuota = tipo === '5' ? 0.05 : 0.10;
        const subtotal = Number(item.subtotal) || 0;
        return acc + (subtotal - subtotal / (1 + alicuota));
    }, 0));
    const isEfectivo = Number(selectedFormaPago) === 1;
    const pagoRecibidoNumero = isEfectivo ? (parseFloat(pagoRecibido) || 0) : total;
    const clienteEsAlumno = Boolean(selectedCliente.id) && esTipoAlumno(selectedCliente.tipoPersona);
    const pagoInsuficiente = cart.length > 0 && !cargarACuenta && pagoRecibidoNumero < total;

    // ─── Enfocar siempre el input de búsqueda ─────────────────────
    useEffect(() => {
        const focusSearch = () => {
            if (searchInputRef.current && document.activeElement !== searchInputRef.current) {
                // Solo reenfocar si no está en un input de cantidad o en el input de pago
                const tag = document.activeElement?.tagName?.toLowerCase();
                if (tag !== 'input' || document.activeElement === searchInputRef.current) {
                    return;
                }
                // No reenfocar si el foco está en inputs del panel derecho
                if (document.activeElement?.closest('[data-panel="derecho"]')) {
                    return;
                }
            }
        };
        // Enfocar al montar
        const timer = setTimeout(() => {
            searchInputRef.current?.focus();
        }, 100);
        document.addEventListener('click', focusSearch);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('click', focusSearch);
        };
    }, []);

    // Mantener foco en el buscador después de añadir producto
    useEffect(() => {
        if (!isProcessing && !mostrarAlerta && !mostrarComprobante) {
            searchInputRef.current?.focus();
        }
    }, [cart, isProcessing, mostrarAlerta, mostrarComprobante]);

    // ─── Cargar tipos de pago y formas de pago ────────────────────
    useEffect(() => {
        const fetchOpcionesPago = async () => {
            try {
                const [tpRes, fpRes] = await Promise.all([
                    clienteAxios.get('api/tipo_pago', { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get('api/forma_pago', { headers: { Authorization: `Bearer ${token}` } }),
                ]);
                setFormaPago(fpRes.data || []);
                // El POS es de mostrador: forzar el tipo de pago "Contado"
                const tipos = tpRes.data || [];
                const contado = tipos.find(tp =>
                    String(tp.nombre || tp.descripcion || '').trim().toLowerCase() === 'contado'
                ) || tipos[0];
                if (contado) setSelectedTipoPago(String(contado.id));
                if (fpRes.data?.length) setSelectedFormaPago(String(fpRes.data[0].id));
            } catch (err) {
                console.error('Error cargando opciones de pago:', err);
            }
        };
        fetchOpcionesPago();
    }, [token]);

    // ─── Comprobante del POS (Ticket / Factura) y timbrado ─────────
    useEffect(() => {
        const headers = { Authorization: `Bearer ${token}` };
        Promise.all([
            clienteAxios.get('api/tipo_comprobante', { headers }),
            clienteAxios.get('api/datos_facturacion', { headers }).catch(() => ({ data: {} })),
        ]).then(([tcRes, datosRes]) => {
            const permitidos = (tcRes.data || []).filter((tc) =>
                ['ticket', 'factura'].includes(String(tc.nombre || '').trim().toLowerCase())
            );
            setComprobantes(permitidos);

            const ticket = permitidos.find((tc) => String(tc.nombre).trim().toLowerCase() === 'ticket');
            if (ticket) setTipoComprobante(String(ticket.id));

            setTimbradoVigente(Boolean(datosRes.data?.activo?.timbrado_vigente));
        }).catch((err) => {
            console.error('Error cargando comprobantes:', err);
        });
    }, [token]);

    // ─── Cargar organizaciones (el backend ya acota al no-admin) ──
    useEffect(() => {
        clienteAxios.get('api/organizacion?all=true', { headers: { Authorization: `Bearer ${token}` } })
            .then(({ data }) => setOrganizaciones(Array.isArray(data) ? data : []))
            .catch(() => setOrganizaciones([]));
    }, [token]);

    // La organización por defecto (la del usuario) se fija UNA sola vez, para no
    // pisar la selección que haga el Administrador de Sistema.
    useEffect(() => {
        if (organizacionPredeterminadaRef.current) {
            return;
        }

        const idOrg = user?.id_organizacion ? String(user.id_organizacion) : '';

        if (!idOrg) {
            return;
        }

        organizacionPredeterminadaRef.current = true;
        setOrganizacionSeleccionada(idOrg);
    }, [user]);

    // ─── Sucursales de la organización elegida ────────────────────
    useEffect(() => {
        let cancelado = false;

        const cargarSucursales = async () => {
            if (!organizacionSeleccionada) {
                setSucursales([]);
                setSucursalSeleccionada('');
                return;
            }

            try {
                const { data } = await clienteAxios.get('api/sucursales', {
                    params: { id_organizacion: organizacionSeleccionada },
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (cancelado) return;

                const lista = Array.isArray(data) ? data : [];
                setSucursales(lista);
                setSucursalSeleccionada((prev) => {
                    if (prev && lista.some((s) => String(s.id) === String(prev))) {
                        return prev;
                    }
                    // Un usuario con sucursal asignada solo puede vender en la suya.
                    const propia = !esAdminSistema && user?.id_sucursal ? String(user.id_sucursal) : '';
                    if (propia && lista.some((s) => String(s.id) === propia)) {
                        return propia;
                    }
                    const principal = lista.find((s) => s.es_principal) ?? lista[0];
                    return principal ? String(principal.id) : '';
                });
            } catch (err) {
                if (cancelado) return;
                console.error('Error cargando sucursales del POS:', err);
                setSucursales([]);
                setSucursalSeleccionada('');
            }
        };

        cargarSucursales();
        return () => { cancelado = true; };
    }, [organizacionSeleccionada, token, esAdminSistema, user?.id_sucursal]);

    // El carrito cotiza precios y stock de la sucursal elegida: al cambiarla
    // queda inválido y se vacía.
    useEffect(() => {
        const clave = `${organizacionSeleccionada}|${sucursalSeleccionada}`;

        if (sucursalAnteriorRef.current === null) {
            sucursalAnteriorRef.current = clave;
            return;
        }

        if (sucursalAnteriorRef.current === clave) {
            return;
        }

        const cambioOrganizacion = sucursalAnteriorRef.current.split('|')[0] !== organizacionSeleccionada;
        sucursalAnteriorRef.current = clave;

        setCart([]);
        setSearchTerm('');
        setSearchResults([]);
        setShowDropdown(false);

        if (cambioOrganizacion) {
            setSelectedCliente({ id: '', nombre: 'Consumidor Final' });
            setClienteSearch('');
        }
    }, [organizacionSeleccionada, sucursalSeleccionada]);

    // ─── Búsqueda de productos (debounced) ────────────────────────
    useEffect(() => {
        if (!debouncedSearch || debouncedSearch.trim().length === 0) {
            setSearchResults([]);
            setShowDropdown(false);
            setSelectedIndex(-1);
            return;
        }

        let cancelled = false;

        const buscar = async () => {
            setIsSearching(true);
            try {
                const term = debouncedSearch.trim();
                // Contexto de venta: el backend cotiza precio y stock con esta
                // organización y sucursal.
                const contexto = new URLSearchParams();
                if (organizacionSeleccionada) contexto.append('id_organizacion', organizacionSeleccionada);
                if (sucursalSeleccionada) contexto.append('id_sucursal', sucursalSeleccionada);
                const contextoQuery = contexto.toString();
                const sufijoContexto = contextoQuery ? `&${contextoQuery}` : '';

                // Primero intentar búsqueda exacta por código de barras
                const { data: barcodeData } = await clienteAxios.get(`api/productos/buscar?codigo_barras=${encodeURIComponent(term)}${sufijoContexto}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });

                if (cancelled) return;

                if (barcodeData?.producto) {
                    // Validar stock antes de agregar
                    const prod = barcodeData.producto;
                    const stock = Number(prod.stock_sucursal ?? prod.stock_actual) ?? Number(prod.cantidad_unidad) ?? 0;
                    if (stock <= 0) {
                        toast.warning(`${prod.nombre} no tiene stock disponible`, { autoClose: 1500 });
                        setSearchTerm('');
                        setSearchResults([]);
                        setShowDropdown(false);
                        setIsSearching(false);
                        return;
                    }
                    // Coincidencia exacta: añadir directamente y limpiar
                    addProductoToCart(prod);
                    setSearchTerm('');
                    setSearchResults([]);
                    setShowDropdown(false);
                    setIsSearching(false);
                    return;
                }

                // Si no hay coincidencia exacta, buscar por nombre/código
                const { data: searchData } = await clienteAxios.get(`api/productos?search=${encodeURIComponent(term)}&precio_org=1${sufijoContexto}`, {
                    headers: { Authorization: `Bearer ${token}` },
                });

                if (cancelled) return;

                const results = searchData?.productos?.data || [];
                const activos = Array.isArray(results)
                    ? results.filter(p => Number(p.id_TipoEstado) === 1 && Number(p.stock_sucursal ?? p.stock_actual ?? p.cantidad_unidad ?? 0) > 0)
                    : [];
                setSearchResults(activos);
                setShowDropdown(activos.length > 0);
                setSelectedIndex(-1);
            } catch (err) {
                if (!cancelled) {
                    console.error('Error buscando productos:', err);
                    setSearchResults([]);
                    setShowDropdown(false);
                }
            } finally {
                if (!cancelled) setIsSearching(false);
            }
        };

        buscar();
        return () => { cancelled = true; };
    }, [debouncedSearch, organizacionSeleccionada, sucursalSeleccionada]); // eslint-disable-line react-hooks/exhaustive-deps

    // ─── Cerrar dropdown al hacer clic fuera ──────────────────────
    useEffect(() => {
        const handleClickOutside = (e) => {
            if (searchContainerRef.current && !searchContainerRef.current.contains(e.target)) {
                setShowDropdown(false);
            }
            if (clienteContainerRef.current && !clienteContainerRef.current.contains(e.target)) {
                setShowClienteDropdown(false);
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // ─── Buscar clientes ──────────────────────────────────────────
    const buscarClientes = useCallback(async (term = '') => {
        try {
            // En una cantina escolar compra un cliente, un alumno o su tutor;
            // nunca un proveedor.
            const params = new URLSearchParams({ all: '1', id_tipoestado: '1' });
            ['Cliente', 'Alumno', 'Tutor'].forEach((tipo) => params.append('tipos_persona[]', tipo));
            if (term) params.append('search', term);
            // Los clientes se buscan en la organización de venta elegida.
            if (esAdminSistema && organizacionSeleccionada) params.append('id_organizacion', organizacionSeleccionada);
            const { data } = await clienteAxios.get(`api/personas?${params.toString()}`, {
                headers: { Authorization: `Bearer ${token}` },
            });
            setClientes(data?.data || data || []);
        } catch (err) {
            console.error('Error buscando clientes:', err);
        }
    }, [token, esAdminSistema, organizacionSeleccionada]);

    // ─── Añadir producto al carrito ──
    const addProductoToCart = useCallback((producto) => {
        const precioVenta = Number(producto.precio_venta) || Number(producto.precio_compra) || 0;
        const stockDisponible = Number(producto.stock_sucursal ?? producto.stock_actual) ?? Number(producto.cantidad_unidad) ?? 0;

        setCart(prev => {
            const existingIdx = prev.findIndex(item => item.id_producto === producto.id);
            if (existingIdx >= 0) {
                const item = prev[existingIdx];
                if (item.cantidad >= stockDisponible) {
                    pendingToastRef.current = { type: 'warning', msg: `Stock máximo: ${stockDisponible} un. de ${producto.nombre}` };
                    return prev;
                }
                const updated = [...prev];
                const newItem = { ...item, cantidad: item.cantidad + 1 };
                newItem.subtotal = newItem.cantidad * newItem.precio_venta;
                updated[existingIdx] = newItem;
                pendingToastRef.current = { type: 'success', msg: `${producto.nombre} (${newItem.cantidad}/${stockDisponible})` };
                return updated;
            }
            if (stockDisponible <= 0) {
                pendingToastRef.current = { type: 'warning', msg: `${producto.nombre} no tiene stock disponible` };
                return prev;
            }
            pendingToastRef.current = { type: 'success', msg: `${producto.nombre} agregado` };
            return [...prev, {
                cartId: Date.now() + Math.random(),
                id_producto: producto.id,
                codigo_barras: producto.codigo_barras || '',
                nombre: producto.nombre,
                precio_venta: precioVenta,
                tipo_iva: producto.tipo_iva || '10',
                cantidad: 1,
                unidad_medida: producto.unidad_medida?.nombre || producto.unidad_medida || 'UN',
                subtotal: precioVenta,
                stockDisponible: stockDisponible,
            }];
        });
        // Forzar el useEffect siempre, incluso si cart no cambió
        setToastTick(t => t + 1);
    }, []);

    // ─── Mostrar toast (éxito o advertencia) una sola vez ──
    useEffect(() => {
        if (pendingToastRef.current && toastTick > 0) {
            const { type, msg } = pendingToastRef.current;
            pendingToastRef.current = null;
            if (type === 'success') {
                toast.success(msg, { autoClose: 800, hideProgressBar: true, position: 'bottom-right' });
            } else {
                toast.warning(msg, { autoClose: 1500, position: 'bottom-right' });
            }
        }
    }, [toastTick]); // eslint-disable-line react-hooks/exhaustive-deps

    // ─── Actualizar cantidad ──────────────────────────────────────
    const updateCantidad = (cartId, nuevaCantidad) => {
        const cant = Math.max(0, parseInt(nuevaCantidad, 10) || 0);
        if (cant === 0) {
            removeFromCart(cartId);
            return;
        }
        setCart(prev => prev.map(item => {
            if (item.cartId !== cartId) return item;
            // Validar contra el stock disponible
            const max = item.stockDisponible ?? 999999;
            if (cant > max) {
                toast.warning(`Stock máximo: ${max} unidades`, { autoClose: 1500, position: 'bottom-right' });
                return item; // No modificar
            }
            return { ...item, cantidad: cant, subtotal: cant * item.precio_venta };
        }));
    };

    // ─── Eliminar del carrito ─────────────────────────────────────
    const removeFromCart = (cartId) => {
        setCart(prev => prev.filter(item => item.cartId !== cartId));
    };

    // ─── Cancelar pedido ──────────────────────────────────────────
    const cancelarPedido = () => {
        if (cart.length === 0) return;
        setAlertaConfig({
            tipo: 'confirmacion',
            mensaje: '¿Estás seguro de que deseas cancelar el pedido actual? Se perderán todos los productos agregados.',
            onConfirm: 'cancelar',
        });
        setMostrarAlerta(true);
    };

    const confirmarCancelacion = () => {
        setCart([]);
        setSearchTerm('');
        setSearchResults([]);
        setShowDropdown(false);
        setPagoRecibido('');
        setVuelto(0);
        setVentaCompletada(false);
        toast.info('Pedido cancelado', { autoClose: 1000, hideProgressBar: true });
    };

    // ─── Volver a Efectivo tras finalizar la venta ────────────────
    // Cada venta nueva empieza en Efectivo: si la última fue con tarjeta/otro
    // medio, se restablece para que la caja quede lista para el próximo cliente.
    const resetFormaPagoAEfectivo = () => {
        const efectivo = formaPago.find(fp =>
            String(fp.nombre || fp.descripcion || '').trim().toLowerCase() === 'efectivo'
        ) || formaPago.find(fp => Number(fp.id) === 1);
        if (efectivo) {
            setSelectedFormaPago(String(efectivo.id));
        } else if (formaPago.length > 0) {
            setSelectedFormaPago(String(formaPago[0].id));
        }
    };

    // Reinicia la pantalla para la siguiente venta. Se llama al cerrar el modal
    // de comprobante (imprima o no) o si el backend no devolvió comprobante.
    const reiniciarVenta = () => {
        setCart([]);
        setVentaCompletada(false);
        setPagoRecibido('');
        setVuelto(0);
        setSearchTerm('');
        setSelectedCliente({ id: '', nombre: 'Consumidor Final' });
        setClienteSearch('');
        setCargarACuenta(false);
        setComprobanteDatos(null);
        setMostrarComprobante(false);
        resetFormaPagoAEfectivo();
        searchInputRef.current?.focus();
    };

    const cerrarComprobante = () => {
        reiniciarVenta();
    };

    // ─── Procesar pago ────────────────────────────────────────────
    const procesarPago = async () => {
        if (cart.length === 0) {
            toast.warning('No hay productos en el carrito');
            return;
        }
        if (cargarACuenta && !selectedCliente.id) {
            toast.warning('Seleccioná el alumno para cargar la venta a su cuenta.');
            return;
        }
        if (!cargarACuenta && pagoRecibidoNumero < total) {
            toast.warning('El pago recibido no puede ser menor al total');
            return;
        }
        if (!selectedTipoPago || !selectedFormaPago) {
            toast.warning('Selecciona un método de pago');
            return;
        }
        if (!organizacionSeleccionada) {
            toast.warning('Selecciona la organización de venta');
            return;
        }
        if (sucursales.length > 1 && !sucursalSeleccionada) {
            toast.warning('Selecciona la sucursal de venta');
            return;
        }
        if (esFactura) {
            if (!timbradoVigente) {
                toast.error('No hay timbrado vigente: no se puede emitir Factura.');
                return;
            }
            if (!selectedCliente.id) {
                toast.warning('Para Factura seleccioná el cliente (con RUC).');
                return;
            }
            if (!String(selectedCliente.documento || '').trim()) {
                toast.warning('El cliente de la Factura debe tener RUC o documento.');
                return;
            }
        }

        setIsProcessing(true);

        try {
            // Crear la venta de forma ATÓMICA: cabecera + detalles en una sola
            // llamada. El backend valida el stock y revierte todo si falla algo.
            const fechaActual = new Date().toISOString().slice(0, 19).replace('T', ' ');
            const transactionPayload = {
                descripcion: `Venta rápida - ${cart.length} producto(s)`,
                fecha: fechaActual,
                id_organizacion: organizacionSeleccionada || user?.id_organizacion || '',
                id_sucursal: sucursalSeleccionada || '',
                id_persona: selectedCliente.id || '',
                id_TipoComprobante: tipoComprobante || '',
                id_TipoPago: selectedTipoPago,
                id_FormaPago: selectedFormaPago,
                cargar_a_cuenta: cargarACuenta,
                monto_recibido: cargarACuenta ? 0 : pagoRecibidoNumero,
                vuelto: cargarACuenta ? 0 : vuelto,
                iva: iva,
                detalles: cart.map((item) => ({
                    codigo_barras: item.codigo_barras,
                    cantidad: item.cantidad,
                    precio_unitario: item.precio_venta,
                })),
            };

            const { data: ventaData } = await clienteAxios.post('api/ventas/pos', transactionPayload, {
                headers: { Authorization: `Bearer ${token}` },
            });

            const idTransaccion = ventaData?.venta?.id;
            if (!idTransaccion) throw new Error('No se recibió ID de transacción');

            // Éxito
            setUltimaVentaId(idTransaccion);
            setVentaCompletada(true);
            toast.success('¡Venta completada con éxito!', { autoClose: 1000 });

            // El backend ya guardó el snapshot del comprobante asociado a la venta
            // (para reimprimir siempre lo mismo). Lo usamos para la vista previa.
            const datosComprobante = ventaData?.venta?.comprobante?.datos || null;
            setComprobanteDatos(datosComprobante);

            if (datosComprobante) {
                // Pausar el reinicio hasta que el operador decida imprimir o no.
                setMostrarComprobante(true);
            } else {
                reiniciarVenta();
            }

        } catch (err) {
            console.error('Error al procesar la venta:', err);
            const mensaje = err.response?.data?.message
                || (err.response?.data?.errors ? Object.values(err.response.data.errors).flat().join(', ') : null)
                || 'Error al procesar la venta';
            toast.error(mensaje);
        } finally {
            setIsProcessing(false);
        }
    };

    // ─── Manejar teclas ───────────────────────────────────────────
    const handleKeyDown = (e) => {
        if (e.key === 'Escape') {
            setSearchTerm('');
            setSearchResults([]);
            setShowDropdown(false);
            setSelectedIndex(-1);
            searchInputRef.current?.focus();
            return;
        }

        if (!showDropdown || searchResults.length === 0) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(prev => Math.min(prev + 1, searchResults.length - 1));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(prev => Math.max(prev - 1, -1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (selectedIndex >= 0 && selectedIndex < searchResults.length) {
                selectProduct(searchResults[selectedIndex]);
            } else if (searchResults.length === 1) {
                selectProduct(searchResults[0]);
            }
        }
    };

    const selectProduct = (producto) => {
        const stock = Number(producto.stock_sucursal ?? producto.stock_actual) ?? Number(producto.cantidad_unidad) ?? 0;
        if (stock <= 0) {
            toast.warning(`${producto.nombre} no tiene stock disponible`, { autoClose: 1500 });
            return;
        }
        addProductoToCart(producto);
        setSearchTerm('');
        setSearchResults([]);
        setShowDropdown(false);
        setSelectedIndex(-1);
        searchInputRef.current?.focus();
    };

    // ─── Calcular vuelto ──────────────────────────────────────────
    useEffect(() => {
        setVuelto(Math.max(0, pagoRecibidoNumero - total));
    }, [pagoRecibidoNumero, total]);

    // ─── Seleccionar cliente ──────────────────────────────────────
    const selectCliente = (cliente) => {
        const tipoPersona = cliente.tipo_persona?.nombre || cliente.tipoPersona || '';
        setSelectedCliente({
            id: cliente.id,
            nombre: cliente.nombre,
            documento: cliente.documento || '',
            tipoPersona,
        });
        // Al alumno se le carga a cuenta por defecto; el operador puede desmarcar.
        setCargarACuenta(esTipoAlumno(tipoPersona));
        setClienteSearch(cliente.nombre);
        setShowClienteDropdown(false);
    };

    // ─── Alta rápida de cliente ───────────────────────────────────
    const abrirModalPersona = (datosIniciales = {}) => {
        setShowClienteDropdown(false);
        setPersonaInicialPOS(datosIniciales);
        setMostrarModalPersona(true);
    };

    // Si lo buscado es solo un número (C.I./RUC) se precarga como documento;
    // si no, como nombre.
    const abrirModalPersonaDesdeBusqueda = () => {
        const term = clienteSearch.trim();
        const esDocumento = /^[\d.\-\s]+$/.test(term);
        abrirModalPersona(term ? (esDocumento ? { documento: term } : { nombre: term }) : {});
    };

    const cerrarModalPersona = () => {
        setMostrarModalPersona(false);
        setPersonaInicialPOS({});
    };

    // Al crear la persona se selecciona de inmediato como cliente de la venta.
    const handlePersonaCreada = (persona) => {
        if (!persona?.id) return;
        selectCliente(persona);
    };

    // ─── Render ────────────────────────────────────────────────────
    return (
        <div className="flex flex-col lg:flex-row gap-4 w-full lg:h-[calc(100dvh_-_10rem)] lg:min-h-[550px]">
            {/* ═══════════════ PANEL IZQUIERDO: BÚSQUEDA + CARRITO ═══════════════ */}
            <div className="flex-1 flex flex-col min-h-0 min-w-0">
                {/* ── Organización y sucursal donde se vende ── */}
                <div className="flex-shrink-0 mb-2 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 shadow-sm">
                    <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <i className="fas fa-store h-3.5 w-3.5" aria-hidden="true" /> Sucursal de venta
                    </span>
                    <select
                        value={organizacionSeleccionada}
                        onChange={(e) => setOrganizacionSeleccionada(e.target.value)}
                        disabled={!esAdminSistema || isProcessing}
                        title="Organización"
                        className={`rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-semibold outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 ${esAdminSistema ? 'bg-white text-slate-700' : 'bg-slate-100 text-slate-600'}`}
                    >
                        <option value="">Organización…</option>
                        {organizaciones
                            .filter((organizacion) => esAdminSistema || String(organizacion.id) === String(user?.id_organizacion))
                            .map((organizacion) => (
                                <option key={organizacion.id} value={organizacion.id}>
                                    {organizacion.RazonSocial}
                                </option>
                            ))}
                    </select>
                    <select
                        value={sucursalSeleccionada}
                        onChange={(e) => setSucursalSeleccionada(e.target.value)}
                        disabled={!puedeElegirSucursal || sucursales.length <= 1 || isProcessing}
                        title={puedeElegirSucursal ? 'Sucursal' : 'Sucursal asignada'}
                        className={`rounded-lg border border-slate-300 px-2 py-1.5 text-sm font-semibold outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100 ${puedeElegirSucursal && sucursales.length > 1 ? 'bg-white text-slate-700' : 'bg-slate-100 text-slate-600'}`}
                    >
                        {sucursales.length === 0 && <option value="">Sin sucursales</option>}
                        {sucursales.map((sucursal) => (
                            <option key={sucursal.id} value={sucursal.id}>{sucursal.nombre}</option>
                        ))}
                    </select>

                    <span className="ml-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <i className="fas fa-file-invoice h-3.5 w-3.5" aria-hidden="true" /> Comprobante
                    </span>
                    <select
                        value={tipoComprobante}
                        onChange={(e) => setTipoComprobante(e.target.value)}
                        disabled={isProcessing}
                        title="Comprobante"
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm font-semibold text-slate-700 outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                    >
                        {comprobantes.map((tc) => (
                            <option
                                key={tc.id}
                                value={tc.id}
                                disabled={String(tc.nombre).trim().toLowerCase() === 'factura' && !timbradoVigente}
                            >
                                {tc.nombre}{String(tc.nombre).trim().toLowerCase() === 'factura' && !timbradoVigente ? ' (sin timbrado)' : ''}
                            </option>
                        ))}
                    </select>
                    {esFactura && !timbradoVigente && (
                        <span className="text-xs font-semibold text-red-600">Cargá un timbrado vigente</span>
                    )}
                </div>

                {/* ── Barra de búsqueda ── */}
                <div className="flex-shrink-0 mb-3" ref={searchContainerRef}>
                    <div className="relative">
                        <div className="flex items-center bg-white rounded-2xl shadow-lg border-2 border-blue-200 focus-within:border-blue-500 focus-within:ring-4 focus-within:ring-blue-100 transition-all duration-200">
                            <div className="pl-4 pr-2">
                                <IconSearch />
                            </div>
                            <input
                                ref={searchInputRef}
                                type="text"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                onKeyDown={handleKeyDown}
                                onFocus={() => { if (searchResults.length > 0) setShowDropdown(true); }}
                                placeholder="Escanear código o buscar producto por nombre..."
                                className="w-full py-4 pr-4 text-lg bg-transparent outline-none text-slate-700 placeholder-slate-400"
                                autoComplete="off"
                                disabled={isProcessing}
                            />
                            {isSearching && (
                                <div className="pr-4">
                                    <div className="animate-spin rounded-full h-5 w-5 border-2 border-blue-500 border-t-transparent" />
                                </div>
                            )}
                            <div className="pr-3 flex items-center gap-1 bg-blue-600 text-white rounded-r-2xl px-4 py-4">
                                <IconBarcode />
                                <span className="text-xs font-semibold hidden sm:inline">ESCÁNER</span>
                            </div>
                        </div>

                        {/* ── Dropdown de resultados ── */}
                        {showDropdown && searchResults.length > 0 && (
                            <div className="absolute z-50 left-0 right-0 mt-1 bg-white rounded-xl shadow-2xl border border-slate-200 max-h-72 overflow-y-auto">
                                {searchResults.slice(0, 15).map((prod, idx) => (
                                    <button
                                        key={prod.id}
                                        type="button"
                                        onClick={() => selectProduct(prod)}
                                        className={`w-full text-left px-4 py-3 flex items-center justify-between transition-colors duration-100 border-b border-slate-100 last:border-b-0 ${
                                            idx === selectedIndex ? 'bg-blue-50 border-l-4 border-l-blue-500' : 'hover:bg-slate-50'
                                        }`}
                                    >
                                        <div className="flex-1 min-w-0">
                                            <div className="font-semibold text-slate-800 truncate">{prod.nombre}</div>
                                            <div className="text-xs text-slate-500">
                                                Código: {prod.codigo_barras || '—'} | Stock: {formatearDecimalSinCeros(prod.stock_sucursal ?? prod.stock_actual ?? prod.cantidad_unidad ?? 'N/D')}
                                            </div>
                                        </div>
                                        <div className="ml-3 text-right flex-shrink-0">
                                            <div className="text-lg font-bold text-green-700">
                                                {formatearGuarani(prod.precio_venta || prod.precio_compra)}
                                            </div>
                                            <div className="text-xs text-slate-400">Gs.</div>
                                        </div>
                                    </button>
                                ))}
                                {searchResults.length > 15 && (
                                    <div className="text-center text-sm text-slate-500 py-2 bg-slate-50">
                                        +{searchResults.length - 15} resultados más — ajusta tu búsqueda
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                    <p className="hidden sm:block text-xs text-slate-400 mt-1.5 ml-2">
                        <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-slate-600 font-mono text-xs">Enter</kbd> agregar &nbsp;
                        <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-slate-600 font-mono text-xs">↑↓</kbd> navegar &nbsp;
                        <kbd className="px-1.5 py-0.5 bg-slate-200 rounded text-slate-600 font-mono text-xs">Esc</kbd> limpiar
                    </p>
                </div>

                {/* ── Tabla del carrito ── */}
                <div className="flex-1 bg-white rounded-2xl shadow-lg border border-slate-200 overflow-hidden flex flex-col">
                    <div className="px-5 py-3 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-white flex items-center justify-between">
                        <h2 className="font-bold text-slate-700 flex items-center gap-2">
                            <IconCart />
                            Productos ({cart.length})
                        </h2>
                        {cart.length > 0 && (
                            <span className="text-sm text-slate-500">{cart.reduce((acc, i) => acc + i.cantidad, 0)} unidades</span>
                        )}
                    </div>

                    <div className="flex-1 overflow-y-auto">
                        {cart.length === 0 ? (
                            <div className="flex flex-col items-center justify-center flex-1 text-slate-400 gap-3 py-12">
                                {/* <svg className="w-20 h-20 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 100 4 2 2 0 000-4zm-8 2a2 2 0 100 4 2 2 0 000-4z" />
                                </svg> */}
                                <span className="w-20 h-20 opacity-80" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <i className="fas fa-cart-shopping h-20 w-20 opacity-30 text-[5rem] text-center" aria-hidden="true" />
                                </span>
                                <p className="text-lg font-medium">No hay productos en el carrito</p>
                                <p className="text-sm">Escanea un código o busca un producto para comenzar</p>
                            </div>
                        ) : (
                            <>
                            <table className="hidden sm:table w-full">
                                <thead className="sticky top-0 bg-slate-50/95 backdrop-blur-sm">
                                    <tr className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                                        <th className="text-left px-2 sm:px-4 py-2.5">Producto</th>
                                        <th className="text-center px-1 sm:px-2 py-2.5 w-12 sm:w-20">Cant.</th>
                                        <th className="text-right px-1 sm:px-2 py-2.5 w-20 sm:w-28 hidden sm:table-cell">P. Unit.</th>
                                        <th className="text-right px-2 sm:px-4 py-2.5 w-20 sm:w-28">Subtotal</th>
                                        <th className="text-center px-1 sm:px-2 py-2.5 w-8 sm:w-12"></th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {cart.map((item) => (
                                        <tr key={item.cartId} className="hover:bg-blue-50/40 transition-colors group">
                                            <td className="px-2 sm:px-4 py-2.5">
                                                <div className="font-semibold text-slate-800 text-sm sm:text-base truncate max-w-[120px] sm:max-w-none">{item.nombre}</div>
                                                <div className="text-xs text-slate-400 truncate">{item.codigo_barras || 'S/Código'} — {item.unidad_medida}</div>
                                            </td>
                                            <td className="px-1 sm:px-2 py-2.5">
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={item.cantidad}
                                                    onChange={(e) => updateCantidad(item.cartId, e.target.value)}
                                                    className="w-10 sm:w-16 text-center px-1 sm:px-2 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none text-xs sm:text-sm font-semibold"
                                                    onClick={(e) => e.target.select()}
                                                />
                                            </td>
                                            <td className="px-1 sm:px-2 py-2.5 text-right text-xs sm:text-sm font-medium text-slate-600 hidden sm:table-cell">
                                                {formatearGuarani(item.precio_venta)}
                                            </td>
                                            <td className="px-2 sm:px-4 py-2.5 text-right font-bold text-slate-800 text-sm sm:text-base">
                                                {formatearGuarani(item.subtotal)}
                                            </td>
                                            <td className="px-1 sm:px-2 py-2.5 text-center">
                                                <button
                                                    onClick={() => removeFromCart(item.cartId)}
                                                    className="text-slate-300 hover:text-red-500 transition-colors p-1 rounded-lg hover:bg-red-50"
                                                    title="Quitar producto"
                                                >
                                                    <IconTrash />
                                                </button>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>

                            {/* ── Carrito en tarjetas para celular ── */}
                            <ul className="sm:hidden divide-y divide-slate-100">
                                {cart.map((item) => (
                                    <li key={item.cartId} className="p-3">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-slate-800 break-words">{item.nombre}</p>
                                                <p className="text-xs text-slate-400 break-words">
                                                    {item.codigo_barras || 'S/Código'} — {item.unidad_medida}
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => removeFromCart(item.cartId)}
                                                className="shrink-0 text-slate-300 hover:text-red-500 transition-colors p-1 rounded-lg hover:bg-red-50"
                                                title="Quitar producto"
                                                aria-label={`Quitar ${item.nombre}`}
                                            >
                                                <IconTrash />
                                            </button>
                                        </div>
                                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                                            <label className="flex items-center gap-1.5 text-xs text-slate-500">
                                                Cant.
                                                <input
                                                    type="number"
                                                    min="1"
                                                    value={item.cantidad}
                                                    onChange={(e) => updateCantidad(item.cartId, e.target.value)}
                                                    className="w-16 text-center px-2 py-1.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none text-sm font-semibold"
                                                    onClick={(e) => e.target.select()}
                                                />
                                            </label>
                                            <div className="text-xs text-slate-500">
                                                P. unit.{' '}
                                                <span className="font-semibold text-slate-700">
                                                    {formatearGuarani(item.precio_venta)}
                                                </span>
                                            </div>
                                            <div className="ml-auto text-right">
                                                <span className="block text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                                                    Subtotal
                                                </span>
                                                <span className="font-bold text-slate-800">
                                                    {formatearGuarani(item.subtotal)}
                                                </span>
                                            </div>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                            </>
                        )}
                    </div>
                </div>
            </div>

            {/* ═══════════════ PANEL DERECHO: RESUMEN + PAGO ═══════════════ */}
            <div data-panel="derecho" className="w-full lg:w-[30%] lg:min-w-[340px] lg:max-w-[460px] flex-shrink-0 flex flex-col gap-3 lg:overflow-y-auto">
                {/* ── Cliente ── */}
                <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-4" ref={clienteContainerRef}>
                    <div className="flex items-center justify-between mb-2">
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
                            <span className="flex items-center gap-1.5"><IconUser /> Cliente</span>
                        </label>
                        <button
                            type="button"
                            onClick={abrirModalPersonaDesdeBusqueda}
                            disabled={isProcessing}
                            title="Crear un cliente nuevo y seleccionarlo"
                            className="flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                            <i className="fas fa-user-plus text-[0.7rem]" aria-hidden="true" />
                            Agregar cliente
                        </button>
                    </div>
                    <div className="relative">
                        <input
                            type="text"
                            value={clienteSearch}
                            onChange={(e) => {
                                setClienteSearch(e.target.value);
                                setShowClienteDropdown(true);
                                buscarClientes(e.target.value);
                            }}
                            onFocus={() => { buscarClientes(); setShowClienteDropdown(true); }}
                            placeholder="Buscar cliente o alumno..."
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none bg-slate-50"
                        />
                        {selectedCliente.id && (
                            <button
                                onClick={() => {
                                    setSelectedCliente({ id: '', nombre: 'Consumidor Final' });
                                    setClienteSearch('');
                                    setCargarACuenta(false);
                                }}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-red-500"
                                title="Quitar cliente"
                            >
                                ×
                            </button>
                        )}
                        {showClienteDropdown && (
                            <div className="absolute z-50 left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 max-h-44 overflow-y-auto">
                                {clientes.slice(0, 10).map(c => (
                                    <button
                                        key={c.id}
                                        type="button"
                                        onClick={() => selectCliente(c)}
                                        className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 border-b border-slate-100 last:border-b-0 transition-colors"
                                    >
                                        <div className="font-medium text-slate-700">{c.nombre}</div>
                                        {c.documento && <div className="text-xs text-slate-400">Doc.: {c.documento}</div>}
                                    </button>
                                ))}
                                {clientes.length === 0 && (
                                    <div className="px-3 py-2 text-xs text-slate-500">
                                        {clienteSearch.trim()
                                            ? 'No se encontró ese cliente.'
                                            : 'No hay clientes cargados.'}
                                    </div>
                                )}
                                <button
                                    type="button"
                                    onClick={abrirModalPersonaDesdeBusqueda}
                                    className="w-full text-left px-3 py-2 text-sm font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border-t border-slate-100 transition-colors"
                                >
                                    <i className="fas fa-user-plus mr-2 text-[0.7rem]" aria-hidden="true" />
                                    Crear cliente o alumno{clienteSearch.trim() ? ` «${clienteSearch.trim()}»` : ' nuevo'}
                                </button>
                            </div>
                        )}
                    </div>
                    {selectedCliente.id ? (
                        <p className="text-xs text-green-600 mt-1 font-medium">
                            Cliente / Alumno: {selectedCliente.nombre}
                        </p>
                    ) : (
                        <p className="text-xs text-slate-400 mt-1">Consumidor Final</p>
                    )}
                </div>

                {/* ── Método de pago ── */}
                <div className="bg-white rounded-2xl shadow-lg border border-slate-200 p-4">
                    <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                        <span className="flex items-center gap-1.5"><IconCash /> Método de pago</span>
                    </label>
                    <div className="space-y-2">
                        <div className="flex items-center justify-between px-3 py-2 text-sm border border-slate-200 rounded-xl bg-slate-50 text-slate-600">
                            <span className="font-medium">Tipo de pago</span>
                            <span className="font-bold text-green-700">Contado</span>
                        </div>
                        <select
                            value={selectedFormaPago}
                            onChange={(e) => setSelectedFormaPago(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-300 focus:border-blue-400 outline-none bg-white"
                        >
                            {formaPago.map(fp => (
                                <option key={fp.id} value={fp.id}>{fp.nombre || fp.descripcion}</option>
                            ))}
                        </select>

                        {clienteEsAlumno && (
                            <label className="mt-2 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                                <input
                                    type="checkbox"
                                    checked={cargarACuenta}
                                    disabled={isProcessing}
                                    onChange={(e) => setCargarACuenta(e.target.checked)}
                                    className="mt-0.5"
                                />
                                <span>
                                    <span className="block font-semibold">Cargar a cuenta corriente</span>
                                    <span>
                                        {cargarACuenta
                                            ? `La venta quedará como deuda de ${selectedCliente.nombre}.`
                                            : 'Desmarcado: será una venta normal (cobrada ahora).'}
                                    </span>
                                </span>
                            </label>
                        )}
                    </div>
                </div>

                {/* ── Totales ── */}
                <div className="bg-gradient-to-br from-slate-800 to-slate-900 rounded-2xl shadow-xl p-5 text-white">
                    <div className="flex justify-between items-center mb-2 text-slate-300 text-sm">
                        <span>Total (IVA incluido)</span>
                        <span>{formatearGuarani(total)} Gs.</span>
                    </div>
                    <div className="flex justify-between items-center mb-1 text-slate-400 text-xs">
                        <span>IVA 10%</span>
                        <span>{formatearGuarani(iva)} Gs.</span>
                    </div>
                    <div className="border-t border-slate-600 my-3" />
                    <div className="flex justify-between items-center">
                        <span className="text-lg font-bold">A COBRAR</span>
                        <span className="text-2xl font-extrabold tracking-tight">{formatearGuarani(total)} Gs.</span>
                    </div>

                    {/* ── Pago recibido / vuelto ── */}
                    {cart.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-600 space-y-2">
                            <div className="flex items-center gap-2">
                                <span className="text-sm text-slate-300 whitespace-nowrap">Recibido:</span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={isEfectivo ? formatearMiles(pagoRecibido) : formatearMiles(total)}
                                    onChange={(e) => {
                                        // Limpiar todo lo que no sea dígito (puntos, comas, etc.)
                                        const raw = e.target.value.replace(/\D/g, '');
                                        setPagoRecibido(raw);
                                    }}
                                    placeholder="0"
                                    readOnly={Number(selectedFormaPago) !== 1} // Solo efectivo
                                    className="w-full px-3 py-2 text-right text-lg font-bold text-slate-900 bg-white rounded-xl outline-none focus:ring-2 focus:ring-green-400"
                                />
                            </div>
                            <div className={`flex justify-between items-center text-lg font-bold transition-colors ${vuelto > 0 ? 'text-green-400' : 'text-slate-400'}`}>
                                <span>Vuelto:</span>
                                <span>{formatearGuarani(vuelto)} Gs.</span>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Botones de acción ── */}
                <div className="flex gap-3">
                    <button
                        onClick={cancelarPedido}
                        disabled={cart.length === 0 || isProcessing}
                        className="flex-1 py-3.5 rounded-2xl font-bold text-sm uppercase tracking-wider border-2 border-red-300 text-red-600 hover:bg-red-50 active:bg-red-100 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={procesarPago}
                        disabled={cart.length === 0 || isProcessing || pagoInsuficiente}
                        className="flex-[2] py-3.5 rounded-2xl font-bold text-sm uppercase tracking-wider bg-gradient-to-r from-green-600 to-emerald-500 text-white shadow-lg hover:shadow-xl hover:from-green-500 hover:to-emerald-400 active:scale-[0.98] transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                    >
                        {isProcessing ? (
                            <>
                                <div className="animate-spin rounded-full h-5 w-5 border-2 border-white border-t-transparent" />
                                Procesando...
                            </>
                        ) : ventaCompletada ? (
                            '¡VENTA COMPLETADA! ✓'
                        ) : (
                            <>
                                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                                </svg>
                                COBRAR ({formatearGuarani(total)} Gs.)
                            </>
                        )}
                    </button>
                </div>

                {/* ── Mensaje de venta completada ── */}
                {ventaCompletada && (
                    <div className="bg-green-50 border border-green-200 rounded-2xl p-4 text-center animate-pulse">
                        <div className="text-3xl mb-1">✅</div>
                        <p className="text-green-700 font-bold">¡Venta exitosa!</p>
                        <p className="text-green-600 text-sm">Venta #{ultimaVentaId}</p>
                    </div>
                )}
            </div>

            {/* ═══════════════ COMPROBANTE DE VENTA ═══════════════ */}
            {mostrarComprobante && comprobanteDatos && (
                <ModalComprobante
                    datos={comprobanteDatos}
                    modo="cobro"
                    onClose={cerrarComprobante}
                />
            )}

            {/* ═══════════════ ALTA RÁPIDA DE CLIENTE ═══════════════ */}
            {mostrarModalPersona && (
                <ModalPersona
                    modo="crear"
                    persona={personaInicialPOS}
                    tipoPersonaPredeterminada="Cliente"
                    tiposPersonaPermitidos={['Cliente', 'Alumno', 'Tutor']}
                    idOrganizacionPredeterminada={organizacionSeleccionada}
                    refrescarPersonas={buscarClientes}
                    onCreada={handlePersonaCreada}
                    onClose={cerrarModalPersona}
                />
            )}

            {/* ═══════════════ ALERTA MODAL ═══════════════ */}
            {mostrarAlerta && (
                <AlertaModal
                    tipo={alertaConfig.tipo}
                    mensaje={alertaConfig.mensaje}
                    onClose={() => setMostrarAlerta(false)}
                    onConfirm={() => {
                        setMostrarAlerta(false);
                        if (alertaConfig.onConfirm === 'cancelar') confirmarCancelacion();
                    }}
                />
            )}
        </div>
    );
}
