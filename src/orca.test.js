// A parte do Orca: bots por projecto e o bloco «Como coordeno» no SOUL.md de cada um.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

import { compareBots } from '../public/install/check.mjs'
import { insertCoordinatorBlock } from '../public/install/soul.mjs'

const manifestPath = fileURLToPath(new URL('../public/setup.json', import.meta.url))
const manifestText = readFileSync(manifestPath, 'utf8')
const manifest = JSON.parse(manifestText)
const instructions = readFileSync(fileURLToPath(new URL('../public/setup.md', import.meta.url)), 'utf8')
const soulScript = fileURLToPath(new URL('../public/install/soul.mjs', import.meta.url))

function write (path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
}

// ---------------------------------------------------------------- manifesto

test('orca: cada projecto de desenvolvimento tem nome, bot e propósito; repo só o que se sabe', function () {
  const { projects, coordinator } = manifest.orca
  const names = projects.map(function (project) { return project.name })
  for (const expected of ['CONTARE', 'TEK_FOR_WINDOWS', 'backoffice', 'PLAANLY', 'simulador-electron', 'SERVER-MONITOR', 'AI-SPENDING', 'KARD2', 'TRACK2LAB', 'onzenas', 'xapp', 'HZLEVEL', 'impacto-hurizonte']) {
    assert.ok(names.includes(expected), `falta ${expected}`)
  }
  assert.equal(projects.find(function (project) { return project.name === 'PLAANLY' }).repo, 'criativatek/plaanly2')
  assert.equal(projects.find(function (project) { return project.name === 'TEK_FOR_WINDOWS' }).bot, 'TekMyWindows')
  assert.equal(projects.find(function (project) { return project.name === 'simulador-electron' }).bot, 'Simulare')
  for (const project of projects) {
    assert.ok((project.bot && project.purpose) || (project.bot === null && project.note), `${project.name}: bot e purpose, ou bot null com nota`)
    assert.ok(project.repo === null || /^criativatek\/[\w.-]+$/.test(project.repo), `${project.name}: repo`)
  }
  assert.equal(coordinator.heading, '## Como coordeno')
  assert.ok(coordinator.block.startsWith(coordinator.heading + '\n'))
})

test('orca: o bloco das regras é genérico e o modelo dos bots não se mexe', function () {
  const { block } = manifest.orca.coordinator
  assert.doesNotMatch(block, /Pedro|bot SKILLS|via o bot/)
  for (const model of ['claude-opus-5-5', 'claude-sonnet-5-5', 'haiku']) assert.ok(block.includes(model), model)
  assert.doesNotMatch(manifestText, /orca bot set/)
  assert.doesNotMatch(instructions, /orca bot set/)
})

test('setup.md: bots comparados com orca bot list/repo list, criados só por cartão, nota do VS Code no topo', function () {
  assert.match(instructions, /orca bot list/)
  assert.match(instructions, /orca repo list/)
  assert.match(instructions, /orca bot create --offer --name "<bot>" --purpose "<purpose>"/)
  assert.match(instructions, /nunca cria o bot sozinho|nunca crias o bot/i)
  const top = instructions.split('## Regras')[0]
  assert.match(top, /VS Code/)
  assert.match(top, /Sonnet/)
})

// ---------------------------------------------------------------- SOUL.md

const SOUL = '# PROJ\n\nAjudo.\n\n## How I work\n\n- leio\n\n## Never\n\n- Change anything.\n'

test('soul: bloco entra antes de «Never», o resto fica igual, segunda vez não muda nada', function () {
  const { block } = manifest.orca.coordinator
  const once = insertCoordinatorBlock(SOUL, block)
  assert.ok(once.indexOf('## Como coordeno') < once.indexOf('## Never'))
  assert.ok(once.startsWith('# PROJ\n\nAjudo.\n\n## How I work\n\n- leio\n\n'))
  assert.ok(once.endsWith('## Never\n\n- Change anything.\n'))
  assert.equal(insertCoordinatorBlock(once, block), once)
})

