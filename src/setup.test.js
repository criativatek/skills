// O manifesto (public/setup.json) e a comparação só de leitura (public/install/check.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

import { compareProfile, detectProfiles, nothingToDo, orcaProfileRoots } from '../public/install/check.mjs'

const manifestPath = fileURLToPath(new URL('../public/setup.json', import.meta.url))
const manifestText = readFileSync(manifestPath, 'utf8')
const manifest = JSON.parse(manifestText)

const CHECK_TYPES = ['node', 'file', 'profileVersion', 'claudemdBlock', 'setting', 'effort', 'hook', 'plugin', 'mcp', 'skill', 'skillAbsent']

// ---------------------------------------------------------------- manifesto

test('manifesto: cada entrada diz como se verifica e como se instala em macOS e Windows', function () {
  assert.equal(manifest.schema, 1)
  const ids = manifest.items.map(function (item) { return item.id })
  assert.equal(new Set(ids).size, ids.length, 'ids repetidos')

  for (const item of manifest.items) {
    assert.ok(['required', 'recommended', 'optional'].includes(item.level), `${item.id}: level`)
    assert.ok(['profile', 'machine', 'project'].includes(item.scope), `${item.id}: scope`)
    assert.ok(item.title && item.why && item.verify, `${item.id}: title, why, verify`)
    assert.ok(item.install && item.install.macos && item.install.windows, `${item.id}: install.macos e install.windows`)

    if (item.scope !== 'project') {
      const checkable = (item.checks || []).length + (item.skills || []).length + Object.keys(item.overrides || {}).length
      assert.ok(checkable > 0, `${item.id}: nada que a comparação possa verificar`)
    }
    for (const check of item.checks || []) assert.ok(CHECK_TYPES.includes(check.type), `${item.id}: tipo ${check.type}`)
  }
})

test('manifesto: MCP de projecto nunca em âmbito user; o de user instala-se com -s user', function () {
  for (const item of manifest.items.filter(function (entry) { return entry.kind === 'mcp' })) {
    assert.ok(['user', 'project'].includes(item.mcpScope), `${item.id}: mcpScope`)
    for (const command of [item.install.macos, item.install.windows]) {
      if (item.mcpScope === 'project') {
        assert.ok(!/-s user|--scope user/.test(command), `${item.id}: de projecto com -s user`)
        assert.equal(item.scope, 'project', `${item.id}: MCP de projecto não entra na preparação do PC`)
      } else {
        assert.match(command, /-s user/, `${item.id}`)
      }
    }
  }
})

test('manifesto: não tem segredos', function () {
  assert.doesNotMatch(manifestText, /ghp_[A-Za-z0-9]{10}|github_pat_|sk-ant-|sk-[A-Za-z0-9]{20}|Bearer [A-Za-z0-9_-]{20}|x-api-key/i)
})

test('manifesto: cada skill tem origem e uma linha de instalação com o nome dela', function () {
  const skills = manifest.items.find(function (item) { return item.id === 'skills' }).skills
  assert.ok(skills.length > 0)
  const conflicting = manifest.items.find(function (item) { return item.id === 'skills-em-conflito' }).checks.map(function (check) { return check.name })
  for (const skill of skills) {
    assert.ok(skill.source, `${skill.name}: source`)
    assert.match(skill.install, /^npx skills add \S+ (--skill (\S+) )?-g$/, skill.name)
    if (skill.install.includes('--skill')) assert.ok(skill.install.includes(`--skill ${skill.name} `), skill.name)
    assert.ok(!conflicting.includes(skill.name), `${skill.name} está nas skills em conflito`)
  }
})

// ---------------------------------------------------------------- perfis

test('perfis: macOS, Windows e Linux procuram o Orca no sítio certo', function () {
  assert.deepEqual(orcaProfileRoots({ platform: 'darwin', home: '/Users/ana' }), [join('/Users/ana', 'Library', 'Application Support', 'orca', 'claude-profiles')])
  assert.deepEqual(orcaProfileRoots({ platform: 'win32', home: 'C:\\Users\\ana', appData: 'C:\\Users\\ana\\AppData\\Roaming' }), [join('C:\\Users\\ana\\AppData\\Roaming', 'orca', 'claude-profiles')])
  assert.deepEqual(orcaProfileRoots({ platform: 'win32', home: 'C:\\Users\\ana' }), [])
  assert.deepEqual(orcaProfileRoots({ platform: 'linux', home: '/home/ana' }), [join('/home/ana', '.config', 'orca', 'claude-profiles')])
})

test('perfis: num Mac encontra o global e cada perfil do Orca, com o .claude.json de cada um', function () {
  const home = mkdtempSync(join(tmpdir(), 'mac-home-'))
  const orcaHome = join(home, 'Library', 'Application Support', 'orca', 'claude-profiles', 'abc', 'home')
  mkdirSync(orcaHome, { recursive: true })
  mkdirSync(join(home, 'Library', 'Application Support', 'orca', 'claude-profiles', 'sem-home'), { recursive: true })

  const profiles = detectProfiles({ platform: 'darwin', home })
  assert.deepEqual(profiles, [
    { kind: 'global', dir: join(home, '.claude'), mcpFile: join(home, '.claude.json') },
    { kind: 'orca', dir: orcaHome, mcpFile: join(orcaHome, '.claude.json') },
  ])
})

