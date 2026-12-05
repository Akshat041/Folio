import { defineConfig } from 'vite'

export default defineConfig({
  css: {
    // Folio uses plain CSS. Keep Vite from loading a parent project's PostCSS config.
    postcss: {},
  },
})
