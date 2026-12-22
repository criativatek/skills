#!/usr/bin/env node
// Compara este PC com o manifesto (setup.json). Só lê: não escreve nem apaga nada.
//
//   node check.mjs                       # manifesto do site
//   node check.mjs --manifest setup.json # manifesto local
//   node check.mjs --json
//
// Para cada perfil (~/.claude e cada perfil do Orca) diz o que falta, o que precisa
// de decisão da pessoa e o que existe fora do manifesto. Nunca imprime valores de
// settings.json nem de .claude.json — só nomes de chaves — porque podem ter tokens.
// Depois, os bots do Orca: os de desenvolvimento que faltam e os que não têm
// «Como coordeno» no SOUL.md.

import { readFileSync, existsSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const BLOCK_START = '<!-- perfil:início -->'
const STALE_DAYS = 90

// ---------------------------------------------------------------- perfis

/** Pastas onde o Orca guarda perfis, por sistema. Pura, para se testar macOS em Windows. */
export function orcaProfileRoots ({ platform, home, appData }) {
  if (platform === 'win32') return appData ? [join(appData, 'orca', 'claude-profiles')] : []
  if (platform === 'darwin') return [join(home, 'Library', 'Application Support', 'orca', 'claude-profiles')]
  return [join(home, '.config', 'orca', 'claude-profiles')]
}

/**
 * O global e cada `<raiz>/<id>/home` do Orca. O global guarda os MCP de âmbito user em
 * ~/.claude.json (fora da pasta); um perfil com CLAUDE_CONFIG_DIR guarda-os lá dentro.
 */
export function detectProfiles ({ platform, home, appData }) {
  const profiles = [{ kind: 'global', dir: join(home, '.claude'), mcpFile: join(home, '.claude.json') }]
  for (const root of orcaProfileRoots({ platform, home, appData })) {
    if (!existsSync(root)) continue
    for (const entry of readdirSync(root).sort()) {
      const dir = join(root, entry, 'home')
      if (existsSync(dir)) profiles.push({ kind: 'orca', dir, mcpFile: join(dir, '.claude.json') })
    }
  }
  return profiles
}

// ---------------------------------------------------------------- leitura

function readJson (path) {
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''))
  } catch (error) {
    return { __invalid: error.message }
  }
}

