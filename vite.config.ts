import path from 'path'
/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    host: true,
  },
  test: {
    include: ['{lib,hooks,components}/**/*.test.{ts,tsx}'],
    environment: 'node',
  },
})
