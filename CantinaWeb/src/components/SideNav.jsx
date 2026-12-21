import { Link, useLocation } from "react-router"
import React, { useEffect, useMemo, useState } from 'react';
import useAuthPermisos from "../hooks/useAuthPermisos";
import { useTheme } from '../context/ThemeContext';
import { colorIconoParaFondos } from '../helpers/coloresIconos';

const sectionRoutes = {
  operaciones: ['/compras', '/ventas', '/ventas-rapidas', '/cobranzas', '/cuentas-alumnos', '/pagos-proveedores', '/ajustes', '/transacciones', '/precio-ventas', '/historial-inventario'],
  definiciones: ['/productos', '/categorias', '/personas'],
  herramientas: ['/organizacion', '/usuarios', '/usuarios/roles'],
  reportes: ['/usuarios/reporte'],
};

const buildExpandedSections = (pathname) =>
  Object.fromEntries(
    Object.entries(sectionRoutes).map(([section, routes]) => [section, routes.includes(pathname)])
  );

// Color de cada ícono del menú, alineado con las tarjetas del dashboard.
// El primer tono se usa sobre los temas oscuros y el segundo sobre los claros.
const ICONO_COLORES = {
  compras: ['text-sky-300', 'text-sky-700'],
  ventas: ['text-emerald-300', 'text-emerald-700'],
  ventasRapidas: ['text-green-300', 'text-green-700'],
  cobranzas: ['text-orange-300', 'text-orange-700'],
  pagos: ['text-rose-300', 'text-rose-700'],
  ajustes: ['text-violet-300', 'text-violet-700'],
  transacciones: ['text-teal-300', 'text-teal-700'],
  precioVentas: ['text-cyan-300', 'text-cyan-700'],
  historial: ['text-amber-300', 'text-amber-700'],
  productos: ['text-blue-300', 'text-blue-700'],
  categorias: ['text-sky-300', 'text-sky-700'],
  personas: ['text-teal-300', 'text-teal-700'],
  organizacion: ['text-indigo-300', 'text-indigo-700'],
  usuarios: ['text-amber-300', 'text-amber-700'],
  roles: ['text-red-300', 'text-red-700'],
  reportes: ['text-slate-300', 'text-slate-600'],
};

