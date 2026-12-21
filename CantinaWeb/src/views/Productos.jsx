import clienteAxios from "../config/axios";
import { useCallback, useEffect, useState } from 'react';
import ModalProducto from '../components/ModalProducto';
import { toast } from "react-toastify";
import AlertaModal from "../components/AlertaModal"
import { obtenerProductos } from '../helpers/HelperProductos';
import { formatearGuarani, formatearDecimalSinCeros } from '../helpers/HelpersNumeros';
import NoExistenDatos from "../components/NoExistenDatos";
import FiltrosBar from "../components/FiltrosBar";
import { useAuth } from "../hooks/useAuth";

// Columnas base de la grilla (sin la de Organización, que solo ve el Administrador de Sistema).
const COLUMNAS_BASE = 17;

const FILTROS_PRODUCTOS = [
    {
        key: 'search',
        label: 'Buscar producto',
        type: 'text',
        placeholder: 'Buscar producto...',
    },
    {
        key: 'mes',
        label: 'Mes seleccionado',
        type: 'month',
    },
];

const FILTROS_PRODUCTOS_INICIALES = {
    search: '',
    mes: '',
};

export default function Productos() {
    // Solo el Administrador de Sistema ve la columna Organización: los demás
    // operan siempre dentro de una única organización.
    const { user } = useAuth({ middleware: 'auth' });
    const esAdminSistema = Number(user?.rol_id) === 1;

    //grilla de productos 
    const [productos, setProductos] = useState([]);
    const [productoSeleccionado, setProductoSeleccionado] = useState(null);
    //base url
    const baseURL = clienteAxios.defaults.baseURL;
    //tipo estado del producto
    const [tipoEstadoSeleccionado, setTipoEstadoSeleccionado] = useState(null);


    //paginacion
    const [paginaActual, setPaginaActual] = useState(1);
    const [totalPaginas, setTotalPaginas] = useState(1);

    //session total
    const [totalRegistros, setTotalRegistros] = useState(0);
    const [subTotal, setSubTotal] = useState(0);

    // filtros aplicados
    const [filtrosAplicados, setFiltrosAplicados] = useState(() => ({ ...FILTROS_PRODUCTOS_INICIALES }));

    //Esta parte es de las alertas
    const [mostrarAlertaModal, setMostrarAlertaModal] = useState(false);
    const [tipoAlertaModal, setTipoAlertaModal] = useState('informativo');
    const [mensajeAlertaModal, setMensajeAlertaModal] = useState('');
    const [accionConfirmadaModal, setAccionConfirmadaModal] = useState(null);
    const [productoAEliminar, setProductoAEliminar] = useState(null);

    //apertura del modal
    const [isModalOpen, setModalOpen] = useState(false);
    const [modalMode, setModalMode] = useState('crear');

    // Obtener el token de autenticación
    const token = localStorage.getItem('CANTINAWEB_AUTH_TOKEN');

    const openModal = (modo, productoSeleccionado = {}) => {
        setModalMode(modo);
        setProductoSeleccionado(productoSeleccionado);
        setModalOpen(true);
    };

    //cierre del modal
    const closeModal = () => {
        setModalOpen(false);
    };


    //funcion para obtener las productos
    const fetchProductos = useCallback(async (page = 1, filtros = filtrosAplicados) => {
        try {
            const productos = await obtenerProductos(page, filtros.search ?? '', filtros.mes ?? '');
            setProductos(productos.productos.data);
            setTotalPaginas(productos.productos.last_page);
            setTotalRegistros(productos.productos.total);
            setPaginaActual(productos.productos.current_page);
            setSubTotal(productos.subtotal);
        } catch (error) {
            console.error('Error al cargar los productos:', error);
        }
    }, [filtrosAplicados]);

    //llamo con la pagina para obtener la lista 
    useEffect(() => {
        fetchProductos(paginaActual, filtrosAplicados);
    }, [paginaActual, filtrosAplicados, fetchProductos]);

    // Función para manejar el cambio de página
    const handlePageChange = (newPage) => {
        if (newPage > 0 && newPage <= totalPaginas) {
            setPaginaActual(newPage); // Actualizar la página actual
        }
    };

    //para la eliminacion de productos seleccionados 
    const handleDelete = async (id) => {

        setProductoAEliminar(id);
        setAccionConfirmadaModal('delete');
        setTipoAlertaModal('confirmacion');
        setMensajeAlertaModal('¿Estás seguro de que deseas eliminar este producto?');
        setMostrarAlertaModal(true);
    };

    const confirmarEliminacion = async () => {
        try {
            const response = await clienteAxios.delete(`api/productos/${productoAEliminar}`, {
                headers: {
                    Authorization: `Bearer ${token}` // Configurar el token en los headers
                }
            });

            toast.success('Producto eliminado correctamente.');
            fetchProductos();
        } catch (error) {
            setTipoAlertaModal('informativo');
            setMensajeAlertaModal('Hubo un problema al eliminar el producto.');
            setMostrarAlertaModal(true);
        } finally {
            setProductoAEliminar(null);
        }
    }


    const handleClose = () => {
        setMostrarAlertaModal(false);
        setAccionConfirmadaModal(null);
    };

    const handleConfirm = () => {
        setMostrarAlertaModal(false);
        if (accionConfirmadaModal == 'delete') {
            confirmarEliminacion();
        }

    };

    const handleAplicarFiltros = (nuevosFiltros) => {
        setFiltrosAplicados(nuevosFiltros);
        setPaginaActual(1);
    };

    const handleAdd = () => {
        openModal('crear')
    };


    return (
        <div>
            <section className="content">
                <div className="container-fluid">
                    <div className="card">

                        <FiltrosBar
                            title="Productos"
                            buttonLabel="Añadir producto"
                            onAdd={handleAdd}
                            filterDefinitions={FILTROS_PRODUCTOS}
                            initialValues={FILTROS_PRODUCTOS_INICIALES}
                            onApply={handleAplicarFiltros}
                        />


                        {/* Aqui comienza la tabla  */}
                        <div className="card-body">
                            <div className="overflow-x-auto">
                                <table className="table table-bordered table-striped w-full">
                                    <thead>
                                        <tr className="font-bold g360-gradient rounded text-center">
                                            <th>Imagen</th>
                                            <th>ID</th>
                                            {esAdminSistema && <th>Organización</th>}
                                            <th>Codigo interno</th>
                                            <th>Codigo de barra</th>
                                            <th>Nombre</th>
                                            <th>Descripcción</th>
                                            <th>Categoria</th>
                                            <th>Unidad de medida</th>
                                            <th>Tipo de medida</th>
                                            <th>Precio compra</th>
                                            <th>Precio venta</th>
                                            <th>IVA</th>
                                            <th>Stock minimo</th>
                                            <th>Stock actual</th>
                                            <th>Estado</th>
                                            <th>Urev</th>
                                            <th>Utilidades</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {productos.length === 0 ? (
                                            <NoExistenDatos colSpan={esAdminSistema ? COLUMNAS_BASE + 1 : COLUMNAS_BASE} mensaje="No existen productos." />
                                        ) : (

                                            productos.map((producto) => (
                                                <tr key={producto.id}>
                                                    <td className="text-center">
                                                        {producto.imagen ? (
                                                            <img 
                                                                src={`${baseURL}/img/producto/${producto.imagen}`}
                                                                alt={producto.nombre}
                                                                style={{ width: 40, height: 40, objectFit: 'cover', borderRadius: 4 }}
                                                            />
                                                        ) : (
                                                            <i className="fas fa-boxes text-[1.7rem] text-slate-300" aria-hidden="true" />
                                                        )}
                                                    </td>
                                                    <td>{producto.id}</td>
                                                    {esAdminSistema && <td>{producto.organizacion?.RazonSocial || 'Sin organización'}</td>}
                                                    <td>{producto.codigo_interno}</td>
                                                    <td>{producto.codigo_barras}</td>
                                                    <td>{producto.nombre}</td>
                                                    <td>{producto.descripcion}</td>
                                                    <td className="text-center">{producto.categoria ? producto.categoria.nombre : 'Sin categoria'}</td>
                                                    <td className="text-center">{formatearDecimalSinCeros(producto.cantidad_unidad)}</td>
                                                    <td className="text-center">{producto.unidad_medida ? producto.unidad_medida.nombre : 'Sin unidad'}</td>
                                                    <td className="text-end">{formatearGuarani(producto.precio_compra)}</td>
                                                    <td className="text-end">{formatearGuarani(producto.precio_venta)}</td>
                                                    <td className="text-center">
                                                        {producto.tipo_iva === 'exenta' ? 'Exenta' : `${producto.tipo_iva || '10'}%`}
                                                    </td>
                                                    <td className="text-end">{formatearDecimalSinCeros(producto.stock_minimo)}</td>
                                                    <td className="text-end">{formatearDecimalSinCeros(producto.stock_actual)}</td>
                                                    <td className="text-center">{producto.tipo_estado ? producto.tipo_estado.descripcion : 'Sin estado'}</td>

                                                    <td className="text-center">{producto.UrevCalc}</td>
                                                    <td>
                                                        <div className="flex space-x-2">
                                                            <button onClick={() => openModal('editar', producto)} className="flex items-center  rounded hover:bg-gray-200 focus:outline-none">
                                                                <i className="fas fa-pen-to-square text-blue-600" role="img" aria-label="Edit" title="Edit" />
                                                            </button>
                                                            <button onClick={() => handleDelete(producto.id)} className="flex items-center rounded hover:bg-gray-200 focus:outline-none">
                                                                <i className="fas fa-trash-can text-rose-600" role="img" aria-label="Delete User" title="Delete User" />
                                                            </button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            ))


                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div className="">
                                <span className="text-lg font-semibold text-gray-700">Total de registros: </span>
                                <span className="text-lg font-bold text-gray-700">{totalRegistros}</span> {/* Aquí el total dinámico */}

                            </div>
                            <div>
                                <span className="text-lg font-semibold text-gray-700">Sub Total: </span>
                                <span className="text-lg font-bold text-gray-700">{formatearGuarani(subTotal)} gs.</span>
                            </div>

                            {/* Controles de paginación */}
                            <div className="flex flex-col items-center sm:flex-row sm:justify-between py-4 space-y-2 sm:space-y-0">
                                {/* Botones para la primera y anterior página */}
                                <div className="flex items-center space-x-2">
                                    <button
                                        onClick={() => handlePageChange(1)}
                                        disabled={paginaActual === 1}
                                        className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === 1 ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                    >
                                        Primera
                                    </button>
                                    <button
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
                                        onClick={() => handlePageChange(paginaActual + 1)}
                                        disabled={paginaActual === totalPaginas}
                                        className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === totalPaginas ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                    >
                                        Siguiente
                                    </button>
                                    <button
                                        onClick={() => handlePageChange(totalPaginas)}
                                        disabled={paginaActual === totalPaginas}
                                        className={`px-2 sm:px-4 py-1 sm:py-2 text-sm sm:text-base text-white font-semibold rounded-lg ${paginaActual === totalPaginas ? 'bg-gray-400 cursor-not-allowed' : 'bg-blue-500 hover:bg-blue-600'}`}
                                    >
                                        Última
                                    </button>
                                </div>
                            </div>

                        </div>
                    </div>
                </div>
            </section>
            {/* Renderizar el modal */}
            {isModalOpen && (
                <ModalProducto
                    refrescarProductos={fetchProductos}
                    producto={productoSeleccionado}
                    modo={modalMode}
                    onClose={closeModal}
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

