#!/usr/bin/env node
// Instalador de perfis de orquestração.
//
// Não se corre directamente: o profile.sh descarrega este ficheiro e o render.mjs
// para uma pasta temporária e chama `node apply.mjs`. Aqui só há leitura, escrita
// e rede — a montagem dos blocos vive toda no render.mjs, partilhada com o site.

import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, readdirSync, rmSync, realpathSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'

import {
  resolveProfile,
  renderAgentFiles,
  renderClaudemdBlock,
  managedHeadings,
} from './render.mjs'

const BLOCK_START = '<!-- perfil:início -->'
const BLOCK_END = '<!-- perfil:fim -->'

const SCHEMA_SUPPORTED = 1

const claudeDirectory = process.env.CLAUDE_CONFIG_DIR || join(homedir(), '.claude')
const agentsDirectory = join(claudeDirectory, 'agents')
const statePath = join(claudeDirectory, 'profile-state.json')
const resolvedPath = join(claudeDirectory, 'profile-resolved.json')
const previousResolvedPath = join(claudeDirectory, 'profile-resolved.prev.json')
const claudemdPath = join(claudeDirectory, 'CLAUDE.md')
const settingsPath = join(claudeDirectory, 'settings.json')
const resumeGuardPath = join(claudeDirectory, 'hooks', 'resume-guard.mjs')
// Barras normais: o comando corre em bash (macOS, Linux, Git Bash) e em cmd.
const resumeGuardCommand = `node "${resumeGuardPath.replace(/\\/g, '/')}"`

const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh']

// ---------------------------------------------------------------- utilitários

function readJsonFileIfExists (path) {
  if (!existsSync(path)) return null
  // Um BOM (Notepad, PowerShell 5) rebenta o JSON.parse.
  return JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
}

// UTF-8 sem BOM e LF. Um BOM antes do `---` invalida o frontmatter em silêncio,
// e o CRLF do Windows suja o diff contra o que o site publica.
function writeTextFile (path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content.replace(/\r\n/g, '\n'), { encoding: 'utf8' })
}

function timestampWithOffset (now) {
  const offsetMinutes = -now.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const pad = function (value) { return String(Math.floor(Math.abs(value))).padStart(2, '0') }
  return (
    now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
    'T' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()) +
    sign + pad(offsetMinutes / 60) + ':' + pad(offsetMinutes % 60)
  )
}

function checkSchema (document, label) {
  if (document.schema !== SCHEMA_SUPPORTED) {
    throw new Error(
      `${label} usa schema ${document.schema}; este instalador só sabe ler ${SCHEMA_SUPPORTED}. ` +
      'Actualiza o instalador em vez de adivinhar o formato.'
    )
  }
}

// ------------------------------------------------------- bloco gerido no CLAUDE.md

/**
 * Substitui o bloco gerido, preservando tudo o resto do ficheiro.
 *
 * Três casos, por ordem:
 *   1. já tem marcadores  -> substitui entre eles
 *   2. tem as secções sem marcadores (o que o site publicava antes) -> envolve e substitui
 *   3. não tem nada       -> acrescenta no fim
 *
 * O caso 2 é o que evita ficar com duas políticas contraditórias no mesmo ficheiro.
 */
export function applyManagedBlock (existingContent, block, headings) {
  const wrapped = `${BLOCK_START}\n${block}\n${BLOCK_END}`

  const startIndex = existingContent.indexOf(BLOCK_START)
  const endIndex = existingContent.indexOf(BLOCK_END)
  if (startIndex !== -1 && endIndex !== -1) {
    return {
      content: existingContent.slice(0, startIndex) + wrapped + existingContent.slice(endIndex + BLOCK_END.length),
      mode: 'substituído',
    }
  }

  const lines = existingContent.split('\n')
  const firstHeading = `## ${headings[0]}`
  const sectionStart = lines.findIndex(function (line) { return line.trim() === firstHeading })

  if (sectionStart !== -1) {
    // Fim = primeiro título de nível 2 que já não pertence ao bloco gerido.
    let sectionEnd = lines.length
    for (let index = sectionStart + 1; index < lines.length; index += 1) {
      const line = lines[index]
      if (!line.startsWith('## ')) continue
      if (headings.includes(line.slice(3).trim())) continue
      sectionEnd = index
      break
    }

    const before = lines.slice(0, sectionStart).join('\n')
    const after = lines.slice(sectionEnd).join('\n')
    return {
      content: `${before}${wrapped}\n\n${after}`,
      mode: 'migrado de secção sem marcadores',
    }
  }

  const separator = existingContent.endsWith('\n') ? '\n' : '\n\n'
  return { content: existingContent + separator + wrapped + '\n', mode: 'acrescentado no fim' }
}

