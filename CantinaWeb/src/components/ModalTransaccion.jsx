import { useEffect, useRef, useState } from 'react';
import clienteAxios from "../config/axios";
import { toast } from "react-toastify";
import AlertaModal from "../components/AlertaModal";
import { formatearMiles, formatearGuarani, limpiarFormato } from '../helpers/HelpersNumeros';
import { formatDateToInput } from '../helpers/HelpersFechas';
import ModalTransaccionDetalle from './ModalTransaccionDetalle';
import ModalPersona from './ModalPersona';
import { obtenerTransaccionesDetalle } from '../helpers/HelpersTransacciones';
import { useAuth } from "../hooks/useAuth";

// Solo el alumno tiene cuenta corriente; un tutor o cliente es venta común.
const esTipoAlumno = (tipo) => (tipo || '').trim().toLowerCase() === 'alumno';

// Suma días a una fecha 'YYYY-MM-DD' (o a hoy si es null) y devuelve 'YYYY-MM-DD' local
function sumarDiasLocal(fecha, dias) {
    const base = fecha ? new Date(`${fecha}T00:00:00`) : new Date();
    base.setDate(base.getDate() + dias);
    const y = base.getFullYear();
    const m = String(base.getMonth() + 1).padStart(2, '0');
    const d = String(base.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

// Formatea un número de factura en formato 001-002-0000001 (3-3-7 dígitos).
// Se usa tanto para la vista como para guardar el valor con guiones (campo varchar).
function formatearNroFactura(valor) {
    const digitos = String(valor || '').replace(/\D/g, '');
    if (!digitos) return '';
    const partes = [];
    partes.push(digitos.slice(0, 3));
    if (digitos.length > 3) partes.push(digitos.slice(3, 6));
    if (digitos.length > 6) partes.push(digitos.slice(6, 13));
    return partes.join('-');
}

export default function ModalTransaccion({ onClose, modo, setModo, transaccion = {}, refrescarTransacciones, refrescarGastos, tipoTransaccion = '' }) {
    // Compra: solo proveedores. Venta: cliente, alumno o tutor. Ajuste: todos.
    const tiposPersonaPermitidos = tipoTransaccion === 'compra'
        ? ['Proveedor']
        : tipoTransaccion === 'venta'
            ? ['Cliente', 'Alumno', 'Tutor']
            : [];
    // En la compra el proveedor queda fijo; en la venta se puede elegir.
    const tipoPersonaPredeterminada = tipoTransaccion === 'compra'
        ? 'Proveedor'
        : tipoTransaccion === 'venta'
            ? 'Cliente'
            : undefined;

    // Modo solo lectura: deshabilita toda la edición (se usa para "Ver")
    const esSoloLectura = modo === 'ver';
    // Modo corrección: solo permite editar cabecera no contable (typos en factura, etc.)
    const esCorreccion = modo === 'corregir';
    // Campos bloqueados cuando no se debe modificar la operación (estado, pagos, montos)
    const esBloqueado = esSoloLectura || esCorreccion;

    //area de las transacciones
    const [form, setForm] = useState({
        descripcion: transaccion.descripcion || '',
        id_organizacion: transaccion.id_organizacion || '',
        id_sucursal: transaccion.id_sucursal || '',
        monto: transaccion.monto ?? 0,
        monto_recibido: transaccion.monto_recibido ?? 0,
        vuelto:transaccion.vuelto ?? 0,
        iva: transaccion.iva ?? 0,
        lote: transaccion.lote || '',
        nro_comprobante: transaccion.nro_comprobante || '',
        id_TipoPago: transaccion.id_TipoPago || '',
        id_FormaPago: transaccion.id_FormaPago || '',
        id_TipoEstado: transaccion.id_TipoEstado || '',
        id_MotivoAjuste: transaccion.id_MotivoAjuste || '',
        direccion: transaccion.direccion || 'entrada',
        id_TipoComprobante: transaccion.id_TipoComprobante || '',
        id_TipoMovimiento: tipoTransaccion === 'compra' ? 1 : tipoTransaccion === 'venta' ? 2 : 3,
        id_persona: transaccion.id_persona || '',
        UrevCalc: transaccion.UrevCalc || '',
        fecha: transaccion.fecha ? formatDateToInput(transaccion.fecha) : formatDateToInput(new Date())
    });

    //area de los cbos para las transacciones
    const [tipoPago, setTipoPago] = useState([]);
    const [tipoEstado, setTipoEstado] = useState([]);
    const [formaPago, setFormaPago] = useState([]);
    const [tipoComprobante, setTipoComprobante] = useState([]);
    // Catálogo de motivos de ajuste (solo se usa en ajustes)
    const [motivosAjuste, setMotivosAjuste] = useState([]);
    // Sucursales de la organización (solo se despliega el combo si hay >1)
    const [sucursales, setSucursales] = useState([]);

    // Cuotas para ventas a crédito/cuotas
    const [cuotasConfig, setCuotasConfig] = useState({
        numeroCuotas: 1,
        fechaPrimeraCuota: sumarDiasLocal(null, 30),
    });
    const [cuotas, setCuotas] = useState([]);

    // Cuotas ya guardadas en la BD: al reabrir una transacción a crédito/cuotas
    // se muestran tal cual (no se vuelven a generar desde el total).
    const planCargadoDesdeBDRef = useRef(false);
    const planCargaIntentadaRef = useRef(false);

    // Determina si la transacción (compra o venta) es a crédito/cuotas según el tipo de pago seleccionado
    const tipoPagoSeleccionado = tipoPago.find(tp => String(tp.id) === String(form.id_TipoPago));
    const esCreditoOCuotas = tipoPagoSeleccionado
        && ['crédito', 'credito', 'cuotas'].includes(String(tipoPagoSeleccionado.nombre || '').trim().toLowerCase());

    // Determina si la forma de pago es Efectivo (solo ahí aplican monto recibido y vuelto)
    const formaPagoSeleccionada = formaPago.find(fp => String(fp.id) === String(form.id_FormaPago));
    const esEfectivo = tipoTransaccion === 'venta'
        && formaPagoSeleccionada
        && String(formaPagoSeleccionada.nombre || '').trim().toLowerCase() === 'efectivo';

    // Determina si el tipo de comprobante seleccionado es una Factura, para
    // formatear el número de comprobante con guiones (001-002-0000001).
    // En ventas el número de comprobante lo asigna el sistema al finalizar:
    // no se carga a mano (solo compras lo piden, porque es el del proveedor).
    const esVenta = tipoTransaccion === 'venta';
    const tipoComprobanteSeleccionado = tipoComprobante.find(tc => String(tc.id) === String(form.id_TipoComprobante));
    const esFactura = ['factura'].includes(String(tipoComprobanteSeleccionado?.nombre || '').trim().toLowerCase());

    // Ajustes: la dirección del stock se guarda en `form.direccion` (entrada|salida)
    // y se persiste en `transacciones.direccion`.
    const esAjuste = tipoTransaccion === 'ajuste';

    //para personas
    const [personas, setPersonas] = useState([]);
    const [personaSeleccionada, setPersonaSeleccionada] = useState({
        id: transaccion.id_persona || '',
        nombre: transaccion.persona?.nombre || '',
        tipoPersona: transaccion.persona?.tipo_persona?.nombre || '',
    });
    // Venta cargada a la cuenta corriente del alumno.
    const [cargarACuenta, setCargarACuenta] = useState(
        Boolean(transaccion.cuenta_cargo || transaccion.cuentaCargo)
    );
    const [busquedaPersona, setBusquedaPersona] = useState(transaccion.persona?.nombre || '');
    // Alta rápida de la persona desde el mismo formulario (proveedor/cliente).
    const [mostrarModalPersona, setMostrarModalPersona] = useState(false);
    const [personaInicialTransaccion, setPersonaInicialTransaccion] = useState({});
    const [mostrarSugerencias, setMostrarSugerencias] = useState(false);
    const comboPersonaRef = useRef(null);

    //area del detalle
    const [transaccionDetalle, settransaccionDetalle] = useState([]);
    const [transaccionDetalleSeleccionado, setTransaccionDetalleSeleccionado] = useState({});


    //errores
    const [errores, setErrores] = useState({});
    const [isSaving, setIsSaving] = useState(false);
    // Estado para el modo de la cabecera (puedes seguir usando 'modo' prop)
    // Estado para el modo del detalle
    const [modalModeDetalle, setModalModeDetalle] = useState('crear');


    //paginacion del detalle
    const [paginaActual, setPaginaActual] = useState(1);
    const [totalPaginas, setTotalPaginas] = useState(1);

    //session total del detalle
    const [totalRegistros, setTotalRegistros] = useState(0);
    const [subTotal, setSubTotal] = useState(0);

    //buscador para el detalle
    const [searchTerm, setSearchTerm] = useState('');

    //apertura del modal del detalle
    const [isModalOpen, setModalOpen] = useState(false);

    //organizacion seleccionada
    const [organizacionSeleccionada, setorganizacionSeleccionada] = useState(transaccion.id_organizacion || '');
    const [organizaciones, setOrganizacion] = useState([]);
    const { user } = useAuth({ middleware: 'auth' });
    const esAdminSistema = Number(user?.rol_id) === 1;
    // El Administrador de Organización (rol 3) elige la sucursal dentro de la suya.
    // Un vendedor (rol 2) no elige: opera en la sucursal que le corresponde.
    const esAdminOrganizacion = Number(user?.rol_id) === 3;
    const puedeElegirSucursal = esAdminSistema || esAdminOrganizacion;

    // El Administrador de Sistema puede operar en cualquier organización; el
    // resto queda fijo en la suya. Se autoselecciona la organización del usuario
    // UNA sola vez al crear para dejar el formulario listo, sin pisar la
    // selección manual que haga el Administrador de Sistema.
    const organizacionPredeterminadaRef = useRef(false);
    useEffect(() => {
        if (organizacionPredeterminadaRef.current) {
            return;
        }

        const idOrg = user?.id_organizacion ? String(user.id_organizacion) : '';

        if (transaccion?.id_organizacion || !idOrg) {
            return;
        }

        organizacionPredeterminadaRef.current = true;
        setorganizacionSeleccionada(idOrg);
        setForm(prev => ({ ...prev, id_organizacion: idOrg }));
    }, [user, transaccion]);

    //Esta parte es de las alertas
    const [mostrarAlertaModal, setMostrarAlertaModal] = useState(false);
    const [tipoAlertaModal, setTipoAlertaModal] = useState('informativo');
    const [mensajeAlertaModal, setMensajeAlertaModal] = useState('');
    const [accionConfirmadaModal, setAccionConfirmadaModal] = useState(null);
    const [transaccionAEliminar, setTransaccionAEliminar] = useState(null);

    const fechaRef = useRef(null);
    // Snapshot del id original al abrir el modal: si no existía, es una transacción NUEVA.
    // Sirve para saber que, al cancelar, la cabecera auto-guardada (necesaria para cargar
    // detalles) debe anularse y no quedar en estado 'Activo' sin forma de cambiarla.
    const idOriginalRef = useRef(transaccion.id || null);
    const esTransaccionNueva = !idOriginalRef.current;
    // Enfocar el campo de fecha al abrir el modal
    useEffect(() => {
        if (fechaRef.current) {
            fechaRef.current.focus();
        }
    }, []);

    // Cuando la organización elegida tiene más de una sucursal, es obligatorio
    // seleccionar una. Si se deja vacío el backend caía a la sucursal del usuario,
    // que puede pertenecer a otra organización.
    const validarSucursal = () => {
        if (organizacionSeleccionada && sucursales.length > 1 && !form.id_sucursal) {
            setErrores(prev => ({ ...prev, id_sucursal: ['Debe seleccionar una sucursal.'] }));
            return false;
        }
        return true;
    };

    // Función única para crear/actualizar transacción
    const guardarTransaccion = async (modo, opciones = {}) => {
        const { finalizar = false, incluirCuotas = false } = opciones;
        if (!validarSucursal()) {
            return { success: false, message: 'Debe seleccionar una sucursal.' };
        }
        if (esVenta && finalizar && !form.id_TipoComprobante) {
            setErrores(prev => ({ ...prev, id_TipoComprobante: ['Seleccione Factura o Ticket para finalizar la venta.'] }));
            return { success: false, message: 'Seleccione Factura o Ticket para finalizar la venta.' };
        }
        try {
            const formData = new FormData();
            Object.entries(form).forEach(([key, value]) => {
                // En ventas el número es automático: no se envía.
                if (key === 'nro_comprobante' && esVenta) {
                    return;
                }
                formData.append(key, value);
            });
            if (finalizar) {
                formData.append('finalizar', '1');
            }
            if (esVenta) {
                formData.append('cargar_a_cuenta', cargarACuenta ? '1' : '0');
            }
            if (incluirCuotas && cuotas.length > 0) {
                formData.append('cuotas', JSON.stringify(cuotas));
            }
            let idTransaccion = transaccion.id || null;
            // Alta inicial: el documento nace "parqueado" (estado Activo) y el kardex
            // NO se mueve todavía. El stock se aplica recién al finalizar (posteo).
            const esAlta = modo === 'crear' && !idTransaccion;
            if (esAlta) {
                const creada = await clienteAxios.post('api/creartransaccion', formData, {
                    headers: { Authorization: `Bearer ${token}` }
                });
                if (creada.data && creada.data.id) {
                    idTransaccion = creada.data.id;
                    transaccion.id = idTransaccion;
                }
            }
            // Actualización / posteo. Si se pidió finalizar hay que asegurar el update
            // incluso cuando la transacción se acaba de crear (sin detalles previos).
            if (idTransaccion && (!esAlta || finalizar)) {
                await clienteAxios.post(`api/update_transaccion/${idTransaccion}`, formData, {
                    headers: {
                        Authorization: `Bearer ${token}`,
                        'X-HTTP-Method-Override': 'PUT'
                    }
                });
            }
            return { success: true, id: idTransaccion };
        } catch (error) {
            const mensaje = error.response?.data?.message || 'Error al guardar la transaccion en la base de datos.';
            if (error.response && error.response.status === 422) {
                setErrores(error.response.data.errors || { general: [mensaje] });
            } else {
                setErrores({ general: [mensaje] });
            }
            return { success: false, message: mensaje };
        }
    };

    //cierre del modal
    const closeModal = () => {
        setModalOpen(false);
    };

    // Función para manejar el cambio de página
    const handlePageChange = (newPage) => {
        if (newPage > 0 && newPage <= totalPaginas) {
            setPaginaActual(newPage); // Actualizar la página actual
        }
    };

    const token = localStorage.getItem('CANTINAWEB_AUTH_TOKEN');
    const personaEsAlumno = esTipoAlumno(personaSeleccionada.tipoPersona);
    const etiquetaPersona = tipoTransaccion === 'compra'
        ? 'Proveedor'
        : tipoTransaccion === 'venta'
            ? 'Cliente'
            : 'Cliente / Proveedor';


    // Efecto para cargar personas basado en la búsqueda
    useEffect(() => {
        if (!mostrarSugerencias) {
            return undefined;
        }

        const fetchPersonas = async () => {
            const term = (busquedaPersona || '').trim();

            try {
                const params = new URLSearchParams({ all: '1' });

                if (term) {
                    params.append('search', term);
                }

                if (tiposPersonaPermitidos.length > 0) {
                    tiposPersonaPermitidos.forEach((tipo) => params.append('tipos_persona[]', tipo));
                }

                // El Administrador de Sistema acota a la organización elegida.
                if (esAdminSistema && organizacionSeleccionada) {
                    params.append('id_organizacion', organizacionSeleccionada);
                }
                //en el combo muestro solo los activos, por eso el filtro de estado 1=activo
                params.append('id_tipoestado', '1');
                

                const { data } = await clienteAxios.get(`api/personas?${params.toString()}`, {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                });

                const lista = data?.data || data || [];
                setPersonas(Array.isArray(lista) ? lista : []);
            } catch (error) {
                console.error("Error al buscar personas", error);
                setPersonas([]);
            }
        };

        const delayDebounceFn = setTimeout(() => {
            fetchPersonas();
        }, 300); // Debounce de 300ms

        return () => clearTimeout(delayDebounceFn);
    }, [busquedaPersona, mostrarSugerencias, tipoTransaccion, token, esAdminSistema, organizacionSeleccionada]);

    useEffect(() => {
        const handleClickOutside = (event) => {
            if (comboPersonaRef.current && !comboPersonaRef.current.contains(event.target)) {
                setMostrarSugerencias(false);
            }
        };

        document.addEventListener('mousedown', handleClickOutside);

        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // Efecto para actualizar persona cuando se edita
    useEffect(() => {
        if (modo === 'editar' && transaccion.persona) {
            setPersonaSeleccionada({
                id: transaccion.id_persona ?? transaccion.id_Persona,
                nombre: transaccion.persona.nombre,
                tipoPersona: transaccion.persona?.tipo_persona?.nombre || '',
            });
            setBusquedaPersona(transaccion.persona.nombre);
            setCargarACuenta(Boolean(transaccion.cuenta_cargo || transaccion.cuentaCargo));
        }
    }, [transaccion, modo]);

    // Función para seleccionar una persona
    const seleccionarPersona = (persona) => {
        const tipoPersona = persona.tipo_persona?.nombre || persona.tipoPersona || '';

        setPersonaSeleccionada({
            id: persona.id,
            nombre: persona.nombre,
            tipoPersona,
        });
        // Al alumno se le carga a cuenta por defecto; el operador puede desmarcar.
        setCargarACuenta(esVenta && esTipoAlumno(tipoPersona));
        setBusquedaPersona(persona.nombre);
        setMostrarSugerencias(false);

        // Actualizar el form con el id de la persona (minúsculas)
        setForm(prev => ({
            ...prev,
            id_persona: persona.id
        }));
    };

    // Función para limpiar selección
    const limpiarPersona = () => {
        setPersonaSeleccionada({ id: '', nombre: '', tipoPersona: '' });
        setCargarACuenta(false);
        setBusquedaPersona('');
        setPersonas([]);
        setMostrarSugerencias(false);

        setForm(prev => ({
            ...prev,
            id_persona: ''
        }));
    };

    const abrirComboPersona = () => {
        setBusquedaPersona('');
        setMostrarSugerencias(true);
    };

    // Si lo buscado es solo un número (C.I./RUC) se precarga como documento;
    // si no, como nombre.
    const abrirModalPersonaDesdeBusqueda = () => {
        const term = (busquedaPersona || '').trim();
        const esDocumento = /^[\d.\-\s]+$/.test(term);

        setMostrarSugerencias(false);
        setPersonaInicialTransaccion(term ? (esDocumento ? { documento: term } : { nombre: term }) : {});
        setMostrarModalPersona(true);
    };

    const cerrarModalPersona = () => {
        setMostrarModalPersona(false);
        setPersonaInicialTransaccion({});
    };

    // Al crear la persona se selecciona de inmediato en la transacción.
    const handlePersonaCreada = (persona) => {
        if (persona?.id) {
            seleccionarPersona(persona);
        }
        setMostrarModalPersona(false);
        setPersonaInicialTransaccion({});
    };

    //funcion para obtener las transacciones detalle
    //Tipo de movimientos 1=compra 2=venta 3=ajustes
    const fetchTansaccionDetalle = async (page = 1, search = '', id_transaccion = transaccion.id) => {
        try {
            const transaccionDetalle = await obtenerTransaccionesDetalle(page, search, id_transaccion);
            const detalles = transaccionDetalle.transaccionesDetalle.data || [];
            settransaccionDetalle(detalles);
            setTotalPaginas(transaccionDetalle.transaccionesDetalle.last_page);
            setTotalRegistros(transaccionDetalle.transaccionesDetalle.total);
            setPaginaActual(transaccionDetalle.transaccionesDetalle.current_page);
            const subtotalLocal = detalles.reduce((acc, item) => acc + Number(item?.subtotal || 0), 0);
            const subtotalCalculado = Number(transaccionDetalle.subtotal ?? transaccionDetalle.transaccionesDetalle?.subtotal ?? subtotalLocal);
            setSubTotal(subtotalCalculado);
            setForm(prev => ({
                ...prev,
                monto: subtotalCalculado
            }));
        } catch (error) {
            console.error('Error al cargar los detalles:', error);
        }
    };

    //llamo con la pagina para obtener la lista 
    useEffect(() => {
        fetchTansaccionDetalle(paginaActual, searchTerm, transaccion.id);
    }, [paginaActual, searchTerm, transaccion.id]);

    useEffect(() => {
        const totalDetalles = (transaccionDetalle || []).reduce((acc, item) => acc + Number(item?.subtotal || 0), 0);
        setSubTotal(totalDetalles);
        setForm(prev => ({
            ...prev,
            monto: totalDetalles
        }));
    }, [transaccionDetalle]);

    // Calcular vuelto e IVA automáticamente cuando cambia el monto o el monto recibido
    useEffect(() => {
        const monto = Number(form.monto) || 0;
        const montoRecibido = Number(form.monto_recibido) || 0;

        // Vuelto: diferencia entre lo recibido y el total (nunca negativo).
        // Solo aplica si hay un monto definido (evita vuelto = montoRecibido con monto 0).
        const vueltoCalculado = monto > 0 && montoRecibido > monto ? montoRecibido - monto : 0;

        // IVA: 10% sobre la base imponible (monto / 11 = IVA incluido paraguayo)
        const ivaCalculado = Math.round(monto / 11);

        setForm(prev => {
            // Solo actualizar si hay cambio real para evitar renders innecesarios
            if (prev.vuelto === vueltoCalculado && prev.iva === ivaCalculado) {
                return prev;
            }
            return { ...prev, vuelto: vueltoCalculado, iva: ivaCalculado };
        });
    }, [form.monto, form.monto_recibido]);

    // ── Alineación con Venta Rápida (monto_recibido) ──
    // En EFECTIVO el cajero carga cuánto le dieron (puede ser > total → genera vuelto).
    // Con tarjeta/otra forma de pago al contado se cobra el total EXACTO: monto_recibido
    // se iguala automáticamente al monto y no hay vuelto (igual que en VentasRapidas,
    // donde para no-efectivo se envía monto_recibido = total). En crédito/cuotas aún no
    // se cobra nada → monto_recibido y vuelto quedan en 0.
    useEffect(() => {
        if (tipoTransaccion !== 'venta' || !form.id_FormaPago) {
            return;
        }

        if (!esEfectivo && !esCreditoOCuotas) {
            // Tarjeta / transferencia / cheque (pago al contado): se recibe el total.
            const monto = Number(form.monto) || 0;
            setForm(prev => {
                if (Number(prev.monto_recibido) === monto && Number(prev.vuelto) === 0) {
                    return prev;
                }
                return { ...prev, monto_recibido: monto, vuelto: 0 };
            });
            return;
        }

        // Crédito / cuotas: todavía no hay cobro (aunque la forma de pago sea efectivo).
        setForm(prev => {
            if (Number(prev.monto_recibido) === 0 && Number(prev.vuelto) === 0) {
                return prev;
            }
            return { ...prev, monto_recibido: 0, vuelto: 0 };
        });
    }, [esEfectivo, esCreditoOCuotas, tipoTransaccion, form.id_FormaPago, form.monto]);

    // Generar el plan de cuotas cuando cambia la configuración o el monto
    useEffect(() => {
        if (!esCreditoOCuotas) {
            setCuotas([]);
            return;
        }

        // Si se reabrieron cuotas ya guardadas, no regenerar el plan.
        if (planCargadoDesdeBDRef.current) {
            return;
        }

        const montoTotal = Math.round(Number(form.monto) || 0);
        const n = Math.max(1, parseInt(cuotasConfig.numeroCuotas, 10) || 1);
        const fechaInicio = cuotasConfig.fechaPrimeraCuota;

        if (montoTotal <= 0 || !fechaInicio) {
            setCuotas([]);
            return;
        }

        const montoCuota = Math.floor(montoTotal / n);
        let acumulado = 0;
        const lista = [];
        for (let i = 0; i < n; i++) {
            const monto = (i === n - 1) ? (montoTotal - acumulado) : montoCuota;
            acumulado += monto;
            lista.push({
                numero: i + 1,
                monto,
                fecha_vencimiento: sumarDiasLocal(fechaInicio, i * 30),
            });
        }
        setCuotas(lista);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [esCreditoOCuotas, cuotasConfig, form.monto]);

    // Al reabrir una transacción existente a crédito/cuotas, mostrar las cuotas
    // guardadas en la BD en lugar de regenerar una sola cuota por el total.
    useEffect(() => {
        if (!esCreditoOCuotas || planCargaIntentadaRef.current) {
            return;
        }
        planCargaIntentadaRef.current = true;

        const guardadas = Array.isArray(transaccion?.cuotas) ? transaccion.cuotas : [];
        if (guardadas.length > 0) {
            planCargadoDesdeBDRef.current = true;
            setCuotas(guardadas.map((c, i) => ({
                numero: Number(c?.numero) || (i + 1),
                monto: Math.round(Number(c?.monto) || 0),
                fecha_vencimiento: String(c?.fecha_vencimiento || '').slice(0, 10),
                id_TipoEstado: c?.id_TipoEstado ?? null,
                fecha_pago: c?.fecha_pago || null,
            })));
            setCuotasConfig(prev => ({
                numeroCuotas: guardadas.length,
                fechaPrimeraCuota: String(guardadas[0]?.fecha_vencimiento || '').slice(0, 10) || prev.fechaPrimeraCuota,
            }));
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [esCreditoOCuotas]);

    // Actualiza un campo de una cuota específica
    const actualizarCuota = (index, campo, valor) => {
        setCuotas(prev => prev.map((c, i) => {
            if (i !== index) return c;
            return { ...c, [campo]: campo === 'monto' ? (Number(valor) || 0) : valor };
        }));
    };

    // Actualizar el estado del formulario cuando cambie la transaccion
    useEffect(() => {
        if (modo === 'editar') {
            setForm({
                id_organizacion: transaccion.id_organizacion || '',
                id_sucursal: transaccion.id_sucursal || '',
                descripcion: transaccion.descripcion || '',
                monto: transaccion.monto ?? 0,
                monto_recibido: transaccion.monto_recibido ?? 0,
                vuelto:transaccion.vuelto ?? 0,
                iva: transaccion.iva ?? 0,
                id_TipoEstado: transaccion.id_TipoEstado || '',
                id_MotivoAjuste: transaccion.id_MotivoAjuste || '',
                direccion: transaccion.direccion || 'entrada',
                id_TipoPago: transaccion.id_TipoPago || '',
                id_FormaPago: transaccion.id_FormaPago || '',
                id_TipoComprobante: transaccion.id_TipoComprobante || '',
                id_persona: transaccion.id_persona || '',
                nro_comprobante: transaccion.nro_comprobante || '',
                lote: transaccion.lote || '',
                UrevCalc: transaccion.UrevCalc || '',
                id_TipoMovimiento: tipoTransaccion === 'compra' ? 1 : tipoTransaccion === 'venta' ? 2 : 3,
                fecha: transaccion.fecha ? formatDateToInput(transaccion.fecha) : formatDateToInput(new Date())
            });


        }
    }, [transaccion, modo]); // Dependencia en 'transaccion' y 'modo'



    // Cargar datos iniciales en paralelo desde la API
    useEffect(() => {
        const fetchInitialData = async () => {
            try {
                const tipoEstadoUrl = tipoTransaccion === 'compra'
                    ? 'api/tipo_estado?filtro=compra'   // compra: Activo/Inactivo/Finalizado
                    : tipoTransaccion === 'venta'
                        ? 'api/tipo_estado?filtro=venta' // venta: Activo/Inactivo/Finalizado
                        : 'api/tipo_estado';              // ajuste: todos los estados

                const [tpRes, fpRes, teRes, tcRes, orgRes, maRes] = await Promise.all([
                    clienteAxios.get('api/tipo_pago', { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get('api/forma_pago', { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get(tipoEstadoUrl, { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get('api/tipo_comprobante', { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get('api/organizacion?all=true', { headers: { Authorization: `Bearer ${token}` } }),
                    clienteAxios.get('api/motivo_ajustes', { headers: { Authorization: `Bearer ${token}` } }),
                ]);
                setTipoPago(tpRes.data);
                setFormaPago(fpRes.data);
                setTipoEstado(teRes.data);
                setOrganizacion(orgRes.data);
                setMotivosAjuste(maRes.data);

                // En compras el tipo de comprobante es SIEMPRE Factura: se filtra
                // la lista a solo Factura y queda predefinida (y bloqueada) en el combo.
                let tiposComprobante = tcRes.data;
                if (tipoTransaccion === 'compra') {
                    const factura = (tiposComprobante || []).find(tc =>
                        String(tc.nombre || '').trim().toLowerCase() === 'factura'
                    );
                    if (factura) {
                        tiposComprobante = [factura];
                        setForm(prev => ({ ...prev, id_TipoComprobante: String(factura.id) }));
                    }
                }

                // En ventas se emite Factura o Ticket. Las Notas de Crédito las genera
                // el sistema al anular una factura (no se cargan a mano) y la Boleta
                // no es un comprobante que use la organización.
                if (tipoTransaccion === 'venta') {
                    const permitidosVenta = ['factura', 'ticket'];
                    tiposComprobante = (tiposComprobante || []).filter(tc =>
                        permitidosVenta.includes(String(tc.nombre || '').trim().toLowerCase())
                    );
                }
                setTipoComprobante(tiposComprobante);

                // El ajuste usa `direccion` (no el estado) para la entrada/salida, así
                // que el borrador queda en Activo(1) y no necesita estado inicial.
                if (!esAjuste && teRes.data?.length && !form.id_TipoEstado) {
                    setForm(prev => ({ ...prev, id_TipoEstado: String(teRes.data[0].id) }));
                }
            } catch (error) {
                console.error("Error al cargar los datos iniciales", error);
            }
        };

        fetchInitialData();
    }, []);


    // Sucursales: se recargan según la organización elegida en el combo.
    // Antes se pedían una sola vez al abrir el modal (sin id_organizacion, el
    // backend devolvía las del usuario logueado) y quedaban fijas aunque se
    // cambiara de organización.
    useEffect(() => {
        let cancelado = false;

        const cargarSucursales = async () => {
            if (!organizacionSeleccionada) {
                setSucursales([]);
                setForm(prev => (prev.id_sucursal ? { ...prev, id_sucursal: '' } : prev));
                return;
            }

            try {
                const { data } = await clienteAxios.get('api/sucursales', {
                    params: { id_organizacion: organizacionSeleccionada },
                    headers: { Authorization: `Bearer ${token}` }
                });
                if (cancelado) return;

                const listaSucursales = Array.isArray(data) ? data : [];
                setSucursales(listaSucursales);

                setForm(prev => {
                    // Se conserva la sucursal si pertenece a la organización elegida.
                    if (prev.id_sucursal && listaSucursales.some(s => String(s.id) === String(prev.id_sucursal))) {
                        return prev;
                    }
                    if (listaSucursales.length === 0) {
                        return { ...prev, id_sucursal: '' };
                    }
                    // Un usuario no admin con sucursal asignada solo puede operar en la suya.
                    const sucursalUsuario = !esAdminSistema && user?.id_sucursal ? String(user.id_sucursal) : '';
                    if (sucursalUsuario && listaSucursales.some(s => String(s.id) === sucursalUsuario)) {
                        return { ...prev, id_sucursal: sucursalUsuario };
                    }
                    // Con una sola sucursal se usa automáticamente; con varias,
                    // se elige por defecto la principal.
                    const principal = listaSucursales.find(s => s.es_principal) ?? listaSucursales[0];
                    return { ...prev, id_sucursal: String(principal.id) };
                });
            } catch (error) {
                if (cancelado) return;
                console.error('Error al cargar las sucursales', error);
                setSucursales([]);
            }
        };

        cargarSucursales();

        return () => { cancelado = true; };
    }, [organizacionSeleccionada, token, esAdminSistema, user?.id_sucursal]);


    // Validación: el monto recibido (y el vuelto) solo aplica cuando la venta se paga en EFECTIVO.
    const validarMontoRecibido = () => {
        if (tipoTransaccion === 'venta' && esEfectivo && !esCreditoOCuotas) {
            const monto = Number(form.monto) || 0;
            const montoRecibido = Number(form.monto_recibido) || 0;
            if (montoRecibido <= 0) {
                setErrores({ monto_recibido: ['Debe cargar el monto recibido en efectivo.'] });
                return false;
            }
            if (montoRecibido < monto) {
                setErrores({ monto_recibido: ['El monto recibido no puede ser menor al monto total.'] });
                return false;
            }
        }
        return true;
    };

    // Guarda SOLO los campos de cabecera no contables (corrección de typos)
    const guardarCorreccion = async () => {
        if (isSaving || !transaccion.id) {
            return;
        }

        setIsSaving(true);
        setErrores({});
        try {
            const response = await clienteAxios.post(`api/transacciones/${transaccion.id}/corregir`, {
                descripcion: form.descripcion || null,
                fecha: form.fecha,
                nro_comprobante: form.nro_comprobante || null,
                id_TipoComprobante: form.id_TipoComprobante || null,
                id_persona: form.id_persona || null,
            }, {
                headers: { Authorization: `Bearer ${token}` }
            });

            toast.success(response.data?.message || 'Corrección guardada correctamente.');
            if (refrescarTransacciones !== null && typeof refrescarTransacciones === 'function') {
                refrescarTransacciones();
            }
            onClose();
        } catch (error) {
            if (error.response?.status === 422) {
                setErrores(error.response.data.errors || {});
            }
            toast.error(error.response?.data?.message || 'Error al corregir la transacción.');
        } finally {
            setIsSaving(false);
        }
    };

    // Función para manejar la creación o edición de la transaccion
    const handleSubmit = async (e) => {
        e.preventDefault();
        if (esSoloLectura || isSaving) {
            return;
        }

        // En modo corrección solo se actualiza la cabecera no contable
        if (esCorreccion) {
            await guardarCorreccion();
            return;
        }

        if (!validarMontoRecibido()) {
            return;
        }

        setIsSaving(true);
        setErrores({});
        try {
            // Si la transacción es a crédito/cuotas, exigir cuotas configuradas
            if (esCreditoOCuotas && cuotas.length === 0) {
                toast.warning('Configurá el plan de cuotas de la transacción.');
                setIsSaving(false);
                return;
            }

            const result = await guardarTransaccion(modo, {
                finalizar: ['compra', 'venta', 'ajuste'].includes(tipoTransaccion),
                incluirCuotas: esCreditoOCuotas,
            });
            if (result.success) {
                toast.success(result.message || 'Transacción guardada exitosamente.');
                if (refrescarTransacciones !== null && typeof refrescarTransacciones === 'function') {
                    refrescarTransacciones();
                }
                onClose();
            } else if (result.message) {
                toast.error(result.message);
            }
        } finally {
            setIsSaving(false);
        }
    };

    //para la eliminacion de transacciones seleccionados 
    const handleDelete = async (id) => {

        setTransaccionAEliminar(id);
        setAccionConfirmadaModal('delete');
        setTipoAlertaModal('confirmacion');
        setMensajeAlertaModal('¿Estás seguro de que deseas eliminar esta transaccion?');
        setMostrarAlertaModal(true);
    };

    const confirmarEliminacion = async () => {
        try {
            const response = await clienteAxios.delete(`api/transacciones_detalle/${transaccionAEliminar}`, {
                headers: {
                    Authorization: `Bearer ${token}` // Configurar el token en los headers
                }
            });

            if (response.status === 200) {
                toast.success('Transaccion eliminada correctamente.');
                setMostrarAlertaModal(false); // Oculta la alerta
                fetchTansaccionDetalle();
            }
        } catch (error) {
            setTipoAlertaModal('informativo');
            setMensajeAlertaModal('Hubo un problema al eliminar la transaccion.');
            setMostrarAlertaModal(true);
        } finally {
            setTransaccionAEliminar(null);
        }
    }

    // Cerrar el modal (botón Cancelar o clic fuera). Si es una transacción NUEVA que ya
    // guardó la cabecera (por haber agregado detalles) pero NO se finalizó, se anula
    // primero para que no quede en estado 'Activo' sin forma de cambiarla.
    const manejarCerrar = () => {
        if (esTransaccionNueva && transaccion.id) {
            setTransaccionAEliminar(transaccion.id);
            setAccionConfirmadaModal('cancelar_transaccion');
            setTipoAlertaModal('confirmacion');
            setMensajeAlertaModal(
                totalRegistros > 0
                    ? 'La transacción todavía no fue finalizada. ¿Descartarla? Quedará como Anulada y no afectará el stock.'
                    : '¿Descartar la transacción? Quedará como Anulada y no afectará el stock.'
            );
            setMostrarAlertaModal(true);
            return;
        }
        onClose();
    };

    // Confirma la anulación de una transacción nueva cancelada (reutiliza /anular:
    // revierte el stock de los detalles y marca estado 7 = Anulada).
    const confirmarCancelarTransaccion = async () => {
        const id = transaccionAEliminar;
        setTransaccionAEliminar(null);
        try {
            await clienteAxios.post(`api/transacciones/${id}/anular`, {}, {
                headers: { Authorization: `Bearer ${token}` }
            });
            toast.success('Transacción cancelada correctamente.');
            if (refrescarTransacciones !== null && typeof refrescarTransacciones === 'function') {
                refrescarTransacciones();
            }
            onClose();
        } catch (error) {
            toast.error(error.response?.data?.message || 'Error al cancelar la transacción.');
        }
    };

    const handleConfirm = () => {
        setMostrarAlertaModal(false);
        if (accionConfirmadaModal === 'delete') {
            confirmarEliminacion();
        } else if (accionConfirmadaModal === 'cancelar_transaccion') {
            confirmarCancelarTransaccion();
        }
    };
    const handleClose = () => {
        setMostrarAlertaModal(false);
        setAccionConfirmadaModal(null);
    };





    return (
        <div className="fixed inset-0 flex items-center justify-center z-[1035]">
            {/* Fondo oscuro semi-transparente */}
            <div className="bg-gray-800 opacity-75 absolute inset-0 z-[1031]" onClick={manejarCerrar}></div>

            {/* Contenido del modal */}
            <div className="relative z-[1036] max-h-[92vh] w-[95vw] max-w-full overflow-y-auto rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl sm:max-w-5xl sm:p-6">
                <h2 className="mb-4 border-b border-slate-200 pb-3 text-xl font-bold text-slate-800 sm:text-2xl">
                    {modo === 'crear' ? `Crear ${tipoTransaccion}` : modo === 'editar' ? `Editar ${tipoTransaccion}` : modo === 'corregir' ? `Corregir ${tipoTransaccion}` : `Ver ${tipoTransaccion}`}
                </h2>

                <form onSubmit={handleSubmit}>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 sm:gap-4">
                        {/* Campos del formulario */}
                        <div className="col-span-2 sm:col-span-4 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
                            {/* Campo para fecha */}
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">Fecha</label>
                                <input
                                    type="date"
                                    name="fecha"
                                    ref={fechaRef}
                                    disabled={esSoloLectura}
                                    className={`w-full px-3 py-2 border ${errores.fecha ? 'border-red-500' : 'border-gray-300'} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esSoloLectura ? 'bg-gray-100 text-gray-600' : ''}`}
                                    placeholder="Introduce la fecha"
                                    value={form.fecha}
                                    onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                                />

                                {errores.fecha && <p className="text-red-500 text-sm">{errores.fecha[0]}</p>}
                            </div>

                            {/* Tipo de comprobante */}
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">Tipo de comprobante</label>
                                <select
                                    disabled={esSoloLectura || tipoTransaccion === 'compra' || (esCorreccion && Boolean(transaccion.comprobante))}
                                    className={`w-full px-3 py-2 border ${errores.id_TipoComprobante ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esSoloLectura || tipoTransaccion === 'compra' || (esCorreccion && Boolean(transaccion.comprobante)) ? 'bg-gray-100 text-gray-600' : ''}`}
                                    value={form.id_TipoComprobante}
                                    onChange={(e) => setForm({ ...form, id_TipoComprobante: e.target.value })}
                                >
                                    <option value="">Seleccione el tipo de comprobante</option>
                                    {tipoComprobante.map((tipoComprobante) => (
                                        <option key={tipoComprobante.id} value={tipoComprobante.id}>
                                            {tipoComprobante.nombre}
                                        </option>
                                    ))}
                                </select>
                                {errores.id_TipoComprobante && <p className="text-red-500 text-sm">{errores.id_TipoComprobante[0]}</p>}
                            </div>

                            {/* Número de comprobante.
                                En VENTAS lo asigna el sistema al finalizar (timbrado +
                                punto de expedición + secuencial). En COMPRAS lo trae la
                                factura del proveedor, por eso se carga a mano. */}
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">Nro Comprobante</label>
                                {esVenta ? (
                                    <>
                                        <input
                                            type="text"
                                            readOnly
                                            disabled
                                            className="w-full px-3 py-2 border border-gray-300 bg-gray-100 rounded-md shadow-sm text-gray-600 tabular-nums"
                                            value={form.nro_comprobante ? formatearNroFactura(form.nro_comprobante) : ''}
                                            placeholder="Se asigna automáticamente"
                                        />
                                        <p className="mt-1 text-xs text-slate-500">
                                            {form.nro_comprobante
                                                ? 'Número asignado al emitir el comprobante.'
                                                : 'Se asigna automáticamente al finalizar la venta.'}
                                        </p>
                                    </>
                                ) : (
                                    <>
                                        <input
                                            type="text"
                                            disabled={esSoloLectura}
                                            className={`w-full px-3 py-2 border ${errores.nro_comprobante ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esSoloLectura ? 'bg-gray-100 text-gray-600' : ''}`}
                                            placeholder={esFactura ? '001-002-0000001' : 'Introduce el comprobante'}
                                            value={esFactura ? formatearNroFactura(form.nro_comprobante) : (form.nro_comprobante || '')}
                                            onChange={(e) => {
                                                if (esFactura) {
                                                    // En factura se guarda el número YA formateado con guiones (el campo es varchar)
                                                    setForm({ ...form, nro_comprobante: formatearNroFactura(e.target.value) });
                                                } else {
                                                    setForm({ ...form, nro_comprobante: e.target.value });
                                                }
                                            }}
                                        />
                                        {errores.nro_comprobante && <p className="text-red-500 text-sm">{errores.nro_comprobante[0]}</p>}
                                    </>
                                )}
                            </div>

                            {/* Forma de pago y Tipo de pago: no aplican a ajustes (no son documentos de pago) */}
                            {!esAjuste && (
                                <>
                                    <div>
                                        <label className="mb-1 block text-sm font-medium text-gray-700">Forma de pago</label>
                                        <select
                                            disabled={esBloqueado}
                                            className={`w-full px-3 py-2 border ${errores.id_FormaPago ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado ? 'bg-gray-100 text-gray-600' : ''}`}
                                            value={form.id_FormaPago}
                                            onChange={(e) => setForm({ ...form, id_FormaPago: e.target.value })}
                                        >
                                            <option value="">Seleccione la forma de pago</option>
                                            {formaPago.map((formaPago) => (
                                                <option key={formaPago.id} value={formaPago.id}>
                                                    {formaPago.nombre}
                                                </option>
                                            ))}
                                        </select>
                                        {errores.id_FormaPago && <p className="text-red-500 text-sm">{errores.id_FormaPago[0]}</p>}
                                    </div>

                                    <div>
                                        <label className="mb-1 block text-sm font-medium text-gray-700">Tipo de pago</label>
                                        <select
                                            disabled={esBloqueado}
                                            className={`w-full px-3 py-2 border ${errores.id_TipoPago ? 'border-red-500' : 'border-gray-300'} bg-white  rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado ? 'bg-gray-100 text-gray-600' : ''}`}
                                            value={form.id_TipoPago}
                                            onChange={(e) => setForm({ ...form, id_TipoPago: e.target.value })}
                                        >
                                            <option value="">Seleccione el tipo de pago</option>
                                            {tipoPago.map((tipoPago) => (
                                                <option key={tipoPago.id} value={tipoPago.id}>
                                                    {tipoPago.nombre}
                                                </option>
                                            ))}
                                        </select>
                                        {errores.id_TipoPago && <p className="text-red-500 text-sm">{errores.id_TipoPago[0]}</p>}
                                    </div>
                                </>
                            )}

                            {/* Tipo de estado */}
                            {/* <div>
                                <label className="block text-sm font-medium text-gray-700">Tipo de estado</label>
                                <select
                                    disabled={esBloqueado}
                                    className={`w-full px-3 py-2 border ${errores.id_TipoEstado ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado ? 'bg-gray-100 text-gray-600' : ''}`}
                                    value={form.id_TipoEstado}
                                    onChange={(e) => setForm({ ...form, id_TipoEstado: e.target.value })}
                                >
                                    <option value="">Seleccione el tipo de estado</option>
                                    {tipoEstado.map((tipoEstado) => (
                                        <option key={tipoEstado.id} value={tipoEstado.id}>
                                            {tipoEstado.descripcion}
                                        </option>
                                    ))}
                                </select>
                                {errores.id_TipoEstado && <p className="text-red-500 text-sm">{errores.id_TipoEstado[0]}</p>}
                            </div> */}

                            {/* Dirección del ajuste: define la entrada/salida de stock.
                                Se guarda en `direccion` (no en el estado) para que el
                                borrador no quede marcado como finalizado. */}
                            {esAjuste && (
                                <div className="col-span-2">
                                    <label className="mb-1 block text-sm font-medium text-gray-700">Tipo de ajuste</label>
                                    {esBloqueado ? (
                                        <div className="w-full rounded-md border border-transparent px-3 py-2 text-sm text-gray-900">
                                            {form.direccion === 'salida' ? 'Salida (Negativo)' : 'Entrada (Positivo)'}
                                        </div>
                                    ) : (
                                        <select
                                            className={`w-full px-3 py-2 border ${errores.direccion ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500`}
                                            value={form.direccion}
                                            onChange={(e) => setForm({ ...form, direccion: e.target.value })}
                                        >
                                            <option value="entrada">Entrada (Positivo)</option>
                                            <option value="salida">Salida (Negativo)</option>
                                        </select>
                                    )}
                                    {!esBloqueado && (
                                        <p className="mt-1 text-xs text-gray-500">El stock se mueve al finalizar el ajuste.</p>
                                    )}
                                </div>
                            )}

                            {/* Motivo del ajuste: justifica el movimiento en el kardex
                                (pérdida, robo, merma, etc.). Obligatorio en ajustes. */}
                            {esAjuste && (
                                <div className="col-span-2">
                                    <label className="mb-1 block text-sm font-medium text-gray-700">Motivo</label>
                                    <select
                                        disabled={esBloqueado}
                                        className={`w-full px-3 py-2 border ${errores.id_MotivoAjuste ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado ? 'bg-gray-100 text-gray-600' : ''}`}
                                        value={form.id_MotivoAjuste}
                                        onChange={(e) => setForm({ ...form, id_MotivoAjuste: e.target.value })}
                                    >
                                        <option value="">Seleccione el motivo</option>
                                        {motivosAjuste.map((motivo) => (
                                            <option key={motivo.id} value={motivo.id}>
                                                {motivo.nombre}
                                            </option>
                                        ))}
                                    </select>
                                    {errores.id_MotivoAjuste && <p className="text-red-500 text-sm">{errores.id_MotivoAjuste[0]}</p>}
                                </div>
                            )}

                            {/* Organización: solo el Administrador de Sistema puede cambiarla;
                                el resto queda fijo en la suya (y elige sucursal si tiene más de una).
                                2 columnas para cerrar la fila de pagos sin dejar huecos */}
                            <div className="col-span-2">
                                <label className="mb-1 block text-sm font-medium text-gray-700">Organización</label>
                                <select
                                    disabled={esBloqueado || !esAdminSistema}
                                    className={`w-full px-3 py-2 border ${errores.id_organizacion ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado || !esAdminSistema ? 'bg-gray-100 text-gray-600' : ''}`}
                                    value={organizacionSeleccionada}
                                    onChange={(e) => {
                                        const id = e.target.value;
                                        setorganizacionSeleccionada(id);
                                        setForm(prev => ({ ...prev, id_organizacion: id }));
                                    }}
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
                                {errores.id_organizacion && <p className="text-red-500 text-sm">{errores.id_organizacion[0]}</p>}
                            </div>

                            {/* Sucursal: solo se despliega si la organización tiene más de una.
                                Con una sola, se usa automáticamente (principal).
                                Solo el Administrador de Sistema u Organización puede cambiarla;
                                el vendedor opera en la que le corresponde. */}
                            {sucursales.length > 1 && (
                                <div className="col-span-2">
                                    <label className="mb-1 block text-sm font-medium text-gray-700">Sucursal</label>
                                    <select
                                        disabled={esBloqueado || !puedeElegirSucursal}
                                        className={`w-full px-3 py-2 border ${errores.id_sucursal ? 'border-red-500' : 'border-gray-300'} bg-white rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esBloqueado || !puedeElegirSucursal ? 'bg-gray-100 text-gray-600' : ''}`}
                                        value={form.id_sucursal}
                                        onChange={(e) => setForm({ ...form, id_sucursal: e.target.value })}
                                    >
                                        <option value="">Seleccione la sucursal</option>
                                        {sucursales.map((sucursal) => (
                                            <option key={sucursal.id} value={sucursal.id}>
                                                {sucursal.nombre}
                                            </option>
                                        ))}
                                    </select>
                                    {errores.id_sucursal && <p className="text-red-500 text-sm">{errores.id_sucursal[0]}</p>}
                                </div>
                            )}


                            {/* Campo para Persona (Proveedor/Cliente) */}
                            <div className="relative col-span-2">
                                <label className="mb-1 block text-sm font-medium text-gray-700">
                                    {etiquetaPersona}
                                </label>
                                <div ref={comboPersonaRef} className="relative">
                                    <button
                                        type="button"
                                        disabled={esSoloLectura}
                                        onClick={() => {
                                            if (mostrarSugerencias) {
                                                setMostrarSugerencias(false);
                                            } else {
                                                abrirComboPersona();
                                            }
                                        }}
                                        className={`flex w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${errores.id_persona ? 'border-red-500' : 'border-gray-300'} ${esSoloLectura ? 'bg-gray-100 text-gray-600 cursor-not-allowed' : ''}`}
                                    >
                                        <span className={`${personaSeleccionada.nombre ? 'text-gray-900' : 'text-gray-400'}`}>
                                            {personaSeleccionada.nombre || `Seleccionar ${etiquetaPersona.toLowerCase()}`}
                                        </span>
                                        <span className="text-sm text-gray-500">▼</span>
                                    </button>

                                    {personaSeleccionada.id && (
                                        <button
                                            type="button"
                                            onClick={limpiarPersona}
                                            className="absolute right-8 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                                        >
                                            ×
                                        </button>
                                    )}

                                    {mostrarSugerencias && (
                                        <div className="absolute z-10 mt-1 w-full rounded-md border border-gray-300 bg-white shadow-lg">
                                            <div className="border-b border-gray-200 p-2">
                                                <input
                                                    type="text"
                                                    autoFocus
                                                    className="w-full rounded-md border border-gray-300 px-3 py-2 shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                                    placeholder={`Buscar ${etiquetaPersona.toLowerCase()}...`}
                                                    value={busquedaPersona}
                                                    onChange={(e) => setBusquedaPersona(e.target.value)}
                                                />
                                            </div>

                                            <ul className="max-h-60 overflow-auto">
                                                {personas.length > 0 ? (
                                                    personas.map((persona) => (
                                                        <li
                                                            key={persona.id}
                                                            className="cursor-pointer border-b border-gray-100 px-3 py-2 hover:bg-blue-50 last:border-b-0"
                                                            onClick={() => seleccionarPersona(persona)}
                                                        >
                                                            <div className="font-medium">{persona.nombre}</div>
                                                            {persona.documento && (
                                                                <div className="text-sm text-gray-600">Doc: {persona.documento}</div>
                                                            )}
                                                            {persona.email && (
                                                                <div className="text-sm text-gray-600">Email: {persona.email}</div>
                                                            )}
                                                        </li>
                                                    ))
                                                ) : (
                                                    <li className="px-3 py-3 text-sm text-gray-500">
                                                        No se encontraron {etiquetaPersona.toLowerCase()}s.
                                                    </li>
                                                )}
                                            </ul>

                                            <button
                                                type="button"
                                                onClick={abrirModalPersonaDesdeBusqueda}
                                                className="w-full border-t border-gray-200 bg-blue-50 px-3 py-2 text-left text-sm font-semibold text-blue-700 hover:bg-blue-100"
                                            >
                                                + Crear {etiquetaPersona.toLowerCase()}
                                                {busquedaPersona.trim() ? ` «${busquedaPersona.trim()}»` : ' nuevo'}
                                            </button>
                                        </div>
                                    )}
                                </div>

                                {errores.id_persona && (
                                    <p className="text-red-500 text-sm">{errores.id_persona[0]}</p>
                                )}

                                {/* Cuenta corriente: solo alumnos */}
                                {esVenta && personaEsAlumno && (
                                    <label className={`mt-2 flex items-start gap-2 rounded-md border p-2 text-sm ${cargarACuenta ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-gray-200 bg-gray-50 text-gray-600'}`}>
                                        <input
                                            type="checkbox"
                                            checked={cargarACuenta}
                                            disabled={esSoloLectura || esCorreccion}
                                            onChange={(e) => setCargarACuenta(e.target.checked)}
                                            className="mt-1"
                                        />
                                        <span>
                                            <span className="block font-medium">Cargar a cuenta corriente</span>
                                            <span className="block text-xs">
                                                {cargarACuenta
                                                    ? `La venta quedará como deuda de ${personaSeleccionada.nombre}.`
                                                    : 'Desmarcado: será una venta normal (cobrada ahora).'}
                                            </span>
                                        </span>
                                    </label>
                                )}
                            </div>



                            {/* Campo para monto (se calcula desde el detalle, no es editable) */}
                            <div>
                                <label className="mb-1 block text-sm font-medium text-gray-700">Monto</label>
                                <input
                                    type="text"
                                    className={`w-full rounded-md border px-3 py-2 text-right tabular-nums shadow-sm ${errores.monto ? 'border-red-500' : 'border-gray-300'} bg-gray-50 text-gray-700`}
                                    placeholder="Monto en Gs."
                                    disabled
                                    value={formatearGuarani(form.monto) || ''}
                                />
                                {errores.monto && <p className="text-red-500 text-sm">{errores.monto[0]}</p>}
                            </div>
                            
                            {/* Campos exclusivos para venta */}
                            {tipoTransaccion === 'venta' && (
                            <>
                                {/* Monto Recibido y Vuelto solo aplican con forma de pago EFECTIVO.
                                    En modo "ver" (solo lectura) también se muestran si hay datos guardados. */}
                                {(esEfectivo || (esSoloLectura && (Number(form.monto_recibido) > 0 || Number(form.vuelto) > 0))) && (
                                <>
                                <div>
                                    <label className="mb-1 block text-sm font-medium text-gray-700">Monto Recibido</label>
                                    <input
                                        type="text"
                                        disabled={esBloqueado}
                                        className={`w-full rounded-md border px-3 py-2 text-right tabular-nums shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${errores.monto_recibido ? 'border-red-500' : 'border-gray-300'} ${esBloqueado ? 'bg-gray-100 text-gray-600' : ''}`}
                                        placeholder="Monto recibido en Gs."
                                        value={formatearGuarani(form.monto_recibido) || ''}
                                        onChange={(e) => {
                                            const valorDigitado = e.target.value;
                                            const soloNumeros = valorDigitado.replace(/\D/g, '');
                                            setForm({ ...form, monto_recibido: soloNumeros });
                                        }}
                                    />
                                    {errores.monto_recibido && <p className="text-red-500 text-sm">{errores.monto_recibido[0]}</p>}
                                </div>

                                <div>
                                    <label className="mb-1 block text-sm font-medium text-gray-700">Vuelto</label>
                                    <input
                                        type="text"
                                        className={`w-full rounded-md border px-3 py-2 text-right tabular-nums shadow-sm ${errores.vuelto ? 'border-red-500' : 'border-gray-300'} bg-gray-50 text-gray-700`}
                                        placeholder="Vuelto en Gs."
                                        disabled
                                        value={formatearGuarani(form.vuelto) || ''}
                                    />
                                    {errores.vuelto && <p className="text-red-500 text-sm">{errores.vuelto[0]}</p>}
                                </div>
                                </>
                                )}

                                <div>
                                    <label className="mb-1 block text-sm font-medium text-gray-700">IVA</label>
                                    <input
                                        type="text"
                                        className={`w-full rounded-md border px-3 py-2 text-right tabular-nums shadow-sm ${errores.iva ? 'border-red-500' : 'border-gray-300'} bg-gray-50 text-gray-700`}
                                        placeholder="IVA en Gs."
                                        disabled
                                        value={formatearGuarani(form.iva) || ''}
                                    />
                                    {errores.iva && <p className="text-red-500 text-sm">{errores.iva[0]}</p>}
                                </div>
                            </>
                            )}

                        </div>
                    </div>

                    {/* ── Panel de cuotas (solo ventas a crédito/cuotas) ── */}
                    {esCreditoOCuotas && (
                        <div className="mb-4 w-full border border-blue-200 rounded-lg p-4 bg-blue-50/50">
                            <h3 className="font-semibold text-gray-700 mb-3">Plan de cuotas</h3>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Número de cuotas</label>
                                    {esSoloLectura ? (
                                        <div className="w-full rounded-md border border-transparent px-3 py-2 text-sm text-gray-900">{cuotasConfig.numeroCuotas}</div>
                                    ) : (
                                        <input
                                            type="number"
                                            min="1"
                                            value={cuotasConfig.numeroCuotas}
                                            onChange={(e) => {
                                                planCargadoDesdeBDRef.current = false; // el usuario cambió la configuración → recalcular
                                                setCuotasConfig(prev => ({ ...prev, numeroCuotas: Math.max(1, parseInt(e.target.value, 10) || 1) }));
                                            }}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    )}
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-700 mb-1">Primera cuota</label>
                                    {esSoloLectura ? (
                                        <div className="w-full rounded-md border border-transparent px-3 py-2 text-sm text-gray-900">{cuotasConfig.fechaPrimeraCuota || '—'}</div>
                                    ) : (
                                        <input
                                            type="date"
                                            value={cuotasConfig.fechaPrimeraCuota}
                                            onChange={(e) => {
                                                planCargadoDesdeBDRef.current = false; // el usuario cambió la configuración → recalcular
                                                setCuotasConfig(prev => ({ ...prev, fechaPrimeraCuota: e.target.value }));
                                            }}
                                            className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                                        />
                                    )}
                                </div>
                                <div className="flex items-end">
                                    <div className="text-sm text-gray-600">
                                        <span className="font-semibold">Total:</span> {formatearGuarani(form.monto)}
                                    </div>
                                </div>
                            </div>

                            {cuotas.length > 0 ? (
                                <div className="overflow-hidden rounded-xl border border-gray-200 shadow-sm">
                                    <table className="min-w-full">
                                        <thead>
                                            <tr className="bg-gray-50">
                                                <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">N°</th>
                                                <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">Monto</th>
                                                <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Vencimiento</th>
                                                {esSoloLectura && (
                                                    <th className="px-3 py-3 text-center text-xs font-semibold uppercase tracking-wider text-gray-500">Estado</th>
                                                )}
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-gray-100">
                                            {cuotas.map((cuota, idx) => (
                                                <tr key={idx} className="transition-colors hover:bg-blue-50/50">
                                                    <td className="px-3 py-3 text-center text-sm text-gray-700">{cuota.numero}</td>
                                                    <td className="px-3 py-3 text-right">
                                                        {esSoloLectura ? (
                                                            <span className="text-sm tabular-nums text-gray-700">{formatearGuarani(cuota.monto)}</span>
                                                        ) : (
                                                            <input
                                                                type="text"
                                                                inputMode="numeric"
                                                                value={formatearGuarani(cuota.monto) || ''}
                                                                onChange={(e) => {
                                                                    // Eliminar puntos y caracteres no numéricos
                                                                    const soloNumeros = e.target.value.replace(/\D/g, '');
                                                                    actualizarCuota(idx, 'monto', soloNumeros);
                                                                }}
                                                                className="w-28 rounded-md border border-gray-300 px-2 py-1 text-right text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                                            />
                                                        )}
                                                    </td>
                                                    <td className="px-3 py-3">
                                                        {esSoloLectura ? (
                                                            <span className="text-sm text-gray-700">{cuota.fecha_vencimiento || '—'}</span>
                                                        ) : (
                                                            <input
                                                                type="date"
                                                                value={cuota.fecha_vencimiento}
                                                                onChange={(e) => actualizarCuota(idx, 'fecha_vencimiento', e.target.value)}
                                                                className="w-full rounded-md border border-gray-300 px-2 py-1 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                                                            />
                                                        )}
                                                    </td>
                                                    {esSoloLectura && (
                                                        <td className="px-3 py-3 text-center whitespace-nowrap">
                                                            {Number(cuota.id_TipoEstado) === 3 ? (
                                                                <span className="text-green-600 font-semibold">Pagada</span>
                                                            ) : (
                                                                <span className="text-amber-600 font-semibold">Pendiente</span>
                                                            )}
                                                        </td>
                                                    )}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            ) : (
                                <p className="text-sm text-gray-500">Ingresá el monto de la venta y la fecha para generar las cuotas.</p>
                            )}
                        </div>
                    )}

                    {/* Campo para Descripción: textarea ubicado debajo de los inputs y antes de la grilla */}
                    <div className="mb-4 w-full">
                        <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
                        <textarea
                            rows={3}
                            disabled={esSoloLectura}
                            className={`w-full px-3 py-2 border ${errores.descripcion ? 'border-red-500' : 'border-gray-300'} rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${esSoloLectura ? 'bg-gray-100 text-gray-600' : ''}`}
                            placeholder="Introduce la descripción"
                            value={form.descripcion}
                            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                        />
                        {errores.descripcion && <p className="text-red-500 text-sm">{errores.descripcion[0]}</p>}
                    </div>

                    {/* Grilla de detalles */}
                    <div className="mt-1">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                            <h3 className="text-lg font-semibold text-slate-700">{`Detalles de ${tipoTransaccion}`}</h3>
                            {!esBloqueado && (
                                <button
                                    type="button"
                                    onClick={async () => {
                                        setErrores({});

                                        // Si la transacción ya tiene id, solo actualizar (modo 'editar')
                                        const modoGuardar = transaccion.id ? 'editar' : 'crear';
                                        const result = await guardarTransaccion(modoGuardar);
                                        if (result.success) {
                                            setErrores({});
                                            toast.success(result.message || 'Transacción guardada exitosamente.');
                                            // La cabecera ya quedó guardada, por lo tanto el formulario debe pasar a edición.
                                            if (typeof setModo === 'function') {
                                                setModo('editar');
                                            }
                                            // Si fue creación, cambia a modo editar y actualiza el id
                                            if (transaccion.id && result.id) {
                                                setModalModeDetalle('crear');
                                                transaccion.id = result.id;
                                                // Cambiar el estado del modal padre a editar
                                                if (typeof setModo === 'function') {
                                                    setModo('editar');
                                                }
                                            } else {
                                                setModalModeDetalle('editar');
                                            }
                                            setTransaccionDetalleSeleccionado({});
                                            setModalOpen(true);
                                        } else if (result.message) {
                                            toast.error(result.message);
                                        }
                                    }}
                                    className="rounded-lg bg-green-600 px-4 py-2 font-medium text-white transition hover:bg-green-700"
                                >
                                    Agregar
                                </button>
                            )}
                        </div>

                        <div className="mt-2 overflow-hidden rounded-xl border border-gray-200 shadow-sm sm:overflow-x-auto">
                            <table className="block min-w-full sm:table">
                                <thead className="hidden sm:table-header-group">
                                    <tr className="bg-gray-50">
                                        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Lote</th>
                                        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Código de barra</th>
                                        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Producto</th>
                                        <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">Cantidad</th>
                                        <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">Precio unitario</th>
                                        <th className="px-3 py-3 text-left text-xs font-semibold uppercase tracking-wider text-gray-500">Vencimiento</th>
                                        <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">Sub total</th>
                                        <th className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wider text-gray-500">Acciones</th>
                                    </tr>
                                </thead>
                                <tbody className="block divide-y-0 sm:table-row-group sm:divide-y sm:divide-gray-100">
                                    {transaccionDetalle && transaccionDetalle.length > 0 ? (
                                        transaccionDetalle.map((detalle, id) => (
                                            <tr key={id} className="mb-3 block rounded-xl border border-slate-200 bg-white p-3 transition-colors last:mb-0 hover:bg-blue-50/50 sm:mb-0 sm:table-row sm:rounded-none sm:border-0 sm:p-0">
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Lote</span>
                                                    <span className="min-w-0 break-words text-gray-700">{detalle?.lote || '—'}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Código de barra</span>
                                                    <span className="min-w-0 break-words text-gray-600">{detalle?.producto?.codigo_barras}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Producto</span>
                                                    <span className="min-w-0 break-words text-right font-medium text-gray-900 sm:text-left">{detalle?.producto?.nombre}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Cantidad</span>
                                                    <span className="tabular-nums text-gray-700 sm:text-right">{formatearMiles(Number(detalle?.cantidad))}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Precio unitario</span>
                                                    <span className="tabular-nums text-gray-700 sm:text-right">{formatearGuarani(detalle?.precio_unitario)}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Vencimiento</span>
                                                    <span className="min-w-0 break-words text-gray-600">{detalle?.fecha_vencimiento || 'Sin fecha'}</span>
                                                </td>
                                                <td className="flex items-start justify-between gap-3 py-1.5 text-sm sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Sub total</span>
                                                    <span className="font-semibold tabular-nums text-slate-900 sm:text-right">{formatearGuarani(detalle?.subtotal)}</span>
                                                </td>
                                                <td className="flex items-center justify-between gap-3 py-1.5 sm:table-cell sm:px-3 sm:py-3">
                                                    <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide text-slate-400 sm:hidden">Acciones</span>
                                                    {esBloqueado ? (
                                                        <span className="text-gray-400">—</span>
                                                    ) : (
                                                        <div className="flex justify-end gap-1">
                                                            <button
                                                                type='button'
                                                                onClick={async () => {
                                                                    // Siempre actualizar la cabecera si ya existe
                                                                    const modoGuardar = detalle.id ? 'editar' : 'crear';
                                                                    console.log(detalle.id, modoGuardar);
                                                                    
                                                                    const result = await guardarTransaccion(modoGuardar);
                                                                    if (result.success) {
                                                                        toast.success(result.message || 'Transacción guardada exitosamente.');
                                                                        if (typeof setModalModeDetalle === 'function') {
                                                                            setModalModeDetalle('editar');
                                                                        }
                                                                        setTransaccionDetalleSeleccionado(detalle);
                                                                        setModalOpen(true);
                                                                    } else if (result.message) {
                                                                        toast.error(result.message);
                                                                    }
                                                                }} className="flex items-center rounded-md p-1.5 transition-colors hover:bg-blue-100 focus:outline-none">
                                                                <i className="fas fa-pen-to-square h-4 w-4 text-[0.95rem] text-center text-blue-600" role="img" aria-label="Edit" title="Edit" />
                                                            </button>
                                                            <button
                                                                type='button'
                                                                onClick={() => handleDelete(detalle.id)} className="flex items-center rounded-md p-1.5 transition-colors hover:bg-red-100 focus:outline-none">
                                                                <i className="fas fa-trash-can h-4 w-4 text-[0.95rem] text-center text-rose-600" role="img" aria-label="Delete transaccion detalle" title="Delete transaccion detalle" />
                                                            </button>
                                                        </div>
                                                    )}
                                                </td>
                                            </tr>
                                        ))
                                    ) : (
                                        <tr className="block sm:table-row">
                                            <td colSpan={8} className="block px-3 py-10 text-center text-sm text-gray-400 sm:table-cell">
                                                No hay detalles cargados.
                                            </td>
                                        </tr>
                                    )}
                                </tbody>
                            </table>
                        </div>
                        {/* Controles de paginación */}
                        <div className="flex flex-col items-center sm:flex-row sm:justify-between py-2 space-y-2 sm:space-y-0">
                            {/* Botones para la primera y anterior página */}
                            <div className="flex items-center space-x-2">
                                <button
                                    type="button"
                                    onClick={() => handlePageChange(1)}
                                    disabled={paginaActual === 1}
                                    className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === 1 ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                >
                                    Primera
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handlePageChange(paginaActual - 1)}
                                    disabled={paginaActual === 1}
                                    className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === 1 ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                >
                                    Anterior
                                </button>
                            </div>

                            {/* Información de la página actual */}
                            <span className="text-sm sm:text-lg font-medium text-center">
                                Página {paginaActual} de {totalPaginas}
                            </span>

                            {/* Botones para la siguiente y última página */}
                            <div className="flex items-center space-x-2">
                                <button
                                    type="button"
                                    onClick={() => handlePageChange(paginaActual + 1)}
                                    disabled={paginaActual === totalPaginas}
                                    className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === totalPaginas ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                >
                                    Siguiente
                                </button>
                                <button
                                    type="button"
                                    onClick={() => handlePageChange(totalPaginas)}
                                    disabled={paginaActual === totalPaginas}
                                    className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === totalPaginas ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                >
                                    Última
                                </button>
                            </div>
                        </div>
                    </div>


                    {/* Botones para cerrar y guardar */}
                    {esSoloLectura ? (
                        <div className="mt-4 flex justify-end border-t border-slate-200 pt-4">
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition hover:bg-blue-700"
                            >
                                Cerrar
                            </button>
                        </div>
                    ) : esCorreccion ? (
                        <div className="mt-4 flex justify-end gap-3 border-t border-slate-200 pt-4">
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isSaving ? 'Guardando...' : 'Guardar corrección'}
                            </button>
                        </div>
                    ) : (
                        <div className="mt-4 flex justify-end gap-3 border-t border-slate-200 pt-4">
                            <button
                                type="button"
                                onClick={manejarCerrar}
                                className="rounded-lg border border-slate-300 bg-white px-4 py-2 font-medium text-slate-700 transition hover:bg-slate-50"
                            >
                                Cancelar
                            </button>
                            <button
                                type="submit"
                                disabled={isSaving}
                                className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isSaving ? 'Guardando...' : (['compra', 'venta', 'ajuste'].includes(tipoTransaccion) ? (transaccion.id ? 'Finalizar' : 'Crear y Finalizar') : (transaccion.id ? 'Guardar Cambios' : 'Crear Transaccion'))}
                            </button>
                        </div>
                    )}
                </form>
            </div>
            {/* Renderizar el modal */}
            {isModalOpen && (
                <ModalTransaccionDetalle
                    transaccionDetalle={transaccionDetalleSeleccionado}
                    modo={modalModeDetalle}
                    refrescarTransaccionesDetalle={fetchTansaccionDetalle}
                    onClose={closeModal}
                    id_transaccion={transaccion.id}
                    tipoTransaccion={tipoTransaccion}
                />
            )}

            {mostrarModalPersona && (
                <ModalPersona
                    modo="crear"
                    persona={personaInicialTransaccion}
                    tipoPersonaPredeterminada={tipoPersonaPredeterminada}
                    tiposPersonaPermitidos={tiposPersonaPermitidos}
                    idOrganizacionPredeterminada={esAdminSistema ? organizacionSeleccionada : undefined}
                    onCreada={handlePersonaCreada}
                    onClose={cerrarModalPersona}
                />
            )}

            {/* Mostrar alerta solo si es necesario */}
            {mostrarAlertaModal && (
                <AlertaModal
                    tipo={tipoAlertaModal}
                    mensaje={mensajeAlertaModal}
                    onClose={handleClose}
                    onConfirm={handleConfirm}
                />
            )}
        </div>
    );
}