// ---------------------------------------------------------------- comparação

function write (path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
}

/** Um PC com tudo o que o manifesto pede (obrigatório e recomendado) nos dois perfis. */
function upToDateMachine () {
  const home = mkdtempSync(join(tmpdir(), 'pc-em-dia-'))
  const appData = join(home, 'AppData')
  const globalDir = join(home, '.claude')
  const orcaDir = join(appData, 'orca', 'claude-profiles', 'perfil1', 'home')

  for (const [dir, isGlobal] of [[globalDir, true], [orcaDir, false]]) {
    const settings = { enabledPlugins: {}, skillOverrides: {}, hooks: {} }
    const mcpServers = {}
    write(join(dir, 'CLAUDE.md'), isGlobal ? '# meu\n\n<!-- perfil:início -->\nbloco\n<!-- perfil:fim -->\n' : '@~/.claude/CLAUDE.md\n')

    for (const item of manifest.items) {
      if (item.scope === 'project' || item.level === 'optional') continue
      Object.assign(settings.skillOverrides, item.overrides)
      for (const skill of item.skills || []) write(join(dir, 'skills', skill.name, 'SKILL.md'), '---\n---\n')
      for (const check of item.checks || []) {
        if (check.type === 'file') write(join(dir, check.path), 'x')
        if (check.type === 'profileVersion') write(join(dir, 'profile-state.json'), { current: { id: 'standard', version: check.min } })
        if (check.type === 'setting') settings.env = { CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: '25' }
        if (check.type === 'effort') settings.modelSettings = { 'claude-opus-5-5': { effortLevel: 'medium' } }
        if (check.type === 'hook') settings.hooks[check.event] = [{ hooks: [{ type: 'command', command: `node "${check.contains}"` }] }]
        if (check.type === 'plugin') settings.enabledPlugins[check.id] = true
        if (check.type === 'mcp') mcpServers[check.name] = { type: 'http', url: 'https://exemplo' }
      }
    }
    // Um MCP pessoal fica de fora do manifesto e não é trabalho a fazer.
    mcpServers['pessoal'] = { type: 'http', url: 'https://exemplo' }
    write(join(dir, 'settings.json'), settings)
    write(isGlobal ? join(home, '.claude.json') : join(dir, '.claude.json'), { mcpServers })
  }
  return { home, appData }
}

function compareAll (home, appData) {
  return detectProfiles({ platform: 'win32', home, appData }).map(function (profile) { return compareProfile(manifest, profile, home) })
}

test('comparação: PC em dia → nada a fazer nos dois perfis', function () {
  const { home, appData } = upToDateMachine()
  const reports = compareAll(home, appData)

  assert.equal(reports.length, 2)
  for (const report of reports) {
    assert.deepEqual(report.missing, [], report.dir)
    assert.deepEqual(report.review, [], report.dir)
    assert.ok(nothingToDo(report), report.dir)
    assert.deepEqual(report.extra, ['pessoal'])
  }
})

test('comparação: perfil vazio → lista tudo o que é obrigatório ou recomendado', function () {
  const home = mkdtempSync(join(tmpdir(), 'pc-vazio-'))
  const appData = join(home, 'AppData')
  mkdirSync(join(appData, 'orca', 'claude-profiles', 'p', 'home'), { recursive: true })
  const [globalReport, orcaReport] = compareAll(home, appData)

  const expected = function (scopes) {
    return manifest.items
      .filter(function (item) { return scopes.includes(item.scope) && item.level !== 'optional' && item.id !== 'node' && item.id !== 'skills-em-conflito' })
      .map(function (item) { return item.id })
  }
  assert.deepEqual(globalReport.missing.map(function (entry) { return entry.id }), expected(['machine', 'profile']))
  assert.deepEqual(orcaReport.missing.map(function (entry) { return entry.id }), expected(['profile']), 'o que é da máquina só se vê no global')
  assert.ok(!nothingToDo(globalReport))
  assert.deepEqual(globalReport.optional.map(function (entry) { return entry.id }).sort(), manifest.items.filter(function (item) { return item.level === 'optional' && item.scope !== 'project' }).map(function (item) { return item.id }).sort())
})