function readText (path) {
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

export function semverAtLeast (version, minimum) {
  const parse = function (value) { return String(value || '0').replace(/^v/, '').split('.').map(Number) }
  const left = parse(version)
  const right = parse(minimum)
  for (let index = 0; index < 3; index += 1) {
    if ((left[index] || 0) !== (right[index] || 0)) return (left[index] || 0) > (right[index] || 0)
  }
  return true
}

function getPath (object, dottedPath) {
  return dottedPath.split('.').reduce(function (value, key) { return value == null ? undefined : value[key] }, object)
}

// ---------------------------------------------------------------- comparação

function snapshot (profile, home) {
  return {
    profile,
    home,
    settings: readJson(join(profile.dir, 'settings.json')) || {},
    mcp: readJson(profile.mcpFile) || {},
    state: readJson(join(profile.dir, 'profile-state.json')),
    claudemd: readText(join(profile.dir, 'CLAUDE.md')),
    resolved: readJson(join(profile.dir, 'profile-resolved.json')),
    // Onde o `npx skills add -g` regista de que repo veio cada skill (macOS e Windows).
    skillLock: (readJson(join(home, '.agents', '.skill-lock.json')) || {}).skills || {},
    isGlobal: resolve(profile.dir) === resolve(home, '.claude'),
  }
}

/**
 * Devolve null se passa, o texto do que falta, ou { review } quando existe com um valor
 * diferente do pedido — um valor posto à mão é da pessoa e só muda com o sim dela.
 * Só se mostram valores de chaves conhecidas e sem segredos (env do manifesto, effort).
 */
function runCheck (check, snap) {
  const dir = snap.profile.dir
  switch (check.type) {
    case 'node':
      return semverAtLeast(process.versions.node, check.min) ? null : `node ${process.versions.node} < ${check.min}`
    case 'file':
      return existsSync(join(dir, check.path)) ? null : `${check.path} não existe`
    case 'profileVersion': {
      const current = snap.state && snap.state.current
      if (!current) return 'nenhum perfil instalado (profile-state.json)'
      return semverAtLeast(current.version, check.min) ? null : `perfil ${current.id} ${current.version} < ${check.min}`
    }
    case 'claudemdBlock':
      if (snap.claudemd.includes(BLOCK_START)) return null
      // O perfil do Orca importa o global, que já leva o bloco (o mesmo teste do apply.mjs).
      if (!snap.isGlobal && /^\s*@~\/\.claude\/CLAUDE\.md\s*$/.test(snap.claudemd)) return null
      return `CLAUDE.md sem ${BLOCK_START}`
    case 'setting': {
      const value = getPath(snap.settings, check.path)
      if (value === undefined) return `settings.json sem ${check.path}`
      if (check.value !== undefined && String(value) !== String(check.value)) return { review: `${check.path} é ${value}, o manifesto diz ${check.value}` }
      return null
    }
    case 'effort': {
      const modelSettings = snap.settings.modelSettings || {}
      // O effort pedido é o do perfil instalado (profile-resolved.json); sem ele, basta existir.
      const wanted = snap.resolved && snap.resolved.resolved && snap.resolved.resolved.mainEffort
      if (wanted) {
        const level = modelSettings[wanted.model] && modelSettings[wanted.model].effortLevel
        if (!level) return `settings.json sem modelSettings.${wanted.model}.effortLevel`
        return level === wanted.level ? null : { review: `modelSettings.${wanted.model}.effortLevel é ${level}, o perfil diz ${wanted.level}` }
      }
      return Object.values(modelSettings).some(function (model) { return model && model.effortLevel }) ? null : 'settings.json sem modelSettings.<modelo>.effortLevel'
    }
    case 'hook': {
      const entries = snap.settings.hooks && snap.settings.hooks[check.event]
      const found = Array.isArray(entries) && entries.some(function (entry) {
        return Array.isArray(entry && entry.hooks) && entry.hooks.some(function (hook) { return String((hook && hook.command) || '').includes(check.contains) })
      })
      return found ? null : `sem hook ${check.event} com ${check.contains}`
    }
    case 'plugin':
      return (snap.settings.enabledPlugins || {})[check.id] === true ? null : `plugin ${check.id} não activo`
    case 'mcp':
      return (snap.mcp.mcpServers || {})[check.name] ? null : `MCP ${check.name} não registado (âmbito user)`
    case 'skill':
      return existsSync(join(dir, 'skills', check.name, 'SKILL.md')) ? null : `skill ${check.name} não instalada`
    default:
      return `tipo de verificação desconhecido: ${check.type}`
  }
}

/**
 * Compara um perfil com o manifesto.
 * missing  — o que falta (required/recommended): há trabalho a fazer
 * review   — o que precisa do sim da pessoa (remover, mudar âmbito, valor diferente)
 * optional — opcionais que não estão; só se dizem
 * extra    — MCP de âmbito user fora do manifesto; ficam como estão
 * stale    — skills sem actualização há mais de STALE_DAYS, por repo; só aviso
 */
export function compareProfile (manifest, profile, home) {
  const snap = snapshot(profile, home)
  const report = { dir: profile.dir, kind: profile.kind, installedProfile: null, invalid: [], missing: [], review: [], optional: [], extra: [], stale: [] }

  if (snap.state && snap.state.current) report.installedProfile = `${snap.state.current.id} ${snap.state.current.version}`
  if (snap.settings.__invalid) report.invalid.push('settings.json não é JSON válido')
  if (snap.mcp.__invalid) report.invalid.push(`${profile.mcpFile} não é JSON válido`)
  if (report.invalid.length > 0) return report

  for (const item of manifest.items) {
    if (item.scope === 'project') continue
    // O que é da máquina vive no global; o Orca vê-o por links.
    if (item.scope === 'machine' && !snap.isGlobal) continue

    const failed = []
    const conflicts = []
    for (const check of item.checks || []) {
      if (check.type === 'skillAbsent') {
        if (existsSync(join(profile.dir, 'skills', check.name))) conflicts.push(`skill ${check.name} instalada — remover?`)
        continue
      }
      const problem = runCheck(check, snap)
      if (problem && problem.review) conflicts.push(problem.review)
      else if (problem) failed.push(problem)
    }
    for (const skill of item.skills || []) {
      const problem = runCheck({ type: 'skill', name: skill.name }, snap)
      if (problem) { failed.push(problem); continue }
      // O nome não chega: outro repo pode ter uma skill com o mesmo nome. O npx skills
      // regista a origem no .skill-lock.json; sem registo não se diz nada.
      // Lock editado à mão ou de outro formato: entrada sem source em texto conta como sem registo.
      const installed = snap.skillLock[skill.name]
      const source = installed && typeof installed.source === 'string' ? installed.source : null
      const updated = installed ? Date.parse(installed.updatedAt) : NaN
      if (skill.source && source && source.toLowerCase() !== skill.source.toLowerCase()) {
        conflicts.push(`skill ${skill.name} instalada de ${source}, o manifesto diz ${skill.source} — reinstalar da origem do manifesto?`)
      } else if (source && Number.isFinite(updated) && updated < Date.now() - STALE_DAYS * 86400000) {
        // ponytail: só a idade, sem rede; se há mesmo versão nova di-lo o `npx skills check`.
        const since = new Date(updated).toISOString().slice(0, 10)
        const group = report.stale.find(function (entry) { return entry.source.toLowerCase() === source.toLowerCase() })
        if (!group) report.stale.push({ source, since, skills: [skill.name] })
        else {
          group.skills.push(skill.name)
          if (since < group.since) group.since = since
        }
      }
    }
    const currentOverrides = snap.settings.skillOverrides || {}
    for (const [name, value] of Object.entries(item.overrides || {})) {
      if (currentOverrides[name] === undefined) failed.push(`skillOverrides.${name} = ${value} em falta`)
      else if (currentOverrides[name] !== value) conflicts.push(`skillOverrides.${name} é ${currentOverrides[name]}, o manifesto diz ${value}`)
    }

    if (conflicts.length > 0) report.review.push({ id: item.id, title: item.title, details: conflicts })
    if (failed.length === 0) continue
    const entry = { id: item.id, title: item.title, level: item.level, via: item.install && item.install.via, details: failed }
    if (item.level === 'optional') report.optional.push(entry)
    else report.missing.push(entry)
  }

  // MCP de um só projecto em âmbito user: activo em todos os projectos, com as credenciais.
  const projectOnly = new Set(manifest.items.filter(function (item) { return item.kind === 'mcp' && item.mcpScope === 'project' }).map(function (item) { return item.id }))
  const userScoped = new Set(manifest.items.filter(function (item) { return item.kind === 'mcp' && item.mcpScope === 'user' }).map(function (item) { return item.id }))
  for (const name of Object.keys(snap.mcp.mcpServers || {}).sort()) {
    if (projectOnly.has(name)) report.review.push({ id: name, title: `MCP ${name}`, details: [`MCP ${name} é de projecto e está em âmbito user — mover para o projecto?`] })
    else if (!userScoped.has(name)) report.extra.push(name)
  }

  return report
}

export function nothingToDo (report) {
  return report.invalid.length === 0 && report.missing.length === 0 && report.review.length === 0
}

function formatReport (report) {
  const lines = [`== ${report.dir} (${report.kind})`]
  lines.push(`   perfil instalado: ${report.installedProfile || '(nenhum)'}`)
  for (const problem of report.invalid) lines.push(`   INVÁLIDO: ${problem} — corrigir à mão antes de mais nada`)
  if (nothingToDo(report)) lines.push('   Nada a fazer.')
  if (report.missing.length > 0) {
    lines.push('   Falta:')
    for (const entry of report.missing) {
      lines.push(`   - ${entry.id} (${entry.level}${entry.via ? ', via ' + entry.via : ''})`)
      for (const detail of entry.details) lines.push(`       ${detail}`)
    }
  }
  if (report.review.length > 0) {
    lines.push('   Precisa do sim da pessoa:')
    for (const entry of report.review) for (const detail of entry.details) lines.push(`   - ${detail}`)
  }
  if (report.optional.length > 0) lines.push(`   Opcional, não instalado: ${report.optional.map(function (entry) { return entry.id }).join(', ')}`)
  if (report.extra.length > 0) lines.push(`   MCP user fora do manifesto (ficam): ${report.extra.join(', ')}`)
  if (report.stale.length > 0) {
    lines.push(`   Sem actualização há mais de ${STALE_DAYS} dias (aviso; confirmar com \`npx skills check\`):`)
    const oldestFirst = [...report.stale].sort(function (left, right) { return left.since.localeCompare(right.since) })
    for (const entry of oldestFirst) lines.push(`   - ${entry.source} (desde ${entry.since}, ${entry.skills.length} skill${entry.skills.length === 1 ? '' : 's'})`)
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- bots do Orca

/**
 * Bots de desenvolvimento (setup.json → orca.projects) contra ~/.orca/bots/<pasta>/bot.json, pelo
 * nome, sem distinguir maiúsculas. Diz os que faltam e os que não têm «Como coordeno» no SOUL.md
 * (a secção, mesmo escrita à maneira do bot). Só lê: quem cria um bot é a pessoa, no cartão.
 */
export function compareBots (manifest, home) {
  const botsDir = join(home, '.orca', 'bots')
  const report = { dir: botsDir, found: existsSync(botsDir), missing: [], withoutBlock: [] }
  if (!manifest.orca || !report.found) return report

  const installed = new Map()
  for (const entry of readdirSync(botsDir).sort()) {
    const bot = readJson(join(botsDir, entry, 'bot.json'))
    if (bot && bot.name) installed.set(String(bot.name).toLowerCase(), join(botsDir, entry))
  }
  // O mesmo teste do soul.mjs: sem distinguir maiúsculas, com ou sem «:» no fim, CRLF incluído.
  const heading = new RegExp(`^\\uFEFF?${manifest.orca.coordinator.heading}\\s*:?\\s*$`, 'im')
  for (const project of manifest.orca.projects) {
    if (!project.bot) continue
    const dir = installed.get(project.bot.toLowerCase())
    if (!dir) report.missing.push({ bot: project.bot, project: project.name, repo: project.repo, purpose: project.purpose })
    else if (!heading.test(readText(join(dir, 'SOUL.md')))) report.withoutBlock.push({ bot: project.bot, dir })
  }
  return report
}

function formatBots (report) {
  const lines = [`== Bots do Orca (${report.dir})`]
  if (!report.found) lines.push('   Pasta não existe: Orca sem bots neste PC. Confirma com `orca bot list`.')
  else if (report.missing.length === 0 && report.withoutBlock.length === 0) lines.push('   Nada a fazer.')
  if (report.missing.length > 0) {
    lines.push('   Bot de desenvolvimento em falta:')
    for (const entry of report.missing) lines.push(`   - ${entry.bot} (projecto ${entry.project}${entry.repo ? ', ' + entry.repo : ''})`)
  }
  if (report.withoutBlock.length > 0) {
    lines.push('   Sem «Como coordeno» no SOUL.md:')
    for (const entry of report.withoutBlock) lines.push(`   - ${entry.bot} (${entry.dir})`)
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- entrada

async function loadManifest (argv) {
  const manifestIndex = argv.indexOf('--manifest')
  if (manifestIndex !== -1) return JSON.parse(readFileSync(argv[manifestIndex + 1], 'utf8'))
  const baseIndex = argv.indexOf('--base-url')
  const baseUrl = baseIndex !== -1 ? argv[baseIndex + 1] : 'https://skills.criativatek.com'
  const response = await fetch(`${baseUrl}/setup.json`)
  if (!response.ok) throw new Error(`${baseUrl}/setup.json devolveu ${response.status}`)
  return response.json()
}

async function main () {
  const argv = process.argv.slice(2)
  const manifest = await loadManifest(argv)
  if (manifest.schema !== 1) throw new Error(`setup.json usa schema ${manifest.schema}; este check só lê 1`)

  const home = homedir()
  const profiles = detectProfiles({ platform: process.platform, home, appData: process.env.APPDATA })
  const reports = profiles.map(function (profile) { return compareProfile(manifest, profile, home) })
  const bots = compareBots(manifest, home)

  if (argv.includes('--json')) {
    console.log(JSON.stringify({ manifest: manifest.version, platform: process.platform, profiles: reports, bots }, null, 2))
    return
  }
  console.log(`Manifesto ${manifest.version} · ${process.platform} · ${reports.length} perfis\n`)
  console.log(reports.map(formatReport).join('\n\n'))
  if (manifest.orca) console.log('\n' + formatBots(bots))
}

// Corre só quando chamado directamente. Compara caminhos reais: no macOS o mktemp -d dá
// /var/folders/…, link para /private/var/…, e o Node só resolve o link em import.meta.url.
function isEntryPoint () {
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))
  } catch (error) {
    return false
  }
}

if (isEntryPoint()) {
  main().catch(function (error) {
    console.error('erro: ' + error.message)
    process.exit(1)
  })
}
