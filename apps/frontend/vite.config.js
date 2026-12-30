import { resolve } from 'node:path'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [],
  build: {
    rollupOptions: {
      // One entry per page. A page that is not listed here is left out of dist.
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        postQuantum: resolve(import.meta.dirname, 'post-quantum/index.html'),
        report: resolve(import.meta.dirname, 'report/index.html'),
      },
    },
  },
})
