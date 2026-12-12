# Ajustar este computador ao setup da CriativaTek

Instruções para o Claude Code. A pessoa pediu algo como «Lê https://skills.criativatek.com/setup.md e
ajusta este computador». O que o computador deve ter está em
https://skills.criativatek.com/setup.json — esse é a fonte; esta página só diz como aplicar.

Objectivo: gastar menos tokens com mais qualidade. Instala-se o mínimo útil, só o que falta.
Correr isto duas vezes seguidas não muda nada à segunda.

## Regras que não se negociam

- **Só leitura até a pessoa dizer que sim.** Mostra o plano e espera pela confirmação.
- **Nunca apagues nem sobreponhas configuração da pessoa sem perguntar** — incluindo skills, MCP e
  valores de `settings.json` diferentes do manifesto. Juntar chaves em falta é o máximo sem perguntar.
- **Segredos:** nunca escrevas, imprimas nem peças para colar no chat um token. O site não tem tokens.
  MCP que precise de um (ver `secrets` no manifesto) fica para a pessoa: diz-lhe que variável definir
  no sistema. Não leias nem mostres valores de `env` nem de `mcpServers` — só os nomes.
- **MCP de um só projecto nunca vai para âmbito user.** Os de `scope: "project"` não entram aqui:
  instalam-se dentro do projecto, quando a pessoa o pede.
- `level: "optional"`: só se diz que não está. Não se instala sem a pessoa pedir.

## 1. Detectar e comparar (só leitura)

Sistema: macOS ou Windows. No Windows usa a ferramenta Bash (Git Bash) para os comandos abaixo.

```bash
tmp="$(mktemp -d)" && curl -fsSL https://skills.criativatek.com/install/check.mjs -o "$tmp/check.mjs" && node "$tmp/check.mjs"
```

O `check.mjs` encontra os perfis (`~/.claude` e cada perfil do Orca — ver `profiles` no manifesto) e
diz, por perfil: **Falta**, **Precisa do sim da pessoa**, **Opcional, não instalado** e **MCP user
fora do manifesto (ficam)**. `--json` dá o mesmo em JSON. Se disser «Nada a fazer.» em todos os
perfis, pára aqui e diz isso.

Falta `node`? Instala-o primeiro (ver a entrada `node`) e volta a correr.

Também: `claude --version` deve ser 2.1.170 ou mais; senão `claude update`.

## 2. Mostrar o plano e pedir confirmação

Uma lista curta, por perfil: o que vai instalar (com o comando de `install.macos` ou
`install.windows`), o que precisa de decisão, e o que fica como está. Pergunta antes de continuar.
Cada decisão de «Precisa do sim da pessoa» é uma pergunta à parte.

## 3. Cópia de segurança

Antes de mexer num perfil, copia `settings.json` para `settings.json.bak-setup-<data>` e, no global,
`~/.claude.json` para `~/.claude.json.bak-setup-<data>`. Não apagues cópias antigas.

## 4. Aplicar só o que falta

- **Entradas com `install.via: "profile.sh"`** (agentes, bloco do CLAUDE.md, effort, env, hook de
  retoma): uma só corrida trata de todos os perfis e já faz as próprias cópias de segurança.
  Usa o perfil que o `check.mjs` mostra em «perfil instalado»; se não houver, `standard`.
  Corre primeiro com `--dry-run`, depois sem.
  ```bash
  curl -fsSL https://skills.criativatek.com/install/profile.sh | bash -s -- --profile standard --dry-run
  ```
- **Plugins e MCP** (`scope: "profile"`): corre o comando em cada perfil onde falta. Num perfil do
  Orca, com `CLAUDE_CONFIG_DIR=<pasta do perfil>` antes do comando.
- **Skills** (`scope: "machine"`): só no global — o Orca vê-as por link. Corre só a linha `install`
  das skills em falta. Um `npx skills` que imprime `PromptScript does not support global skill
  installation` instalou na mesma: confirma com a comparação.
- **`skill-overrides`:** junta as entradas em falta ao `skillOverrides` de cada `settings.json`
  (em node, `JSON.parse`/`JSON.stringify`). Nunca apagues nem mudes as que lá estão.
- Um passo que falhe não pára os outros: anota e segue.

## 5. Confirmar e resumir

Volta a correr o `check.mjs`. O resumo final tem: o que mudou, por perfil; o que falhou e porquê;
o que ficou à espera de decisão; o que a pessoa tem de fazer à mão (tokens, `codex login`,
reiniciar o Claude Code). As mudanças só valem numa sessão nova.