// ------------------------------------------------------- agentes obsoletos e effort

/**
 * Agentes que a instalação anterior escreveu e que o perfil novo já não tem.
 * Só dentro da pasta de agentes: o profile-state.json é editável à mão.
 */
export function staleAgentFiles (previousFiles, plannedPaths, agentsDirectoryPath) {
  if (!previousFiles) return []
  const planned = new Set(plannedPaths.map(function (path) { return resolve(path).toLowerCase() }))
  const insideAgents = resolve(agentsDirectoryPath).toLowerCase() + (process.platform === 'win32' ? '\\' : '/')

  return previousFiles.filter(function (path) {
    const normalized = resolve(path).toLowerCase()
    return normalized.startsWith(insideAgents) && !planned.has(normalized)
  })
}

/**
 * Effort do modelo principal. Vai para modelSettings.<id>.effortLevel — um effortLevel
 * no topo do settings.json já não se aplica aos modelos 5.5. Devolve um objecto novo.
 */
export function applyMainEffort (settings, mainEffort) {
  if (!EFFORT_LEVELS.includes(mainEffort.level)) {
    throw new Error(`effort "${mainEffort.level}" inválido; aceites: ${EFFORT_LEVELS.join(', ')}`)
  }

  const modelSettings = Object.assign({}, settings.modelSettings)
  modelSettings[mainEffort.model] = Object.assign({}, modelSettings[mainEffort.model], { effortLevel: mainEffort.level })

  return Object.assign({}, settings, { modelSettings })
}

// Valores que o instalador pôs em versões anteriores e pode substituir. Qualquer outro
// valor foi escolha de quem usa a máquina e fica.
const REPLACEABLE_ENV_VALUES = { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: ['50'] }

function isResumeGuardHook (hook) {
  return String((hook && hook.command) || '').includes('resume-guard.mjs')
}

/**
 * Variáveis de ambiente da base e o hook de retoma em UserPromptSubmit.
 * Devolve { settings, changes }: `changes.env[nome]` = { previous, applied } — o valor de
 * antes (null = não existia) e o que o instalador pôs; `changes.hook` diz se o hook foi
 * acrescentado. É o que o --rollback desfaz. Um hook já registado noutro caminho é actualizado, não duplicado.
 */
export function applySessionSettings (settings, env, hookCommand) {
  const nextEnv = Object.assign({}, settings.env)
  const changes = { env: {}, hook: false }

  for (const [name, value] of Object.entries(env)) {
    const current = nextEnv[name]
    const replaceable = current === undefined || (REPLACEABLE_ENV_VALUES[name] || []).includes(String(current))
    if (!replaceable || String(current) === String(value)) continue
    changes.env[name] = { previous: current === undefined ? null : current, applied: value }
    nextEnv[name] = value
  }

  const result = Object.assign({}, settings, { env: nextEnv })
  if (!hookCommand) return { settings: result, changes }

  let found = false
  const entries = []
  for (const entry of (settings.hooks && settings.hooks.UserPromptSubmit) || []) {
    const kept = []
    for (const hook of entry.hooks || []) {
      if (!isResumeGuardHook(hook)) { kept.push(hook); continue }
      if (found) continue
      found = true
      kept.push(Object.assign({}, hook, { command: hookCommand }))
    }
    if (kept.length > 0) entries.push(Object.assign({}, entry, { hooks: kept }))
  }
  if (!found) {
    entries.push({ hooks: [{ type: 'command', command: hookCommand, timeout: 5 }] })
    changes.hook = true
  }

  result.hooks = Object.assign({}, settings.hooks, { UserPromptSubmit: entries })
  return { settings: result, changes }
}

// A 2.7.1 guardava só o valor anterior; o aplicado era o env do perfil instalado.
function normalizeEnvChange (change, installedEnv, name) {
  if (change && typeof change === 'object') return change
  return { previous: change === undefined ? null : change, applied: installedEnv && installedEnv[name] }
}

