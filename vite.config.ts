import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { buildCsp } from './csp.config.ts'

/** No build, põe a CSP numa meta tag (o servidor de dev precisa de scripts inline do HMR). */
function csp(supabaseUrl?: string): Plugin {
  return {
    name: 'rota-csp',
    apply: 'build',
    transformIndexHtml: (html) =>
      html.replace('<head>', `<head>\n    <meta http-equiv="Content-Security-Policy" content="${buildCsp(supabaseUrl)}" />`),
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  return {
    plugins: [react(), csp(env.VITE_SUPABASE_URL)],
    server: { port: 5174 },
    // o worker do MapLibre 6 é um módulo ES
    worker: { format: 'es' },
    build: {
      // MapLibre GL sozinho tem ~1 MB minificado; o aviso padrão (500 kB) não ajuda aqui.
      chunkSizeWarningLimit: 1600,
      // sem source maps públicos em produção
      sourcemap: false,
    },
  }
})
