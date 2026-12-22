// O deploy só corre depois de os testes passarem, num job à parte; um PR corre os testes sem deploy.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const workflow = readFileSync(fileURLToPath(new URL('../.github/workflows/deploy.yml', import.meta.url)), 'utf8').replace(/\r\n/g, '\n')

/** Texto de um job: da linha `  <nome>:` até ao job seguinte. */
function job (name) {
  const match = workflow.match(new RegExp(`^  ${name}:\\n([\\s\\S]*?)(?=^  \\S|(?![\\s\\S]))`, 'm'))
  assert.ok(match, `falta o job ${name}`)
  return match[1]
}

test('workflow: job test corre npm test e não faz deploy', function () {
  const testJob = job('test')
  assert.match(testJob, /run: npm test/)
  assert.doesNotMatch(testJob, /scp-action|secrets\./)
})

test('workflow: deploy espera pelo job test e só corre em push para main', function () {
  const deployJob = job('deploy')
  assert.match(deployJob, /^    needs: test$/m)
  assert.match(deployJob, /^    if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'$/m)
  assert.doesNotMatch(deployJob, /run: npm test/, 'o teste não corre dentro do deploy')
})

test('workflow: PR para main corre os testes; push de outro ramo não dispara nada', function () {
  const triggers = workflow.slice(workflow.indexOf('\non:'), workflow.indexOf('\njobs:'))
  assert.match(triggers, /pull_request:\n\s+branches: \[main\]/)
  assert.match(triggers, /push:\n\s+branches: \[main\]/)
})