/**
 * Desfaz o applySessionSettings: repõe as variáveis e tira o hook de retoma. Uma variável
 * só volta atrás se ainda tiver o valor que o instalador pôs — se a pessoa a mudou
 * depois, a escolha é dela e fica.
 */
export function revertSessionSettings (settings, changes, installedEnv) {
  const result = Object.assign({}, settings)

  if (changes && changes.env) {
    const env = Object.assign({}, settings.env)
    for (const [name, recorded] of Object.entries(changes.env)) {
      const change = normalizeEnvChange(recorded, installedEnv, name)
      if (change.applied === undefined || String(env[name]) !== String(change.applied)) continue
      if (change.previous === null) delete env[name]
      else env[name] = change.previous
    }
    result.env = env
  }

  if (settings.hooks && settings.hooks.UserPromptSubmit) {
    const entries = settings.hooks.UserPromptSubmit
      .map(function (entry) { return Object.assign({}, entry, { hooks: (entry.hooks || []).filter(function (hook) { return !isResumeGuardHook(hook) }) }) })
      .filter(function (entry) { return entry.hooks.length > 0 })
    const hooks = Object.assign({}, settings.hooks, { UserPromptSubmit: entries })
    if (entries.length === 0) delete hooks.UserPromptSubmit
    result.hooks = hooks
  }

  return result
}

/** A instalação mais antiga ganha: é ela que tem o valor de antes do instalador. */
function mergeSettingsChanges (older, newer, installedEnv) {
  if (!older) return newer
  const env = Object.assign({}, newer.env)
  for (const [name, change] of Object.entries(older.env || {})) env[name] = normalizeEnvChange(change, installedEnv, name)
  return { env, hook: Boolean(older.hook || newer.hook) }
}

/**
 * O perfil do Orca tem um CLAUDE.md que só importa o global. Escrever lá o bloco
 * duplicava-o em todas as sessões do Orca — o global já o leva.
 */
export function importsGlobalClaudemd (content, isGlobalDirectory) {
  return !isGlobalDirectory && /^\s*@~\/\.claude\/CLAUDE\.md\s*$/.test(content)
}

function claudemdOnlyImportsGlobal () {
  const content = existsSync(claudemdPath) ? readFileSync(claudemdPath, 'utf8') : ''
  return importsGlobalClaudemd(content, resolve(claudeDirectory) === resolve(homedir(), '.claude'))
}

// ---------------------------------------------------------------- rede / origem

async function fetchJson (baseUrl, path) {
  const response = await fetch(`${baseUrl}${path}`)
  if (!response.ok) throw new Error(`${path} devolveu ${response.status}`)
  return response.json()
}

async function loadFromSite (baseUrl, profileId) {
  const index = await fetchJson(baseUrl, '/profiles/index.json')
  checkSchema(index, 'index.json')

  const listed = index.profiles.find(function (entry) { return entry.id === profileId })
  if (!listed) {
    throw new Error(`perfil "${profileId}" não existe. Publicados: ${index.profiles.map(function (entry) { return entry.id }).join(', ')}`)
  }

  const [base, profile, quotaPolicy] = await Promise.all([
    fetchJson(baseUrl, '/profiles/base.json'),
    fetchJson(baseUrl, `/profiles/${profileId}.json`),
    fetchJson(baseUrl, '/profiles/quota-policy.json'),
  ])

  checkSchema(base, 'base.json')
  checkSchema(profile, `${profileId}.json`)
  checkSchema(quotaPolicy, 'quota-policy.json')

  // O deploy copia ficheiro a ficheiro e nunca apaga: um index novo pode chegar antes
  // do perfil. Recusar é melhor do que instalar uma mistura das duas versões.
  if (profile.version !== listed.version) {
    throw new Error(
      `${profileId}.json está na versão ${profile.version} mas o index anuncia ${listed.version}. ` +
      'Deploy a meio — tenta daqui a um minuto.'
    )
  }

  return { base, profile, quotaPolicy, headings: managedHeadings(base) }
}

// ---------------------------------------------------------------- plano de escrita

