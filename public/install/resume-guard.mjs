#!/usr/bin/env node
// Hook UserPromptSubmit: aviso ao voltar a uma sessão parada há mais de 1 h.
//
// A cache do prompt dura 1 h. Depois disso, o primeiro turno reescreve o contexto todo
// (em média ~350k tokens) — em 2026-12 isto foi ~16% do gasto. Uma sessão nova com uma
// nota de passagem reescreve só o prefixo (~40k).
//
// Bloqueia o primeiro prompt uma só vez por pausa; reenviar passa. Só em sessões
// humanas (terminal, VS Code). Turnos automáticos — Orca, `claude -p`, SDK — passam
// sempre. Qualquer erro deixa passar: um guarda de custo nunca pode travar trabalho.
//
// Node puro, sem dependências: corre igual em macOS, Linux e Windows.

import { openSync, readSync, fstatSync, closeSync, readFileSync, writeFileSync, mkdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const IDLE_LIMIT_MS = 60 * 60 * 1000
const HUMAN_ENTRYPOINTS = ['cli', 'claude-vscode']
const TAIL_SIZES = [256 * 1024, 4 * 1024 * 1024]

/** Turno escrito por uma pessoa? Na dúvida, não — deixar passar é o lado seguro. */
export function isHumanSession (environment) {
  const orca = Object.keys(environment).some(function (name) { return name.startsWith('ORCA_') })
  return !orca && HUMAN_ENTRYPOINTS.includes(environment.CLAUDE_CODE_ENTRYPOINT)
}

/** Última resposta do modelo no fim do transcript: { timestamp, contextTokens } ou null. */
export function lastAssistantTurn (transcriptPath) {
  const descriptor = openSync(transcriptPath, 'r')
  try {
    const size = fstatSync(descriptor).size
    for (const tailSize of TAIL_SIZES) {
      const length = Math.min(size, tailSize)
      const buffer = Buffer.alloc(length)
      readSync(descriptor, buffer, 0, length, size - length)
      const lines = buffer.toString('utf8').split('\n')
      if (length < size) lines.shift() // a primeira linha vem cortada a meio

      for (let index = lines.length - 1; index >= 0; index -= 1) {
        if (!lines[index].includes('"type":"assistant"')) continue
        let entry
        try { entry = JSON.parse(lines[index]) } catch { continue }
        if (entry.type !== 'assistant' || !entry.timestamp) continue
        const usage = (entry.message && entry.message.usage) || {}
        const contextTokens = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0)
        return { timestamp: entry.timestamp, contextTokens }
      }
      if (length === size) break
    }
    return null
  } finally {
    closeSync(descriptor)
  }
}

/** Decide sem efeitos laterais além do marcador. Devolve o texto do aviso ou null. */
export function evaluate (input, environment, now, markerDirectory) {
  if (!isHumanSession(environment) || !input.transcript_path || !input.session_id) return null

  const last = lastAssistantTurn(input.transcript_path)
  if (!last) return null

  const idleMs = now - Date.parse(last.timestamp)
  if (!(idleMs > IDLE_LIMIT_MS)) return null

  // Um aviso por pausa: o marcador guarda a resposta que já serviu de aviso.
  const markerPath = join(markerDirectory, input.session_id.replace(/[^\w-]/g, '_'))
  let marker = ''
  try { marker = readFileSync(markerPath, 'utf8') } catch {}
  if (marker === last.timestamp) return null
  mkdirSync(markerDirectory, { recursive: true })
  writeFileSync(markerPath, last.timestamp)

  const hours = (idleMs / 3600000).toFixed(1).replace('.', ',')
  const size = last.contextTokens ? ` (~${Math.round(last.contextTokens / 1000)}k tokens)` : ''
  return `Sessão parada há ${hours} h: a cache expirou e continuar aqui reescreve o contexto todo${size}. ` +
    'Mais barato: /clear ou sessão nova, começando por uma nota de passagem (o que estava a fazer, o que falta). ' +
    'Para continuar aqui à mesma, reenvia a mensagem — o texto não fica na caixa; copia-o do «Original prompt» abaixo.'
}

function main () {
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'))
    const reason = evaluate(input, process.env, Date.now(), join(tmpdir(), 'claude-resume-guard'))
    if (reason) process.stdout.write(JSON.stringify({ decision: 'block', reason }))
  } catch {
    // fail-open
  }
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

if (isEntryPoint()) main()
