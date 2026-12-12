#!/usr/bin/env node
// Verificação pós-deploy: o site serve o manual e os scripts como texto?
// Uso: node scripts/check-mime.mjs [base]   (por omissão https://skills.criativatek.com)
// O MIME vem do nginx do CloudPanel, não deste repositório — ver CHANGELOG 2.8.3 para o snippet do vhost.

const base = (process.argv[2] || 'https://skills.criativatek.com').replace(/\/$/, '')

const expected = [
  ['setup.md', /^text\/markdown;\s*charset=utf-8$/i],
  ['install/check.mjs', /^text\/javascript(;\s*charset=utf-8)?$/i],
  ['setup.json', /^application\/json/i],
]

let failures = 0
for (const [path, pattern] of expected) {
  const response = await fetch(`${base}/${path}`, { method: 'HEAD' })
  const contentType = response.headers.get('content-type') || '(nenhum)'
  const ok = response.ok && pattern.test(contentType)
  if (!ok) failures++
  console.log(`${ok ? 'ok  ' : 'FALHA'} ${path}: ${response.status} ${contentType}`)
}
process.exit(failures ? 1 : 0)
