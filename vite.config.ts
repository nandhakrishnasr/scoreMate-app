import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vendor-react',
              test: /node_modules[\\/](react|react-dom)[\\/]/,
            },
            {
              name: 'vendor-firebase',
              test: /node_modules[\\/](firebase|@firebase)[\\/]/,
            },
            {
              name: 'vendor-recharts',
              test: /node_modules[\\/](recharts|d3-.*|victory-vendor)[\\/]/,
            },
          ],
        },
      },
    },
  },
})
