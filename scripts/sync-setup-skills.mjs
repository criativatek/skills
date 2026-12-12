#!/usr/bin/env node
// Reescreve as skills e as skillOverrides de public/setup.json a partir deste PC:
//   skills    ← ~/.agents/.skill-lock.json (npx skills), só as que estão instaladas
//   overrides ← skillOverrides do ~/.claude/settings.json
//
// O lock não esquece: uma skill removida à mão (ex.: subagent-driven-development, que
// contradiz os perfis) continua lá. Copiá-lo tal como está reinstalava-a em todos os PCs.
//
//   node scripts/sync-setup-skills.mjs

import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'

const manifestPath = new URL('../public/setup.json', import.meta.url)
const home = homedir()

function readJson (path) {
  return JSON.parse(readFileSync(path, 'utf8').replace(/^﻿/, ''))
}

function installCommand (name, entry) {
  if (entry.sourceType === 'github') return `npx skills add https://github.com/${entry.source} --skill ${name} -g`
  return `npx skills add ${entry.sourceUrl} -g`
}

const manifest = readJson(manifestPath)
const lock = readJson(join(home, '.agents', '.skill-lock.json'))
const settings = readJson(join(home, '.claude', 'settings.json'))

const conflicting = new Set(manifest.items
  .find(function (item) { return item.id === 'skills-em-conflito' }).checks
  .map(function (check) { return check.name }))

const installed = function (name) {
  // Só conta o que o Claude Code vê: uma pasta em ~/.agents/skills sem link em ~/.claude/skills não carrega.
  return existsSync(join(home, '.claude', 'skills', name, 'SKILL.md'))
}

const skills = Object.entries(lock.skills)
  .filter(function ([name]) { return installed(name) && !conflicting.has(name) })
  .map(function ([name, entry]) { return { name, source: entry.source, install: installCommand(name, entry) } })
  .sort(function (left, right) { return left.name.localeCompare(right.name) })

const skillsItem = manifest.items.find(function (item) { return item.id === 'skills' })
const overridesItem = manifest.items.find(function (item) { return item.id === 'skill-overrides' })
skillsItem.skills = skills
overridesItem.overrides = Object.fromEntries(Object.entries(settings.skillOverrides || {}).sort())

writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n')
console.log(`${skills.length} skills, ${Object.keys(overridesItem.overrides).length} overrides`)
