import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { evaluate, isHumanSession } from '../public/install/resume-guard.mjs'

const hookPath = fileURLToPath(new URL('../public/install/resume-guard.mjs', import.meta.url))
const now = Date.parse('2026-12-12T16:00:00Z')
const human = { CLAUDE_CODE_ENTRYPOINT: 'claude-vscode' }

function transcriptWithLastReply (minutesAgo) {
  const directory = mkdtempSync(join(tmpdir(), 'resume-guard-'))
  const path = join(directory, 'session.jsonl')
  const reply = new Date(now - minutesAgo * 60000).toISOString()
  writeFileSync(path, [
    JSON.stringify({ type: 'user', timestamp: '2026-12-12T08:00:00Z', message: { content: 'olá' } }),
    JSON.stringify({ type: 'assistant', timestamp: reply, message: { usage: { input_tokens: 10, cache_read_input_tokens: 300000, cache_creation_input_tokens: 5000 } } }),
    JSON.stringify({ type: 'system', timestamp: new Date(now).toISOString() }),
  ].join('\n') + '\n')
  return { input: { session_id: 'sessao-1', transcript_path: path }, markers: join(directory, 'markers') }
}

test('sessão humana parada há mais de 1 h: bloqueia uma vez, o reenvio passa', function () {
  const { input, markers } = transcriptWithLastReply(90)
  const reason = evaluate(input, human, now, markers)
  assert.match(reason, /parada há 1,5 h/)
  assert.match(reason, /~305k tokens/)
  assert.equal(evaluate(input, human, now, markers), null, 'reenvio passa')
})

test('pausa de menos de 1 h: passa', function () {
  const { input, markers } = transcriptWithLastReply(59)
  assert.equal(evaluate(input, human, now, markers), null)
})

test('turnos automáticos passam sempre: Orca, claude -p, SDK', function () {
  const { input, markers } = transcriptWithLastReply(300)
  assert.equal(evaluate(input, { CLAUDE_CODE_ENTRYPOINT: 'orca', ORCA_AGENT_SESSION_ID: 'x' }, now, markers), null)
  assert.equal(evaluate(input, { CLAUDE_CODE_ENTRYPOINT: 'cli', ORCA_TERMINAL_HANDLE: 'x' }, now, markers), null)
  assert.equal(evaluate(input, { CLAUDE_CODE_ENTRYPOINT: 'sdk-cli' }, now, markers), null)
  assert.equal(isHumanSession({}), false)
  assert.equal(isHumanSession({ CLAUDE_CODE_ENTRYPOINT: 'cli' }), true)
})

test('o hook a sério: JSON de bloqueio no stdout, e transcript inexistente deixa passar', function () {
  const { input } = transcriptWithLastReply(120)
  const environment = { PATH: process.env.PATH, CLAUDE_CODE_ENTRYPOINT: 'cli', TMPDIR: tmpdir(), TEMP: tmpdir(), TMP: tmpdir() }
  const blocked = spawnSync(process.execPath, [hookPath], { input: JSON.stringify(Object.assign({}, input, { session_id: 'real-' + Date.now() })), env: environment, encoding: 'utf8' })
  assert.equal(blocked.status, 0)
  assert.equal(JSON.parse(blocked.stdout).decision, 'block')

  const missing = spawnSync(process.execPath, [hookPath], { input: JSON.stringify({ session_id: 'y', transcript_path: '/nao/existe.jsonl' }), env: environment, encoding: 'utf8' })
  assert.equal(missing.status, 0)
  assert.equal(missing.stdout, '')
})