function buildPlan (base, profile, quotaPolicy) {
  const resolved = resolveProfile(base, profile)
  const agentFiles = renderAgentFiles(resolved)

  const writes = Object.entries(agentFiles).map(function ([agentName, content]) {
    return { path: join(agentsDirectory, `${agentName}.md`), content }
  })

  return {
    resolved,
    quotaPolicy,
    claudemdBlock: renderClaudemdBlock(resolved),
    writes,
  }
}

function describePlan (plan, currentState) {
  const current = currentState && currentState.current
  const lines = []

  lines.push(
    `Perfil actual: ${current ? current.id + ' ' + current.version : '(nenhum registado)'}` +
    `   →   ${plan.resolved.id} ${plan.resolved.version}`
  )
  const currentPolicy = currentState && currentState.quota_policy ? currentState.quota_policy.version : '(nenhuma)'
  lines.push(`Quota-policy:  ${currentPolicy} → ${plan.quotaPolicy.version}`)
  lines.push('')
  lines.push('Vai alterar:')
  for (const write of plan.writes) lines.push(`  ${write.path}`)
  const stale = staleAgentFiles(currentState && currentState.files, plan.writes.map(function (write) { return write.path }), agentsDirectory)
  for (const path of stale) lines.push(`  ${path}  (removido — já não faz parte do perfil)`)
  if (claudemdOnlyImportsGlobal()) lines.push(`  (${claudemdPath} não muda: só importa o global)`)
  else lines.push(`  bloco ${BLOCK_START} de ${claudemdPath}`)
  const effortNote = plan.resolved.mainEffort ? `modelSettings.${plan.resolved.mainEffort.model}.effortLevel = ${plan.resolved.mainEffort.level}, ` : ''
  const envNote = Object.entries(plan.resolved.env || {}).map(function ([name, value]) { return `env.${name} = ${value}, ` }).join('')
  lines.push(`  ${settingsPath}  (só ${effortNote}${envNote}hook de retoma em UserPromptSubmit; com cópia de segurança)`)
  lines.push(`  ${resumeGuardPath}`)
  lines.push(`  ${statePath}`)
  lines.push(`  ${resolvedPath}`)
  if (existsSync(claudemdPath)) lines.push(`  (cópia de segurança do CLAUDE.md actual)`)
  lines.push('')
  lines.push('Não altera:')
  lines.push(`  resto de ${claudemdPath}`)
  for (const untouched of untouchedNeighbours()) lines.push(`  ${untouched}`)

  return lines.join('\n')
}

// Aquilo por que uma pessoa se preocupa antes de correr um instalador numa máquina
// que já tem configuração. Ordem alfabética empurrava estes para fora do corte e
// mostrava `cache/` em vez de `settings.json` — a lista ficava verdadeira e inútil.
const REASSURING_ENTRIES = [
  'settings.local.json', '.mcp.json', 'skills', 'plugins', 'hooks', 'commands',
]

/**
 * O que fica intacto ao lado do que se escreve. Derivado do que existe na pasta,
 * não de uma lista fixa — uma lista fixa mente no dia em que o instalador crescer.
 */
function untouchedNeighbours () {
  // settings.json conta como escrito: muda uma chave, e dizer «intacto» seria mentira.
  const written = new Set([
    'agents', 'CLAUDE.md', 'settings.json', 'profile-state.json', 'profile-resolved.json', 'profile-resolved.prev.json',
  ])

  if (!existsSync(claudeDirectory)) return []

  const present = readdirSync(claudeDirectory).filter(function (entry) { return !written.has(entry) })

  const priority = REASSURING_ENTRIES.filter(function (entry) { return present.includes(entry) })
  const remaining = present
    .filter(function (entry) { return !priority.includes(entry) && !entry.startsWith('.') })
    .sort()

  const shown = priority.concat(remaining).slice(0, 10)
  const hidden = priority.length + remaining.length - shown.length

  const paths = shown.map(function (entry) { return join(claudeDirectory, entry) })
  // Nunca deixar o corte parecer cobertura completa.
  if (hidden > 0) paths.push(`(e mais ${hidden} entradas, todas intactas)`)

  return paths
}

