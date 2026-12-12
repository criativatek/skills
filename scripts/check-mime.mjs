#!/usr/bin/env node
// Verificação pós-deploy: o site serve o manual como texto?
// Uso: node scripts/check-mime.mjs [base]   (por omissão https://skills.criativatek.com)
// Falha só se setup.txt ou setup.json vierem mal (o nginx por defeito já os serve bem).
// .md e .mjs dependem do snippet opcional do vhost (CHANGELOG 2.8.3): só aviso.

const base = (process.argv[2] || 'https://skills.criativatek.com').replace(/\/$/, '')

const required = [
  ['setup.txt', /^text\/plain/i],
  ['setup.json', /^application\/json/i],
]
const warnOnly = [
  ['setup.md', /^text\/markdown/i],
  ['install/check.mjs', /^(text|application)\/javascript/i],
]

async function check(path, pattern) {
  const response = await fetch(`${base}/${path}`, { method: 'HEAD' })
  const contentType = response.headers.get('content-type') || '(nenhum)'
  return { ok: response.ok && pattern.test(contentType), line: `${path}: ${response.status} ${contentType}` }
}

let failures = 0
for (const [path, pattern] of required) {
  const result = await check(path, pattern)
  if (!result.ok) failures++
  console.log(`${result.ok ? 'ok   ' : 'FALHA'} ${result.line}`)
}
for (const [path, pattern] of warnOnly) {
  const result = await check(path, pattern)
  console.log(`${result.ok ? 'ok   ' : 'aviso'} ${result.line}`)
}
process.exit(failures ? 1 : 0)
