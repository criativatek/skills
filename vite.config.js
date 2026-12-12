import { defineConfig } from 'vite'
import { copyFileSync } from 'node:fs'

// setup.md também como setup.txt: o nginx do CloudPanel serve .md como octet-stream e .txt como
// text/plain com o mime.types por defeito. O pedido único usa o .txt; o .md fica para quem o abrir.
const setupTxt = {
  name: 'setup-txt',
  writeBundle(options) {
    copyFileSync(`${options.dir}/setup.md`, `${options.dir}/setup.txt`)
  },
}

export default defineConfig({
  plugins: [setupTxt],
  build: {
    outDir: 'dist',
  },
})
