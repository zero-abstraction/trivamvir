import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createReadStream, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const appStylePath = fileURLToPath(new URL('../../App_Style.html', import.meta.url))

const appStylePreview = {
  name: 'app-style-preview',
  configureServer(server) {
    server.middlewares.use('/app-style.html', (request, response, next) => {
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        next()
        return
      }

      response.setHeader('Content-Type', 'text/html; charset=utf-8')
      if (request.method === 'HEAD') {
        response.end()
        return
      }

      const stream = createReadStream(appStylePath)
      stream.on('error', next)
      stream.pipe(response)
    })
  },
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'app-style.html',
      source: readFileSync(appStylePath),
    })
  },
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), appStylePreview],
  server: {
    port: 5173,
    open: false
  }
})
