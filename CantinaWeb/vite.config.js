import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')

  // Permite publicar la app bajo un subpath (ej. /cantinaWeb/), tanto para los
  // assets como para el basename del router. Sin valor, se sirve en la raíz.
  const configuredBase = (env.VITE_BASE_PATH || '').trim()
  const base = !configuredBase
    ? '/'
    : configuredBase.startsWith('/')
      ? (configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`)
      : `/${configuredBase.endsWith('/') ? configuredBase : `${configuredBase}/`}`

  return {
    base,
    plugins: [react(), tailwindcss()],
  }
})
