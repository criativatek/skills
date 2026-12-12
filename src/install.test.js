import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

import { applyManagedBlock, staleAgentFiles, applyMainEffort, applySessionSettings, revertSessionSettings, importsGlobalClaudemd } from '../public/install/apply.mjs'
import { managedHeadings, resolveProfile, renderClaudemdBlock } from '../public/install/render.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const repositoryRoot = join(here, '..')

function readJsonFile (relativePath) {
  return JSON.parse(readFileSync(join(repositoryRoot, relativePath), 'utf8'))
}

const base = readJsonFile('public/profiles/base.json')
const standard = readJsonFile('public/profiles/standard.json')
const efficient = readJsonFile('public/profiles/efficient.json')

const HEADINGS = managedHeadings(base)
const STANDARD_BLOCK = renderClaudemdBlock(resolveProfile(base, standard))
const EFFICIENT_BLOCK = renderClaudemdBlock(resolveProfile(base, efficient))

// Um CLAUDE.md com a forma do real: coisas antes, o bloco publicado pelo site sem
// marcadores nenhuns, e coisas depois que nao podem ser tocadas.
function claudemdComSeccaoSemMarcadores () {
  return [
    '# Global Instructions — Pedro Alves',
    '',
    '## JavaScript — Variable Naming',
    '',
    'Nomes descritivos.',
    '',
    STANDARD_BLOCK,
    '',
    '## GBrain Configuration (configured by /setup-gbrain)',
    '- Mode: local-stdio',
    '',
  ].join('\n')
}

test('os títulos geridos saem do próprio template, não de uma lista à parte', function () {
  assert.deepEqual(HEADINGS, ['Orquestração de modelos', 'Regras de trabalho', 'Documentação'])
})

test('migra a secção sem marcadores em vez de acrescentar uma segunda política', function () {
  const existing = claudemdComSeccaoSemMarcadores()
  const result = applyManagedBlock(existing, EFFICIENT_BLOCK, HEADINGS)

  assert.equal(result.mode, 'migrado de secção sem marcadores')

  const ocorrencias = result.content.split('## Orquestração de modelos').length - 1
  assert.equal(ocorrencias, 1, 'ficaria uma política contraditória por cada ocorrência a mais')

  assert.ok(result.content.includes('# Global Instructions — Pedro Alves'))
  assert.ok(result.content.includes('## JavaScript — Variable Naming'))
  assert.ok(result.content.includes('## GBrain Configuration (configured by /setup-gbrain)'))
  assert.ok(result.content.includes('- Mode: local-stdio'))
  assert.ok(result.content.includes('<!-- perfil:início -->'))
  assert.ok(result.content.includes('<!-- perfil:fim -->'))
})

test('a migração leva as três secções, não só a primeira', function () {
  const result = applyManagedBlock(claudemdComSeccaoSemMarcadores(), EFFICIENT_BLOCK, HEADINGS)

  // As versoes antigas de "Regras de trabalho" e "Documentacao" nao podem sobrar
  // fora do bloco: seriam texto orfao a contradizer o gerado.
  assert.equal(result.content.split('## Regras de trabalho').length - 1, 1)
  assert.equal(result.content.split('## Documentação').length - 1, 1)
})

test('com marcadores, substitui só o que está entre eles', function () {
  const existing = [
    'antes',
    '<!-- perfil:início -->',
    STANDARD_BLOCK,
    '<!-- perfil:fim -->',
    'depois',
  ].join('\n')

  const result = applyManagedBlock(existing, EFFICIENT_BLOCK, HEADINGS)

  assert.equal(result.mode, 'substituído')
  assert.ok(result.content.startsWith('antes\n'))
  assert.ok(result.content.trimEnd().endsWith('depois'))
  assert.ok(result.content.includes('vão para o Kimi'))
  assert.ok(!result.content.includes('por excepção**, não por sistema'))
})