function backupExistingAgents (stamp) {
  if (!existsSync(agentsDirectory)) return null

  const existing = readdirSync(agentsDirectory).filter(function (entry) { return entry.endsWith('.md') })
  if (existing.length === 0) return null

  const backupDirectory = join(agentsDirectory, `.bak-${stamp}`)
  mkdirSync(backupDirectory, { recursive: true })
  for (const entry of existing) copyFileSync(join(agentsDirectory, entry), join(backupDirectory, entry))

  return backupDirectory
}

function install (plan, currentState, now) {
  const stamp = timestampWithOffset(now).replace(/[:+]/g, '-')
  const backupDirectory = backupExistingAgents(stamp)

  for (const write of plan.writes) writeTextFile(write.path, write.content)

  // Já estão no .bak-<stamp> acima; ficar com eles duplicava agentes renomeados.
  const removedAgents = staleAgentFiles(
    currentState && currentState.files,
    plan.writes.map(function (write) { return write.path }),
    agentsDirectory
  ).filter(function (path) { return existsSync(path) })
  for (const path of removedAgents) rmSync(path)

  // O hook viaja ao lado deste ficheiro (o profile.sh descarrega-o); sem ele, não se regista.
  const resumeGuardSource = join(dirname(fileURLToPath(import.meta.url)), 'resume-guard.mjs')
  const hasResumeGuard = existsSync(resumeGuardSource)
  if (hasResumeGuard) writeTextFile(resumeGuardPath, readFileSync(resumeGuardSource, 'utf8'))

  // Uma cópia por perfil, a de antes da primeira corrida — é essa que vale a pena ter.
  // Escrevê-la em cada corrida guardava só o que o próprio instalador tinha escrito.
  let settingsBackupPath = null
  let settings = readJsonFileIfExists(settingsPath) || {}
  const settingsBackupCandidate = join(claudeDirectory, 'settings.json.bak-perfil')
  if (existsSync(settingsPath) && !existsSync(settingsBackupCandidate)) {
    copyFileSync(settingsPath, settingsBackupCandidate)
    settingsBackupPath = settingsBackupCandidate
  }
  if (plan.resolved.mainEffort) settings = applyMainEffort(settings, plan.resolved.mainEffort)

  const previousChanges = (currentState && currentState.settingsChanges) || null
  let settingsChanges = null
  // Repor um perfil anterior à 1.2 (sem `env`) desfaz env e hook; repor um 1.2 mantém-nos.
  if (plan.rollback && plan.resolved.env === undefined) {
    settings = revertSessionSettings(settings, previousChanges, plan.installedEnv)
  } else {
    const session = applySessionSettings(settings, plan.resolved.env || {}, hasResumeGuard ? resumeGuardCommand : null)
    settings = session.settings
    settingsChanges = mergeSettingsChanges(previousChanges, session.changes, plan.installedEnv)
  }
  writeTextFile(settingsPath, JSON.stringify(settings, null, 2) + '\n')

  const existingClaudemd = existsSync(claudemdPath) ? readFileSync(claudemdPath, 'utf8') : ''
  let claudemdBackupPath = null
  let claudemdMode = 'não mexido (só importa o global)'
  if (!claudemdOnlyImportsGlobal()) {
    // O CLAUDE.md é escrito à mão e não vive em nenhum repositório. A migração da secção
    // sem marcadores é a operação mais destrutiva deste instalador: guardar antes.
    if (existingClaudemd) {
      claudemdBackupPath = join(claudeDirectory, `CLAUDE.md.bak-${stamp}`)
      writeTextFile(claudemdBackupPath, existingClaudemd)
    }

    const applied = applyManagedBlock(existingClaudemd, plan.claudemdBlock, plan.headings)
    writeTextFile(claudemdPath, applied.content)
    claudemdMode = applied.mode
  }

  if (existsSync(resolvedPath)) copyFileSync(resolvedPath, previousResolvedPath)
  writeTextFile(resolvedPath, JSON.stringify({ resolved: plan.resolved, quotaPolicy: plan.quotaPolicy }, null, 2) + '\n')

  writeTextFile(statePath, JSON.stringify({
    schema: SCHEMA_SUPPORTED,
    current: { id: plan.resolved.id, version: plan.resolved.version },
    previous: currentState && currentState.current ? currentState.current : null,
    quota_policy: { version: plan.quotaPolicy.version },
    installed_at: timestampWithOffset(now),
    files: plan.writes.map(function (write) { return write.path }),
    settingsChanges,
  }, null, 2) + '\n')

  return { backupDirectory, claudemdBackupPath, claudemdMode, removedAgents, settingsBackupPath }
}

