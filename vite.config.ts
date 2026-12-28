import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 650,
    rolldownOptions: {
      output: { codeSplitting: { groups: [
        { name: 'three', test: /node_modules[\\/]three[\\/]/ },
      ] } },
    },
  },
  server: { host: '127.0.0.1' },
})