test('sem nada parecido, acrescenta no fim', function () {
  const result = applyManagedBlock('# Só isto\n', STANDARD_BLOCK, HEADINGS)

  assert.equal(result.mode, 'acrescentado no fim')
  assert.ok(result.content.startsWith('# Só isto\n'))
  assert.ok(result.content.includes('<!-- perfil:início -->'))
})

test('reinstalar duas vezes dá o mesmo ficheiro', function () {
  const primeira = applyManagedBlock(claudemdComSeccaoSemMarcadores(), EFFICIENT_BLOCK, HEADINGS)
  const segunda = applyManagedBlock(primeira.content, EFFICIENT_BLOCK, HEADINGS)

  assert.equal(segunda.mode, 'substituído')
  assert.equal(segunda.content, primeira.content)
})

test('agente que saiu do perfil é removido, os do utilizador ficam', function () {
  // Sem isto, renomear explorer -> Explore deixava os dois instalados em todas as máquinas.
  const agentsDirectory = join('/home', 'x', '.claude', 'agents')
  const previousFiles = [join(agentsDirectory, 'explorer.md'), join(agentsDirectory, 'reviewer.md')]
  const plannedPaths = [join(agentsDirectory, 'Explore.md'), join(agentsDirectory, 'reviewer.md')]

  assert.deepEqual(staleAgentFiles(previousFiles, plannedPaths, agentsDirectory), [join(agentsDirectory, 'explorer.md')])
  assert.deepEqual(staleAgentFiles(null, plannedPaths, agentsDirectory), [], 'primeira instalação não remove nada')
  assert.deepEqual(
    staleAgentFiles([join('/outro', 'sitio', 'x.md')], plannedPaths, agentsDirectory), [],
    'nunca remove fora da pasta de agentes'
  )
})

test('effort do perfil vai para modelSettings do modelo principal, o resto do settings fica', function () {
  // Um effortLevel no topo já não se aplica aos modelos 5.5 — só o modelSettings conta.
  const settings = {
    model: 'opus',
    hooks: { Stop: [] },
    modelSettings: { 'claude-opus-5-5': { effortLevel: 'xhigh', outro: 1 }, 'claude-sonnet-5-5': { effortLevel: 'low' } },
  }

  const result = applyMainEffort(settings, { model: 'claude-opus-5-5', level: 'high' })

  assert.equal(result.modelSettings['claude-opus-5-5'].effortLevel, 'high')
  assert.equal(result.modelSettings['claude-opus-5-5'].outro, 1)
  assert.equal(result.modelSettings['claude-sonnet-5-5'].effortLevel, 'low')
  assert.deepEqual(result.hooks, settings.hooks)
  assert.equal(settings.modelSettings['claude-opus-5-5'].effortLevel, 'xhigh', 'não muta o original')

  assert.equal(applyMainEffort({}, { model: 'claude-sonnet-5-5', level: 'medium' }).modelSettings['claude-sonnet-5-5'].effortLevel, 'medium')
  assert.throws(function () { applyMainEffort({}, { model: 'claude-opus-5-5', level: 'max' }) }, /effort/)
})

test('todos os perfis publicados declaram um effort válido para o modelo principal', function () {
  for (const profile of [standard, efficient, readJsonFile('public/profiles/quality.json')]) {
    assert.match(profile.mainEffort.model, /^claude-/, `modelo em ${profile.id}`)
    assert.ok(['low', 'medium', 'high', 'xhigh'].includes(profile.mainEffort.level), `nível em ${profile.id}`)
  }
})

test('ficheiro vazio não rebenta', function () {
  const result = applyManagedBlock('', STANDARD_BLOCK, HEADINGS)
  assert.ok(result.content.includes('## Orquestração de modelos'))
})

