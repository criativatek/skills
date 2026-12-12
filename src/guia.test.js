// «Guia de trabalho»: o mesmo texto para pessoas no index.html (perto do topo) e no fim do setup.md,
// que o build publica também como setup.txt.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const html = readFileSync(join(root, 'index.html'), 'utf8')
const instructions = readFileSync(join(root, 'public/setup.md'), 'utf8')

const PHRASES = [
  /bot do teu projecto/,
  /um por assunto/i,
  /Não apagues nada/,
  /mais de 1 hora/,
  /Está tudo registado\?/,
  /só tu o podes pedir/i,
  /VS Code/,
  /conflito/,
  /um só bot dono/,
  /merge nem deploy sem tu o pedires/,
  /revisão independente/,
]

function htmlGuide() {
  const start = html.indexOf('<section id="guia-trabalho"')
  assert.ok(start > 0, 'secção guia-trabalho no index.html')
  return html.slice(start, html.indexOf('</section>', start)).replace(/\s+/g, ' ')
}

function markdownGuide() {
  const start = instructions.indexOf('## Guia de trabalho')
  assert.ok(start > 0, '«## Guia de trabalho» no setup.md')
  return instructions.slice(start).replace(/\s+/g, ' ')
}

test('guia: no index.html, antes do guia manual (secção A) e no índice', function () {
  const guide = htmlGuide()
  assert.ok(html.indexOf('id="guia-trabalho"') < html.indexOf('<section id="maquina"'))
  assert.match(html, /<nav class="toc">[\s\S]*href="#guia-trabalho"[\s\S]*<\/nav>/)
  for (const phrase of PHRASES) assert.match(guide, phrase, `index.html: ${phrase}`)
})

test('guia: no fim do setup.md, depois do último passo, marcado como só para ler', function () {
  const guide = markdownGuide()
  assert.ok(instructions.indexOf('## 6. Confirmar e resumir') < instructions.indexOf('## Guia de trabalho'))
  assert.match(guide, /só para ler|não há nada a executar/i)
  for (const phrase of PHRASES) assert.match(guide, phrase, `setup.md: ${phrase}`)
})

test('guia: só os três números medidos, sem prometer outras poupanças', function () {
  for (const guide of [htmlGuide(), markdownGuide()]) {
    const percentages = [...guide.matchAll(/(\d+)\s*%/g)].map(function (match) { return match[1] }).sort()
    assert.deepEqual(percentages, ['16', '21', '85', '97'])
    assert.doesNotMatch(guide, /mais barato/i)
  }
})

test('build: setup.txt sai igual ao setup.md, com o guia', function () {
  const outDir = mkdtempSync(join(tmpdir(), 'skills-build-'))
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], { cwd: root })
  const served = readFileSync(join(outDir, 'setup.txt'), 'utf8')
  assert.equal(served, instructions)
  assert.match(served, /## Guia de trabalho/)
})
