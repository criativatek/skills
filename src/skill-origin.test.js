// Origem das skills: uma skill com o nome certo mas de outro repo não passa por em dia.
// Testa pela entrada que a pessoa usa: `node check.mjs --manifest setup.json --json`.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const manifestPath = fileURLToPath(new URL('../public/setup.json', import.meta.url))
const checkScript = fileURLToPath(new URL('../public/install/check.mjs', import.meta.url))
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const [first, second] = manifest.items.find(function (item) { return item.id === 'skills' }).skills

function write (path, content) {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, typeof content === 'string' ? content : JSON.stringify(content))
}

function runCheck (home) {
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData') }
  const output = execFileSync(process.execPath, [checkScript, '--manifest', manifestPath, '--json'], { encoding: 'utf8', env })
  return JSON.parse(output).profiles.find(function (profile) { return profile.kind === 'global' })
}

function homeWithSkills (lockSkills) {
  const home = mkdtempSync(join(tmpdir(), 'origem-'))
  for (const skill of [first, second]) write(join(home, '.claude', 'skills', skill.name, 'SKILL.md'), '---\n---\n')
  if (lockSkills) write(join(home, '.agents', '.skill-lock.json'), { version: 3, skills: lockSkills })
  return home
}

test('origem: skill instalada de outro repo vai para «Precisa do sim da pessoa»', function () {
  const home = homeWithSkills({
    [first.name]: { source: 'alguem/outro-repo' },
    [second.name]: { source: second.source.toUpperCase() },
  })
  const report = runCheck(home)
  const details = report.review.flatMap(function (entry) { return entry.details })
  assert.ok(details.some(function (detail) { return detail.includes(first.name) && detail.includes('alguem/outro-repo') && detail.includes(first.source) }), details.join(' | '))
  assert.ok(!details.some(function (detail) { return detail.includes(second.name) }), 'origem igual (sem distinguir maiúsculas) não é problema')
})

test('idade: skills sem actualização há mais de 90 dias, por repo, só como aviso', function () {
  const recent = new Date().toISOString()
  const home = homeWithSkills({
    [first.name]: { source: first.source, updatedAt: '2020-01-02T00:00:00.000Z' },
    [second.name]: { source: second.source, updatedAt: recent },
  })
  const report = runCheck(home)
  assert.deepEqual(report.stale, [{ source: first.source, since: '2020-01-02', skills: [first.name] }])
  const env = { ...process.env, HOME: home, USERPROFILE: home, APPDATA: join(home, 'AppData') }
  const text = execFileSync(process.execPath, [checkScript, '--manifest', manifestPath], { encoding: 'utf8', env })
  assert.match(text, new RegExp(`Sem actualização há mais de 90 dias.*${first.source} \\(desde 2020-01-02, 1 skill`, 's'))
})

test('origem: sem .skill-lock.json não se inventa nada', function () {
  const report = runCheck(homeWithSkills(null))
  const details = report.review.flatMap(function (entry) { return entry.details })
  assert.ok(!details.some(function (detail) { return detail.includes('origem') }), details.join(' | '))
})
