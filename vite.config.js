import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Writes the list of built files, so sw.js can save them for offline opening.
const assetList = () => ({
  name: 'polynet-asset-list',
  generateBundle(_options, bundle) {
    this.emitFile({ type: 'asset', fileName: 'asset-list.json', source: JSON.stringify(Object.keys(bundle)) })
  },
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), assetList()],
})