test('sessão: env da base e hook de retoma entram no settings sem duplicar nem apagar o resto', function () {
  const settings = {
    env: { MCP_TIMEOUT: '60000', CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' },
    hooks: { UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'outro' }] }], Stop: [{ hooks: [] }] },
  }
  const once = applySessionSettings(settings, base.env, 'node "/x/hooks/resume-guard.mjs"')
  assert.equal(once.settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '25')
  assert.equal(once.settings.env.MCP_TIMEOUT, '60000')
  assert.equal(once.settings.hooks.UserPromptSubmit.length, 2)
  assert.ok(once.settings.hooks.Stop)
  assert.deepEqual(once.changes, { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: { previous: '50', applied: '25' } }, hook: true })
  const twice = applySessionSettings(once.settings, base.env, 'node "/x/hooks/resume-guard.mjs"')
  assert.equal(twice.settings.hooks.UserPromptSubmit.length, 2, 'idempotente')
  assert.deepEqual(twice.changes, { env: {}, hook: false })
  assert.equal(settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '50', 'não muta o original')
  assert.equal(applySessionSettings({}, {}, null).settings.hooks, undefined, 'sem hook disponível não regista nada')
})

test('sessão: um valor escolhido pela pessoa fica; só falta ou o 50 antigo são trocados', function () {
  assert.equal(applySessionSettings({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '30' } }, base.env, null).settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '30')
  assert.equal(applySessionSettings({}, base.env, null).settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '25')
})

test('sessão: hook noutro caminho é actualizado, e duplicados colapsam num', function () {
  const settings = { hooks: { UserPromptSubmit: [
    { hooks: [{ type: 'command', command: 'node "/velho/resume-guard.mjs"', timeout: 5 }, { type: 'command', command: 'outro' }] },
    { hooks: [{ type: 'command', command: 'node "/outro-velho/resume-guard.mjs"' }] },
  ] } }
  const result = applySessionSettings(settings, {}, 'node "/novo/hooks/resume-guard.mjs"')
  const commands = result.settings.hooks.UserPromptSubmit.flatMap(function (entry) { return entry.hooks.map(function (hook) { return hook.command }) })
  assert.deepEqual(commands, ['node "/novo/hooks/resume-guard.mjs"', 'outro'])
  assert.equal(result.changes.hook, false)
})

test('rollback: repõe o env anterior e tira o hook de retoma', function () {
  const applied = applySessionSettings({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' }, hooks: { UserPromptSubmit: [{ hooks: [{ command: 'outro' }] }] } }, base.env, 'node "/x/resume-guard.mjs"')
  const reverted = revertSessionSettings(applied.settings, applied.changes)
  assert.equal(reverted.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '50')
  assert.deepEqual(reverted.hooks.UserPromptSubmit, [{ hooks: [{ command: 'outro' }] }])
  const fresh = applySessionSettings({}, base.env, 'node "/x/resume-guard.mjs"')
  const freshReverted = revertSessionSettings(fresh.settings, fresh.changes)
  assert.equal('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE' in freshReverted.env, false)
  assert.equal(freshReverted.hooks.UserPromptSubmit, undefined)
})

test('CLAUDE.md que só importa o global (perfil do Orca) não recebe o bloco', function () {
  assert.equal(importsGlobalClaudemd('@~/.claude/CLAUDE.md\n', false), true)
  assert.equal(importsGlobalClaudemd('@~/.claude/CLAUDE.md\n', true), false)
  assert.equal(importsGlobalClaudemd('# Instruções\n@~/.claude/CLAUDE.md\n', false), false)
})

test('rollback nunca apaga nem troca um valor que a pessoa mudou depois de instalar', function () {
  const fresh = applySessionSettings({}, base.env, null)
  const userChanged = Object.assign({}, fresh.settings, { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '30' } })
  assert.equal(revertSessionSettings(userChanged, fresh.changes).env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '30')

  const from50 = applySessionSettings({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' } }, base.env, null)
  const changedAgain = Object.assign({}, from50.settings, { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '40' } })
  assert.equal(revertSessionSettings(changedAgain, from50.changes).env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '40')

  // Estado escrito pela 2.7.1 (só o valor anterior): continua a repor quando nada mudou.
  assert.equal(revertSessionSettings({ env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '25' } }, { env: { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '50' } }, base.env).env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE, '50')
})
