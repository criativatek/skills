// Os scripts de install/ correm a partir de uma pasta temporária. No macOS o `mktemp -d`
// devolve /var/folders/…, link para /private/var/…: o Node resolve o link em
// import.meta.url mas não em process.argv[1], e um `argv[1] === import.meta.url` cru
// saía com 0 sem fazer nada. Uma junction reproduz isso no Windows.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const installDirectory = fileURLToPath(new URL('../public/install', import.meta.url))
const manifestPath = fileURLToPath(new URL('../public/setup.json', import.meta.url))

function linkedInstallDirectory () {
  const root = mkdtempSync(join(tmpdir(), 'link-'))
  const real = join(root, 'real')
  mkdirSync(real)
  for (const file of ['check.mjs', 'apply.mjs', 'render.mjs', 'resume-guard.mjs']) copyFileSync(join(installDirectory, file), join(real, file))
  const link = join(root, 'link')
  symlinkSync(real, link, process.platform === 'win32' ? 'junction' : 'dir')
  return { root, link }
}

test('check.mjs corre quando chamado por um caminho com link', function () {
  const { link } = linkedInstallDirectory()
  const result = spawnSync(process.execPath, [join(link, 'check.mjs'), '--manifest', manifestPath], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  assert.match(result.stdout, /^Manifesto /)
})

test('apply.mjs corre quando chamado por um caminho com link', function () {
  const { root, link } = linkedInstallDirectory()
  const environment = Object.assign({}, process.env, { CLAUDE_CONFIG_DIR: join(root, 'perfil') })
  const result = spawnSync(process.execPath, [join(link, 'apply.mjs')], { encoding: 'utf8', env: environment })
  assert.equal(result.status, 1)
  assert.match(result.stderr, /falta --profile/)
})

test('resume-guard.mjs corre quando chamado por um caminho com link', function () {
  const { root, link } = linkedInstallDirectory()
  const transcript = join(root, 'session.jsonl')
  writeFileSync(transcript, JSON.stringify({ type: 'assistant', timestamp: new Date(Date.now() - 3 * 3600000).toISOString(), message: { usage: { input_tokens: 10 } } }) + '\n')
  const environment = { PATH: process.env.PATH, CLAUDE_CODE_ENTRYPOINT: 'cli', TMPDIR: root, TEMP: root, TMP: root }
  const result = spawnSync(process.execPath, [join(link, 'resume-guard.mjs')], { input: JSON.stringify({ session_id: 'link-' + Date.now(), transcript_path: transcript }), env: environment, encoding: 'utf8' })
  assert.equal(result.status, 0)
  assert.equal(JSON.parse(result.stdout).decision, 'block')
})