export default function SideNav() {
  const { hasPermission, isAdmin, loading } = useAuthPermisos();
  const { theme, modoIconos, colorIconos } = useTheme();
  const location = useLocation();

  // Estado para el término de búsqueda y los ítems del menú
  const [searchTerm, setSearchTerm] = useState('');
  const [menuItems, setMenuItems] = useState([]);
  const [expandedSections, setExpandedSections] = useState(() => buildExpandedSections(location.pathname));

  const isLightTheme = theme.on === '15 23 42';
  const colorIcono = (clave) => {
    // En modo personalizado el color va por `style`, para poder ajustarlo al
    // fondo del tema con cualquier color elegido por el usuario.
    if (modoIconos !== 'modulo') return '';
    const [paraOscuro, paraClaro] = ICONO_COLORES[clave] ?? [];
    return isLightTheme ? paraClaro : paraOscuro;
  };

  // Color elegido por el usuario, adaptado a los extremos del degradado.
  const colorIconosAjustado = useMemo(
    () => colorIconoParaFondos(colorIconos, [theme.from, theme.to], 3),
    [colorIconos, theme.from, theme.to]
  );
  const estiloIcono = modoIconos !== 'modulo' ? { color: colorIconosAjustado } : undefined;
  const dividerColor = isLightTheme ? `rgba(${theme.on}, 0.14)` : 'rgba(255, 255, 255, 0.1)';
  const sidenavStyle = {
    backgroundColor: `rgb(${theme.from})`,
    backgroundImage: `linear-gradient(180deg, rgb(${theme.from}) 0%, rgb(${theme.to}) 100%)`,
    backgroundRepeat: 'no-repeat',
    backgroundSize: '100% 100%',
    color: `rgb(${theme.on})`,
    borderRightColor: dividerColor,
  };
  const loadingStyle = {
    backgroundColor: `rgb(${theme.from})`,
    backgroundImage: `linear-gradient(180deg, rgb(${theme.from}) 0%, rgb(${theme.to}) 100%)`,
    color: `rgb(${theme.on})`,
  };
  const sectionTitleClasses = "mt-5 flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm font-bold uppercase tracking-[0.14em] transition hover:bg-white/10";
  const itemLinkClasses = "flex items-center gap-3 rounded-xl px-3 py-2 text-[1.02rem] font-semibold transition hover:bg-white/10";
  const getItemLinkClasses = (path) => {
    const isActive = location.pathname === path;

    if (isActive) {
      return `${itemLinkClasses} bg-white/20 shadow-sm ring-1 ring-white/20`;
    }

    return itemLinkClasses;
  };

  // Función para manejar el cambio del input de búsqueda
  const handleSearch = (e) => {
    setSearchTerm(e.target.value);
  };

  // useEffect para extraer automáticamente los ítems del menú
  useEffect(() => {
    // Crear un observador para detectar cambios en el DOM
    const observer = new MutationObserver(() => {
      // Obtener los ítems dinámicamente del DOM usando querySelectorAll
      const links = document.querySelectorAll(".nav-item .nav-link");
      const items = Array.from(links).map(link => {
        const route = link.getAttribute('href'); // Obtener el atributo to directamente del Link
        const textElement = link.querySelector('p'); // Buscar el elemento <p> dentro del Link
        const text = textElement ? textElement.textContent.trim().toLowerCase() : '';

        return {
          text: text,
          route: route, // Guardar la ruta junto con el texto
          originalElement: link
        };
      });
      // Actualizar el estado solo si hay un cambio real
      setMenuItems(prevItems => {
        const newItems = items.filter(item => !prevItems.some(prev => prev.text === item.text));
        if (newItems.length === 0) return prevItems;
        return [...prevItems, ...newItems];
      });
    });

    // Observar cambios en el contenedor principal de la barra lateral
    const sidebar = document.querySelector('.main-sidebar');
    if (sidebar) {
      observer.observe(sidebar, { childList: true, subtree: true });
    }

    // Desconectar el observador cuando se desmonte el componente
    return () => observer.disconnect();
  }, []); // Solo ejecuta al montar

  useEffect(() => {
    setExpandedSections((prev) => ({
      ...prev,
      ...buildExpandedSections(location.pathname),
    }));
  }, [location.pathname]);


  // Función para normalizar cadenas (eliminar acentos y convertir a minúsculas)
  const normalize = (str) =>
    str
      .toLowerCase()
      .normalize("NFD") // elimina acentos
      .replace(/[\u0300-\u036f]/g, "")
      .trim();

  // Filtrar los ítems del menú según el término de búsqueda
  const filteredMenuItems = menuItems.filter(item =>
    normalize(item.text).includes(normalize(searchTerm))
  );

  const toggleSection = (sectionName) => {
    setExpandedSections((prev) => ({
      ...prev,
      [sectionName]: !prev[sectionName],
    }));
  };

  const handleSectionToggle = (event, sectionName) => {
    event.preventDefault();
    event.stopPropagation();
    toggleSection(sectionName);
  };

  if (loading) {
    return (
      <div className="flex h-full w-full items-center justify-center" style={loadingStyle}>
        <span className="text-lg font-bold">Cargando menu...</span>
      </div>
    );
  }


  return (
      <div className="flex h-full min-h-full w-full">
      <div className="sidebar flex h-full min-h-full flex-1 flex-col overflow-y-auto border-r shadow-2xl" style={sidenavStyle}>
        <div className="flex flex-col items-center gap-4 px-5 pb-4 pt-6">
          <div className="flex justify-center">
            {hasPermission('Principal') ? (

              <Link to="/" className="flex justify-center">
                <img
                  src={`${import.meta.env.BASE_URL}img/Logo Institucional.png`}
                  alt="CDSystem"
                  className="mb-4 h-24 w-24 rounded-full bg-slate-50 object-contain p-2 shadow-sm"
                />
              </Link>
            ) : (
              <img
                src={`${import.meta.env.BASE_URL}img/Logo Institucional.png`}
                alt="CDSystem"
                className="h-24 w-24 rounded-full bg-white object-contain p-2 shadow-sm"
              />
            )}
          </div>
          <div className="h-px w-full" style={{ backgroundColor: dividerColor }} />
        </div>

        <div className="px-3">
          <div className="hidden">
            <input
              className="w-full rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-sm placeholder:text-white/70"
              type="search"
              placeholder="Buscar"
              aria-label="Search"
              value={searchTerm}
              onChange={handleSearch}
            />
          </div>
        </div>

        {searchTerm && (
          <div className="px-3 pb-2">
            {filteredMenuItems && filteredMenuItems.length > 0 ? (
              <ul className="space-y-1">
                {filteredMenuItems.map((item, index) => {
                  return (
                    <li key={index}>
                      <Link to={item.route || "#"} className={itemLinkClasses}>
                        <i className="fas fa-circle h-5 w-5 shrink-0 text-center text-[0.6rem]" />
                        <span>{item.text}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="px-3 py-2 text-sm font-semibold">No hay resultados</div>
            )}
          </div>
        )}

        <nav className="flex-1 px-3 pb-6">
          <ul className="space-y-1" role="menu">

            {(hasPermission('Transacciones') || hasPermission('Categorias')  
                || hasPermission('Compras') || hasPermission('Ventas') || hasPermission('Ajustes')
                || hasPermission('Precio_Ventas') || hasPermission('Historial_Inventario')         
                || hasPermission('Cuentas_Alumnos')
              )
            && (

              <li>
                <button type="button" onClick={(event) => handleSectionToggle(event, 'operaciones')} className={sectionTitleClasses}>
                  <span>Operaciones</span>
                  <i className={`fas fa-angle-left text-sm transition-transform ${expandedSections.operaciones ? '-rotate-90' : ''}`}></i>
                </button>
                <ul className={`space-y-1 overflow-hidden pl-2 transition-all ${expandedSections.operaciones ? 'mt-2 max-h-[600px] opacity-100' : 'max-h-0 opacity-0'}`}>
                  {hasPermission('Compras') && (
                    <li>
                      <Link to="/compras" className={getItemLinkClasses('/compras')}>
                        <i className={`fas fa-cart-arrow-down h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('compras')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Compras</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Ventas') && (
                    <li>
                      <Link to="/ventas" className={getItemLinkClasses('/ventas')}>
                        <i className={`fas fa-cash-register h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('ventas')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Ventas</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Ventas') && (
                    <li>
                      <Link to="/ventas-rapidas" className={getItemLinkClasses('/ventas-rapidas')}>
                        <i className={`fas fa-cash-register h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('ventasRapidas')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Ventas Rápidas</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Cobranzas') && (
                    <li>
                      <Link to="/cobranzas" className={getItemLinkClasses('/cobranzas')}>
                        <i className={`fas fa-money-check-dollar h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('cobranzas')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Cobranzas</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Cuentas_Alumnos') && (
                    <li>
                      <Link to="/cuentas-alumnos" className={getItemLinkClasses('/cuentas-alumnos')}>
                        <i className={`fas fa-wallet h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('cobranzas')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Cuentas de Alumnos</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Pagos_Proveedores') && (
                    <li>
                      <Link to="/pagos-proveedores" className={getItemLinkClasses('/pagos-proveedores')}>
                        <i className={`fas fa-industry h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('pagos')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Pagos a Proveedores</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Ajustes') && (
                    <li>
                      <Link to="/ajustes" className={getItemLinkClasses('/ajustes')}>
                        <i className={`fas fa-gears h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('ajustes')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Ajustes</span>
                      </Link>
                    </li>
                  )}

                  {isAdmin && hasPermission('Transacciones') && (
                    <li>
                      <Link to="/transacciones" className={getItemLinkClasses('/transacciones')}>
                        <i className={`fas fa-chart-column h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('transacciones')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Transacciones</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Precio_Ventas') && (
                    <li>
                      <Link to="/precio-ventas" className={getItemLinkClasses('/precio-ventas')}>
                        <i className={`fas fa-tags h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('precioVentas')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Precio Ventas</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Historial_Inventario') && (
                    <li>
                      <Link to="/historial-inventario" className={getItemLinkClasses('/historial-inventario')}>
                        <i className={`fas fa-clipboard-list h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('historial')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Historial de Inventario</span>
                      </Link>
                    </li>
                  )}


                </ul>
              </li>

            )}
            {(hasPermission('Categorias') || hasPermission('Personas') || hasPermission('Productos'))  && (

                          <li>
                            <button type="button" onClick={(event) => handleSectionToggle(event, 'definiciones')} className={sectionTitleClasses}>
                              <span>Definiciones</span>
                              <i className={`fas fa-angle-left text-sm transition-transform ${expandedSections.definiciones ? '-rotate-90' : ''}`}></i>
                </button>
                            <ul className={`space-y-1 overflow-hidden pl-2 transition-all ${expandedSections.definiciones ? 'mt-2 max-h-[320px] opacity-100' : 'max-h-0 opacity-0'}`}>
                  {hasPermission('Productos') && (
                                <li>
                                  <Link to="/productos" className={getItemLinkClasses('/productos')}>
                                    <i className={`fas fa-boxes h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('productos')}`} style={estiloIcono} aria-hidden="true" />
                                    <span>Productos</span>
                      </Link>
                    </li>
                  )}
                  
                  {hasPermission('Categorias') && (
                                <li>
                                  <Link to="/categorias" className={getItemLinkClasses('/categorias')}>
                                    <i className={`fas fa-list h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('categorias')}`} style={estiloIcono} aria-hidden="true" />
                                    <span>Categorias</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Personas') && (
                                <li>
                                  <Link to="/personas" className={getItemLinkClasses('/personas')}>
                                    <i className={`fas fa-address-card h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('personas')}`} style={estiloIcono} aria-hidden="true" />
                                    <span>Clientes/Proveedores</span>
                      </Link>
                    </li>
                  )}
                </ul>
              </li>

            )}

            {(hasPermission('Herraminetas_usuarios') || hasPermission('Organizacion')) && (

              <li>
                <button type="button" onClick={(event) => handleSectionToggle(event, 'herramientas')} className={sectionTitleClasses}>
                  <span>Herramientas</span>
                  <i className={`fas fa-angle-left text-sm transition-transform ${expandedSections.herramientas ? '-rotate-90' : ''}`}></i>
                </button>
                <ul className={`space-y-1 overflow-hidden pl-2 transition-all ${expandedSections.herramientas ? 'mt-2 max-h-[320px] opacity-100' : 'max-h-0 opacity-0'}`}>
                  {hasPermission('Organizacion') && (
                    <li>
                      <Link to="/organizacion" className={getItemLinkClasses('/organizacion')}>
                        <i className={`fas fa-sitemap h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('organizacion')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Organizacion</span>
                      </Link>
                    </li>
                  )}

                  {hasPermission('Organizacion') && (
                    <li>
                      <Link to="/datos-facturacion" className={getItemLinkClasses('/datos-facturacion')}>
                        <i className={`fas fa-file-invoice h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('organizacion')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Datos facturacion</span>
                      </Link>
                    </li>
                  )}


                  {hasPermission('Herraminetas_usuarios') && (

                    <>
                      <li>
                        <Link to="/usuarios" className={getItemLinkClasses('/usuarios')}>
                          <i className={`fas fa-users h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('usuarios')}`} style={estiloIcono} aria-hidden="true" />
                          <span>Usuarios</span>
                        </Link>
                      </li>


                      <li>
                        <Link to="/usuarios/roles" className={getItemLinkClasses('/usuarios/roles')}>
                          <i className={`fas fa-user-shield h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('roles')}`} style={estiloIcono} aria-hidden="true" />
                          <span>Roles usuario</span>
                        </Link>
                      </li>
                    </>

                  )}

                </ul>

              </li>

            )}


            {hasPermission('Reporte_Usuarios') && (

              <li>
                <button type="button" onClick={(event) => handleSectionToggle(event, 'reportes')} className={sectionTitleClasses}>
                  <span>Reportes</span>
                  <i className={`fas fa-angle-left text-sm transition-transform ${expandedSections.reportes ? '-rotate-90' : ''}`}></i>
                </button>
                <ul className={`space-y-1 overflow-hidden pl-2 transition-all ${expandedSections.reportes ? 'mt-2 max-h-28 opacity-100' : 'max-h-0 opacity-0'}`}>

                  {hasPermission('Reporte_Usuarios') && (
                    <li>
                      <Link to="/usuarios/reporte" className={getItemLinkClasses('/usuarios/reporte')}>
                        <i className={`fas fa-print h-5 w-5 shrink-0 text-center text-[1.15rem] ${colorIcono('reportes')}`} style={estiloIcono} aria-hidden="true" />
                        <span>Reporte de usuarios</span>
                      </Link>
                    </li>
                  )}

                </ul>
              </li>
            )}


          </ul>
        </nav>
      </div>
    </div>
  )
}
