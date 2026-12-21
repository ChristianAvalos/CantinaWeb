import axios from "axios";
import { getErrorMessage } from "../helpers/requestErrors";

// URL de la API. Si VITE_API_URL no está definida (o queda vacía), se usa el
// mismo prefijo donde está publicada la app: así funciona igual en la raíz "/"
// que detrás de un proxy reverso en un subpath (ej. "/cantinaWeb"), sirviendo
// por el mismo origen sin importar el host ni el esquema (http/https).
const appBase = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');
const envApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const apiBaseUrl = envApiUrl || appBase;

const clienteAxios = axios.create({
    baseURL: apiBaseUrl,
    headers: {
        'Accept' : 'application/json',
        'X-Requested-With' : 'XMLHttpRequest'
    },
    withCredentials: true
})

// Laravel resume los errores de validación (422) en `message` como
// "<primer error> (and N more errors)" — en inglés. Acá se reemplaza por los
// mensajes reales del bag `errors` (en español) para que todos los toasts
// muestren un texto legible y consistente.
clienteAxios.interceptors.response.use(
    (response) => response,
    (error) => {
        const data = error?.response?.data;

        if (error?.response?.status === 422 && data?.errors) {
            const mensaje = getErrorMessage(error, null);
            if (mensaje) {
                data.message = mensaje;
            }
        }

        return Promise.reject(error);
    }
);

export default clienteAxios