// ---------------------------------------------------------------- entrada

function parseArguments (argv) {
  const options = { profileId: null, dryRun: false, rollback: false, baseUrl: 'https://skills.criativatek.com' }

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index]
    if (argument === '--profile') options.profileId = argv[++index]
    else if (argument === '--dry-run') options.dryRun = true
    else if (argument === '--rollback') options.rollback = true
    else if (argument === '--base-url') options.baseUrl = argv[++index]
  }

  return options
}

async function main () {
  const options = parseArguments(process.argv.slice(2))

  // Antes de escrever o que quer que seja: um settings.json estragado a meio da instalação
  // deixava o perfil com metade das coisas.
  try {
    readJsonFileIfExists(settingsPath)
  } catch (error) {
    throw new Error(`${settingsPath} não é JSON válido (${error.message}). Este perfil fica por instalar — corrige o ficheiro e corre outra vez.`)
  }

  const currentState = readJsonFileIfExists(statePath)
  const now = new Date()

  if (options.rollback) {
    const previous = readJsonFileIfExists(previousResolvedPath)
    if (!previous) {
      // Num PC com vários perfis, um que só teve uma instalação não pode fazer falhar os outros.
      console.log('Só houve uma instalação neste perfil — nada para repor.')
      return
    }

    // Sem rede: repõe do que ficou em disco na instalação anterior.
    const plan = {
      rollback: true,
      installedEnv: ((readJsonFileIfExists(resolvedPath) || {}).resolved || {}).env,
      resolved: previous.resolved,
      quotaPolicy: previous.quotaPolicy,
      claudemdBlock: renderClaudemdBlock(previous.resolved),
      headings: managedHeadings({ claudemd: previous.resolved.claudemd }),
      writes: Object.entries(renderAgentFiles(previous.resolved)).map(function ([agentName, content]) {
        return { path: join(agentsDirectory, `${agentName}.md`), content }
      }),
    }

    if (options.dryRun) {
      console.log(describePlan(plan, currentState))
      return
    }

    const outcome = install(plan, currentState, now)
    console.log(`Reposto o perfil ${plan.resolved.id} ${plan.resolved.version}.`)
    console.log(`CLAUDE.md: bloco ${outcome.claudemdMode}.`)
  if (outcome.claudemdBackupPath) console.log(`CLAUDE.md anterior guardado em ${outcome.claudemdBackupPath}`)
    console.log('\nSó produz efeito em sessão nova — o CLAUDE.md é lido no arranque e os agentes ao spawn.')
    return
  }

  if (!options.profileId) throw new Error('falta --profile <id> (ou --rollback)')

  const loaded = await loadFromSite(options.baseUrl, options.profileId)
  const plan = buildPlan(loaded.base, loaded.profile, loaded.quotaPolicy)
  plan.headings = loaded.headings
  plan.installedEnv = ((readJsonFileIfExists(resolvedPath) || {}).resolved || {}).env

  if (options.dryRun) {
    console.log(describePlan(plan, currentState))
    console.log('\n(--dry-run: nada foi escrito)')
    return
  }

  const outcome = install(plan, currentState, now)

  console.log(`Instalado o perfil ${plan.resolved.name} ${plan.resolved.version}.`)
  if (outcome.backupDirectory) console.log(`Agentes anteriores guardados em ${outcome.backupDirectory}`)
  for (const path of outcome.removedAgents) console.log(`Removido (saiu do perfil): ${path}`)
  if (plan.resolved.mainEffort) {
    console.log(`Effort do modelo principal: ${plan.resolved.mainEffort.model} = ${plan.resolved.mainEffort.level}` +
      (outcome.settingsBackupPath ? ` (settings.json anterior em ${outcome.settingsBackupPath})` : ''))
  }
  console.log(`CLAUDE.md: bloco ${outcome.claudemdMode}.`)
  if (outcome.claudemdBackupPath) console.log(`CLAUDE.md anterior guardado em ${outcome.claudemdBackupPath}`)
  console.log('\nSó produz efeito em sessão nova — o CLAUDE.md é lido no arranque e os agentes ao spawn.')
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
