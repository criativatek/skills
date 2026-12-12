// Corre o apply.mjs a sério contra um perfil temporário, servido por um http local
// com a pasta public/ — o mesmo caminho que o profile.sh usa.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, extname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const publicDirectory = fileURLToPath(new URL('../public', import.meta.url))
const applyPath = join(publicDirectory, 'install', 'apply.mjs')

function serve () {
  return new Promise(function (resolveServer) {
    const server = createServer(function (request, response) {
      const path = join(publicDirectory, decodeURIComponent(request.url.split('?')[0]))
      if (!existsSync(path)) { response.statusCode = 404; response.end(); return }
      response.setHeader('content-type', extname(path) === '.json' ? 'application/json' : 'text/plain')
      response.end(readFileSync(path))
    })
    server.listen(0, '127.0.0.1', function () { resolveServer(server) })
  })
}

function runApply (configDirectory, baseUrl, extraArguments) {
  return new Promise(function (resolveRun) {
    const environment = Object.assign({}, process.env, { CLAUDE_CONFIG_DIR: configDirectory })
    execFile(process.execPath, [applyPath, '--base-url', baseUrl].concat(extraArguments), { env: environment }, function (error, stdout, stderr) {
      resolveRun({ code: error ? error.code : 0, stdout, stderr })
    })
  })
}

function orcaLikeProfile (settingsText) {
  const directory = mkdtempSync(join(tmpdir(), 'perfil-orca-'))
  writeFileSync(join(directory, 'CLAUDE.md'), '@~/.claude/CLAUDE.md\n')
  writeFileSync(join(directory, 'settings.json'), settingsText)
  return directory
}

test('perfil do Orca: guarda estado, rollback funciona e desfaz env e hook; BOM aceite; um só backup', async function () {
  const server = await serve()
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const original = { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50', OUTRA: '1' }, hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node "/velho/resume-guard.mjs"' }] }] } }
    const directory = orcaLikeProfile('\uFEFF' + JSON.stringify(original))
    writeFileSync(join(directory, 'settings.json.bak-2026-01-01T00-00-00-00-00'), 'backup antigo')

    const first = await runApply(directory, baseUrl, ['--profile', 'quality'])
    assert.equal(first.code, 0, first.stderr)
    assert.ok(existsSync(join(directory, 'profile-state.json')), 'estado guardado no perfil do Orca')
    assert.ok(existsSync(join(directory, 'profile-resolved.json')))
    assert.equal(readFileSync(join(directory, 'CLAUDE.md'), 'utf8'), '@~/.claude/CLAUDE.md\n', 'CLAUDE.md intacto')

    const installed = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8'))
    assert.equal(installed.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '25')
    const guardCommands = installed.hooks.UserPromptSubmit.flatMap(function (entry) { return entry.hooks.map(function (hook) { return hook.command }) })
    assert.equal(guardCommands.length, 1)
    assert.ok(guardCommands[0].includes(join(directory, 'hooks').replace(/\\/g, '/')), 'caminho velho actualizado')

    // Simula que a instalação anterior era um perfil 1.1, sem env nem hook.
    const resolvedPath = join(directory, 'profile-resolved.json')
    const firstResolved = JSON.parse(readFileSync(resolvedPath, 'utf8'))
    delete firstResolved.resolved.env
    writeFileSync(resolvedPath, JSON.stringify(firstResolved))

    const second = await runApply(directory, baseUrl, ['--profile', 'quality'])
    assert.equal(second.code, 0, second.stderr)
    assert.equal(readFileSync(join(directory, 'settings.json.bak-perfil'), 'utf8').replace(/^﻿/, ''), JSON.stringify(original), 'o backup é o de antes do instalador')
    assert.equal(readFileSync(join(directory, 'settings.json.bak-2026-01-01T00-00-00-00-00'), 'utf8'), 'backup antigo', 'backups antigos ficam')

    const rollback = await runApply(directory, baseUrl, ['--rollback'])
    assert.equal(rollback.code, 0, rollback.stderr)
    const reverted = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8'))
    assert.equal(reverted.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '50', 'env reposto')
    assert.equal(reverted.env.OUTRA, '1')
    assert.equal(reverted.hooks.UserPromptSubmit, undefined, 'hook retirado')
  } finally {
    server.close()
  }
})

test('settings.json inválido: sai com mensagem clara e não escreve nada', async function () {
  const server = await serve()
  try {
    const directory = orcaLikeProfile('{ isto não é json')
    const result = await runApply(directory, `http://127.0.0.1:${server.address().port}`, ['--profile', 'quality'])
    assert.notEqual(result.code, 0)
    assert.match(result.stderr, /não é JSON válido/)
    assert.equal(existsSync(join(directory, 'profile-state.json')), false)
    assert.equal(readFileSync(join(directory, 'settings.json'), 'utf8'), '{ isto não é json')
  } finally {
    server.close()
  }
})

test('rollback para um perfil que também tem env e hook (1.2): ficam', async function () {
  const server = await serve()
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const directory = orcaLikeProfile(JSON.stringify({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' } }))
    assert.equal((await runApply(directory, baseUrl, ['--profile', 'quality'])).code, 0)
    assert.equal((await runApply(directory, baseUrl, ['--profile', 'standard'])).code, 0)
    const rollback = await runApply(directory, baseUrl, ['--rollback'])
    assert.equal(rollback.code, 0, rollback.stderr)
    const settings = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8'))
    assert.equal(settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '25')
    assert.equal(settings.hooks.UserPromptSubmit.length, 1)
  } finally {
    server.close()
  }
})

test('rollback com uma só instalação: diz que não há nada para repor e sai sem erro', async function () {
  const server = await serve()
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  try {
    const directory = orcaLikeProfile('{}')
    assert.equal((await runApply(directory, baseUrl, ['--profile', 'quality'])).code, 0)
    const rollback = await runApply(directory, baseUrl, ['--rollback'])
    assert.equal(rollback.code, 0, rollback.stderr)
    assert.match(rollback.stdout, /nada para repor/)
  } finally {
    server.close()
  }
})
