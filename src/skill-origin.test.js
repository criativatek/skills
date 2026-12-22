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
  const names = new Set([first.name, second.name, ...Object.keys(lockSkills || {})])
  for (const name of names) write(join(home, '.claude', 'skills', name, 'SKILL.md'), '---\n---\n')
  if (lockSkills) write(join(home, '.agents', '.skill-lock.json'), { version: 3, skills: lockSkills })
  return home
}

test('origem: skill instalada de outro repo vai para «Precisa do sim da pessoa»', function () {
  const home = homeWithSkills({
    [first.name]: { source: 'alguem/outro-repo', updatedAt: '2020-01-02T00:00:00.000Z' },
    [second.name]: { source: second.source.toUpperCase() },
  })
  const report = runCheck(home)
  const details = report.review.flatMap(function (entry) { return entry.details })
  assert.ok(details.some(function (detail) { return detail.includes(first.name) && detail.includes('alguem/outro-repo') && detail.includes(first.source) }), details.join(' | '))
  assert.ok(!details.some(function (detail) { return detail.includes(second.name) }), 'origem igual (sem distinguir maiúsculas) não é problema')
  assert.deepEqual(report.stale, [], 'origem errada vai para revisão, não para o aviso de idade')
})

test('lock malformado: entradas estranhas não rebentam nem geram avisos', function () {
  const home = homeWithSkills({
    [first.name]: { source: 42, updatedAt: '2020-01-02T00:00:00.000Z' },
    [second.name]: { updatedAt: 'não é data' },
  })
  const report = runCheck(home)
  assert.deepEqual(report.review, [])
  assert.deepEqual(report.stale, [])
  write(join(home, '.agents', '.skill-lock.json'), '{ não é json')
  assert.deepEqual(runCheck(home).stale, [])
})

test('idade: data não ISO e repo com outra caixa ficam num só grupo com data ISO', function () {
  const skills = manifest.items.find(function (item) { return item.id === 'skills' }).skills
  const [one, two] = skills.filter(function (skill) { return skill.source === skills.find(function (other) { return skills.filter(function (same) { return same.source === other.source }).length > 1 }).source })
  const home = homeWithSkills({
    [one.name]: { source: one.source, updatedAt: 'Thu Jan 02 2020 00:00:00 GMT+0000' },
    [two.name]: { source: two.source.toUpperCase(), updatedAt: '2021-05-06T00:00:00.000Z' },
  })
  const report = runCheck(home)
  assert.equal(report.stale.length, 1, JSON.stringify(report.stale))
  assert.equal(report.stale[0].since, '2020-01-02')
  assert.deepEqual(report.stale[0].skills.sort(), [one.name, two.name].sort())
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