test('soul: sem «Never» vai para o fim; versão própria do bot conta como já lá estar', function () {
  const { block } = manifest.orca.coordinator
  const noNever = '# X\n\nAjudo.'
  assert.equal(insertCoordinatorBlock(noNever, block), '# X\n\nAjudo.\n\n' + block.trimEnd() + '\n')
  const own = SOUL.replace('## Never', '## Como coordeno\n\n- à minha maneira\n\n## Never')
  assert.equal(insertCoordinatorBlock(own, block), own)
})

test('soul.mjs: --dry-run não escreve; a sério faz cópia e é idempotente', function () {
  const botDir = mkdtempSync(join(tmpdir(), 'bot-'))
  write(join(botDir, 'SOUL.md'), SOUL)
  const run = function (...extra) { return execFileSync(process.execPath, [soulScript, '--manifest', manifestPath, '--bot', botDir, ...extra], { encoding: 'utf8' }) }

  run('--dry-run')
  assert.equal(readFileSync(join(botDir, 'SOUL.md'), 'utf8'), SOUL)
  assert.deepEqual(readdirSync(botDir), ['SOUL.md'])

  run()
  const after = readFileSync(join(botDir, 'SOUL.md'), 'utf8')
  assert.match(after, /## Como coordeno/)
  const backups = readdirSync(botDir).filter(function (name) { return name.startsWith('SOUL.md.bak-setup-') })
  assert.equal(backups.length, 1)
  assert.equal(readFileSync(join(botDir, backups[0]), 'utf8'), SOUL)

  assert.match(run(), /já tem/)
  assert.equal(readFileSync(join(botDir, 'SOUL.md'), 'utf8'), after)
  assert.equal(readdirSync(botDir).length, 2, 'a segunda corrida não faz outra cópia')
})

// ---------------------------------------------------------------- comparação

test('bots: diz que bots de desenvolvimento faltam e quais não têm o bloco', function () {
  const home = mkdtempSync(join(tmpdir(), 'bots-home-'))
  const botsDir = join(home, '.orca', 'bots')
  write(join(botsDir, 'contare', 'bot.json'), { name: 'CONTARE' })
  write(join(botsDir, 'contare', 'SOUL.md'), insertCoordinatorBlock(SOUL, manifest.orca.coordinator.block))
  write(join(botsDir, 'tmw', 'bot.json'), { name: 'tekmywindows' })
  write(join(botsDir, 'tmw', 'SOUL.md'), SOUL)
  write(join(botsDir, 'outro', 'bot.json'), { name: 'MARKETING' })

  const report = compareBots(manifest, home)
  assert.equal(report.found, true)
  assert.ok(!report.missing.some(function (entry) { return entry.bot === 'CONTARE' }))
  assert.ok(!report.missing.some(function (entry) { return entry.bot === 'TekMyWindows' }), 'nome sem distinguir maiúsculas')
  assert.ok(report.missing.some(function (entry) { return entry.bot === 'KARD2' }))
  assert.equal(report.missing.length, manifest.orca.projects.filter(function (project) { return project.bot }).length - 2)
  assert.deepEqual(report.withoutBlock, [{ bot: 'TekMyWindows', dir: join(botsDir, 'tmw') }])
})

test('bots: sem pasta do Orca não rebenta', function () {
  const report = compareBots(manifest, mkdtempSync(join(tmpdir(), 'sem-orca-')))
  assert.equal(report.found, false)
  assert.deepEqual(report.withoutBlock, [])
})

// ---------------------------------------------------------------- revisão do PR #4

test('manifesto: caminho dos bots no Windows com a barra (sem backspace)', function () {
  assert.equal(manifest.orca.botsDir.windows, '%USERPROFILE%\\.orca\\bots')
})

test('soul: SOUL.md com CRLF recebe o bloco em CRLF', function () {
  const crlf = SOUL.replace(/\n/g, '\r\n')
  const result = insertCoordinatorBlock(crlf, manifest.orca.coordinator.block)
  assert.match(result, /## Como coordeno/)
  assert.doesNotMatch(result, /[^\r]\n/, 'há LF sem CR')
  assert.equal(insertCoordinatorBlock(result, manifest.orca.coordinator.block), result)
})

test('soul: secção já lá com outra caixa ou dois pontos não se duplica (soul.mjs e check.mjs)', function () {
  const home = mkdtempSync(join(tmpdir(), 'caixa-'))
  const variants = ['## como coordeno', '## COMO COORDENO:', '## Como coordeno :']
  variants.forEach(function (heading, index) {
    const soul = SOUL.replace('## Never', `${heading}\n\n- à minha maneira\n\n## Never`)
    assert.equal(insertCoordinatorBlock(soul, manifest.orca.coordinator.block), soul, heading)
    write(join(home, '.orca', 'bots', `b${index}`, 'bot.json'), { name: manifest.orca.projects[index].bot })
    write(join(home, '.orca', 'bots', `b${index}`, 'SOUL.md'), soul)
  })
  assert.deepEqual(compareBots(manifest, home).withoutBlock, [])
})

test('soul: BOM seguido de «## Never» → bloco antes do Never, BOM fica no início', function () {
  const bom = '\uFEFF## Never\n\n- Change anything.\n'
  const result = insertCoordinatorBlock(bom, manifest.orca.coordinator.block)
  assert.ok(result.startsWith('\uFEFF## Como coordeno'))
  assert.ok(result.indexOf('## Como coordeno') < result.indexOf('## Never'))
})

test('soul.mjs: segunda escrita no mesmo dia faz outra cópia do estado actual', function () {
  const botDir = mkdtempSync(join(tmpdir(), 'bot2-'))
  const run = function () { return execFileSync(process.execPath, [soulScript, '--manifest', manifestPath, '--bot', botDir], { encoding: 'utf8' }) }
  write(join(botDir, 'SOUL.md'), SOUL)
  run()
  const second = SOUL.replace('Ajudo.', 'Ajudo noutra coisa.')
  write(join(botDir, 'SOUL.md'), second)
  run()
  const backups = readdirSync(botDir).filter(function (name) { return name.startsWith('SOUL.md.bak-setup-') })
  assert.equal(backups.length, 2)
  assert.deepEqual(backups.map(function (name) { return readFileSync(join(botDir, name), 'utf8') }).sort(), [SOUL, second].sort())
})

test('manifesto: SIMULARE (site de promoção) entra sem bot; compareBots ignora projectos sem bot', function () {
  const simulare = manifest.orca.projects.find(function (project) { return project.name === 'SIMULARE' })
  assert.ok(simulare, 'falta SIMULARE')
  assert.equal(simulare.repo, 'criativatek/simulare')
  assert.equal(simulare.bot, null)
  assert.ok(simulare.note)
  const home = mkdtempSync(join(tmpdir(), 'sem-bots-'))
  mkdirSync(join(home, '.orca', 'bots'), { recursive: true })
  const report = compareBots(manifest, home)
  assert.equal(report.missing.length, manifest.orca.projects.filter(function (project) { return project.bot }).length)
})

test('setup.md: sim explícito entre --dry-run e escrita; --bot sem ~ entre aspas; plano B sem cartão', function () {
  assert.match(instructions, /--dry-run[^]*?«sim» explícito/)
  assert.doesNotMatch(instructions, /--bot "~/)
  assert.match(instructions, /--bot "\$HOME\/\.orca\/bots\/<pasta>"/)
  assert.match(instructions, /não mostrar o cartão/)
  assert.match(instructions, /à mão no Orca/)
  assert.match(instructions, /[Nn]unca insistas/)
})