test('comparação: o que precisa do sim da pessoa não passa por em dia', function () {
  const { home, appData } = upToDateMachine()
  const globalDir = join(home, '.claude')
  write(join(globalDir, 'skills', 'subagent-driven-development', 'SKILL.md'), 'x')
  const settings = JSON.parse(readFileSync(join(globalDir, 'settings.json'), 'utf8'))
  const [firstOverride] = Object.keys(settings.skillOverrides)
  settings.skillOverrides[firstOverride] = 'outro-valor'
  write(join(globalDir, 'settings.json'), settings)
  write(join(home, '.claude.json'), { mcpServers: { context7: {}, mysql: {} } })

  const [globalReport] = compareAll(home, appData)
  const details = globalReport.review.flatMap(function (entry) { return entry.details })
  assert.ok(details.some(function (detail) { return detail.includes('subagent-driven-development') }))
  assert.ok(details.some(function (detail) { return detail.includes(`skillOverrides.${firstOverride}`) }))
  assert.ok(details.some(function (detail) { return detail.includes('mysql') && detail.includes('âmbito user') }))
  assert.deepEqual(globalReport.missing, [])
  assert.ok(!nothingToDo(globalReport))
})

test('comparação: settings.json estragado para o perfil sem adivinhar', function () {
  const { home, appData } = upToDateMachine()
  write(join(home, '.claude', 'settings.json'), '{ não é json')
  const [globalReport] = compareAll(home, appData)
  assert.deepEqual(globalReport.invalid, ['settings.json não é JSON válido'])
  assert.ok(!nothingToDo(globalReport))
})

test('comparação: valor diferente do manifesto ou do perfil instalado vai para revisão', function () {
  const { home, appData } = upToDateMachine()
  const globalDir = join(home, '.claude')
  write(join(globalDir, 'profile-resolved.json'), { resolved: { mainEffort: { model: 'claude-opus-5-5', level: 'medium' } } })
  const settings = JSON.parse(readFileSync(join(globalDir, 'settings.json'), 'utf8'))
  settings.env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE = '70'
  settings.modelSettings['claude-opus-5-5'].effortLevel = 'xhigh'
  write(join(globalDir, 'settings.json'), settings)

  const [globalReport] = compareAll(home, appData)
  const details = globalReport.review.flatMap(function (entry) { return entry.details })
  assert.ok(details.some(function (detail) { return detail.includes('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE') && detail.includes('70') }), details.join(' | '))
  assert.ok(details.some(function (detail) { return detail.includes('effortLevel') && detail.includes('xhigh') }), details.join(' | '))
  assert.deepEqual(globalReport.missing, [])
})

test('comparação: hooks com forma inesperada não rebentam', function () {
  const { home, appData } = upToDateMachine()
  const globalDir = join(home, '.claude')
  const settings = JSON.parse(readFileSync(join(globalDir, 'settings.json'), 'utf8'))
  settings.hooks = { UserPromptSubmit: { hooks: 'x' } }
  write(join(globalDir, 'settings.json'), settings)
  const [globalReport] = compareAll(home, appData)
  assert.ok(globalReport.missing.some(function (entry) { return entry.id === 'hook-retoma' }))
})

test('setup.md: global sem CLAUDE_CONFIG_DIR, caminhos entre aspas, cópia do .claude.json de cada perfil', function () {
  const instructions = readFileSync(fileURLToPath(new URL('../public/setup.md', import.meta.url)), 'utf8')
  // Dentro do Orca a variável está definida: sem a tirar, o comando "global" escreve no perfil do Orca.
  // env -u numa linha encadeada só vale para o primeiro comando: a linha inteira vai num sh -c.
  assert.match(instructions, /env -u CLAUDE_CONFIG_DIR sh -c '/)
  assert.doesNotMatch(instructions, /env -u CLAUDE_CONFIG_DIR claude/)
  // Remove-Item Env: fica para o resto da sessão PowerShell: corre num pwsh à parte.
  assert.match(instructions, /pwsh -NoProfile -Command { Remove-Item Env:CLAUDE_CONFIG_DIR/)
  assert.doesNotMatch(instructions, /^\s*Remove-Item Env:CLAUDE_CONFIG_DIR/m)
  assert.doesNotMatch(manifest.profiles.global.runAs, /env -u CLAUDE_CONFIG_DIR antes/)
  assert.match(instructions, /CLAUDE_CONFIG_DIR="<pasta do perfil>"/)
  assert.doesNotMatch(instructions, /CLAUDE_CONFIG_DIR=<pasta/)
  assert.match(instructions, /<perfil>\/\.claude\.json/)
  assert.match(manifest.profiles.orca.runAs, /CLAUDE_CONFIG_DIR="<perfil>"/)
})

test('pedido único aponta para setup.txt (text/plain no nginx por defeito) e o build publica a cópia', async function () {
  const indexHtml = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')
  const instructions = readFileSync(fileURLToPath(new URL('../public/setup.md', import.meta.url)), 'utf8')
  assert.match(indexHtml, /Lê https:\/\/skills\.criativatek\.com\/setup\.txt e ajusta/)
  assert.doesNotMatch(indexHtml, /\/setup\.md/)
  assert.doesNotMatch(instructions, /criativatek\.com\/setup\.md/)
  assert.equal(manifest.instructions, 'https://skills.criativatek.com/setup.txt')
  const { default: config } = await import('../vite.config.js')
  assert.ok(config.plugins?.some(plugin => plugin.name === 'setup-txt'), 'vite.config.js sem o plugin setup-txt')
})
