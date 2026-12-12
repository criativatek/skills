#!/usr/bin/env node
// Escreve o bloco «Como coordeno» (setup.json → orca.coordinator) no SOUL.md de um bot do Orca.
//
//   node soul.mjs --bot ~/.orca/bots/<bot> --dry-run   # só mostra
//   node soul.mjs --bot ~/.orca/bots/<bot>             # cópia SOUL.md.bak-setup-<data>, depois escreve
//   node soul.mjs --manifest setup.json --bot ...      # manifesto local
//
// Só acrescenta: o resto do SOUL.md e a secção «Never» ficam iguais. Se o bot já tem uma secção
// «Como coordeno» (mesmo escrita à maneira dele), não mexe.

import { readFileSync, writeFileSync, copyFileSync, existsSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const NEVER = /^## Never\b/m

/** Sem distinguir maiúsculas, com ou sem «:» no fim: uma secção escrita à mão também conta. */
export function hasCoordinatorBlock (soul) {
  return /^﻿?## Como coordeno\s*:?\s*$/im.test(soul)
}

/**
 * Pura: devolve o SOUL.md com o bloco antes de «## Never», ou no fim se não houver.
 * Mantém o BOM no início e os fins de linha do ficheiro (CRLF se o ficheiro os usa).
 */
export function insertCoordinatorBlock (soul, block) {
  if (hasCoordinatorBlock(soul)) return soul
  const bom = soul.startsWith('﻿') ? '﻿' : ''
  const body = soul.slice(bom.length).replace(/\r\n/g, '\n')
  const section = block.replace(/\r\n/g, '\n').trimEnd() + '\n\n'
  const never = body.search(NEVER)
  const result = never !== -1
    ? body.slice(0, never) + section + body.slice(never)
    : body.trimEnd() + '\n\n' + section.trimEnd() + '\n'
  return bom + (soul.includes('\r\n') ? result.replace(/\n/g, '\r\n') : result)
}

/** Nome livre para a cópia: a data, e um número se já houver cópia desse dia. */
function backupPath (soulPath) {
  const base = `${soulPath}.bak-setup-${new Date().toISOString().slice(0, 10)}`
  let candidate = base
  for (let index = 2; existsSync(candidate); index += 1) candidate = `${base}-${index}`
  return candidate
}

async function loadManifest (argv) {
  const index = argv.indexOf('--manifest')
  if (index !== -1) return JSON.parse(readFileSync(argv[index + 1], 'utf8'))
  const response = await fetch('https://skills.criativatek.com/setup.json')
  if (!response.ok) throw new Error(`setup.json devolveu ${response.status}`)
  return response.json()
}

async function main () {
  const argv = process.argv.slice(2)
  const botIndex = argv.indexOf('--bot')
  if (botIndex === -1) throw new Error('falta --bot <pasta do bot>')
  const soulPath = join(argv[botIndex + 1], 'SOUL.md')
  if (!existsSync(soulPath)) throw new Error(`${soulPath} não existe`)

  const manifest = await loadManifest(argv)
  const soul = readFileSync(soulPath, 'utf8')
  const updated = insertCoordinatorBlock(soul, manifest.orca.coordinator.block)
  if (updated === soul) {
    console.log(`${soulPath}: já tem «Como coordeno». Nada a fazer.`)
    return
  }
  const where = NEVER.test(soul.replace(/^﻿/, '')) ? 'antes de «## Never»' : 'no fim'
  if (argv.includes('--dry-run')) {
    console.log(`${soulPath}: acrescentava ${where}:\n\n${manifest.orca.coordinator.block}`)
    return
  }
  // Sempre uma cópia do estado actual, mesmo que já haja uma desse dia.
  const backup = backupPath(soulPath)
  copyFileSync(soulPath, backup)
  writeFileSync(soulPath, updated)
  console.log(`${soulPath}: bloco acrescentado ${where} (cópia em ${backup}).`)
}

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
