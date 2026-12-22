# Ajustar este computador ao setup da CriativaTek

Instruções para o Claude Code. A pessoa pediu algo como «Lê https://skills.criativatek.com/setup.txt e
ajusta este computador». O que o computador deve ter está em
https://skills.criativatek.com/setup.json — esse é a fonte; esta página só diz como aplicar.

Objectivo: gastar menos tokens com mais qualidade. Instala-se o mínimo útil, só o que falta.
Correr isto duas vezes seguidas não muda nada à segunda.

> **Onde se trabalha.** O VS Code continua para edições rápidas, com Sonnet por defeito. O trabalho
> com várias tarefas passa pelo bot do projecto no Orca: o bot coordena, arranca um worker novo por
> tarefa e escolhe o modelo de cada um (secção 5).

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
fora do manifesto (ficam)**; no fim, **Bots do Orca** (secção 5). `--json` dá o mesmo em JSON. Se
disser «Nada a fazer.» em todos os perfis e nos bots, pára aqui e diz isso.

Falta `node`? Instala-o primeiro (ver a entrada `node`) e volta a correr.

Também: `claude --version` deve ser 2.1.170 ou mais; senão `claude update`.

## 2. Mostrar o plano e pedir confirmação

Uma lista curta, por perfil: o que vai instalar (com o comando de `install.macos` ou
`install.windows`), o que precisa de decisão, e o que fica como está. Pergunta antes de continuar.
Cada decisão de «Precisa do sim da pessoa» é uma pergunta à parte.

## 3. Cópia de segurança

Antes de mexer num perfil, copia `settings.json` para `settings.json.bak-setup-<data>` e o ficheiro dos
MCP de âmbito user para `.claude.json.bak-setup-<data>` ao lado dele: no global é `~/.claude.json`,
num perfil do Orca é `<perfil>/.claude.json`. Não apagues cópias antigas.

## 4. Aplicar só o que falta

- **Entradas com `install.via: "profile.sh"`** (agentes, bloco do CLAUDE.md, effort, env, hook de
  retoma): uma só corrida trata de todos os perfis e já faz as próprias cópias de segurança.
  Usa o perfil que o `check.mjs` mostra em «perfil instalado»; se não houver, `standard`.
  Corre primeiro com `--dry-run`, depois sem.
  ```bash
  curl -fsSL https://skills.criativatek.com/install/profile.sh | bash -s -- --profile standard --dry-run
  ```
- **Plugins e MCP** (`scope: "profile"`): corre o comando em cada perfil onde falta, sempre a dizer
  qual. Dentro do Orca a variável `CLAUDE_CONFIG_DIR` já está definida e aponta para o perfil do
  Orca: sem a tirar, o comando «do global» escreve no Orca, o global fica em falta e a segunda corrida
  repete-o. Caminhos sempre entre aspas (têm espaços: `Application Support`, nomes de utilizador).
  `env -u` só vale para o comando a seguir: uma linha com `&&`, `;` ou `cd` (gstack, marketplace +
  plugin) vai inteira num `sh -c`. No PowerShell, `Remove-Item Env:` ficava para o resto da sessão:
  corre o bloco num `pwsh` à parte.
  ```bash
  # global (Bash, macOS ou Git Bash)
  env -u CLAUDE_CONFIG_DIR sh -c '<linha install.macos inteira>'
  # ex.: env -u CLAUDE_CONFIG_DIR sh -c 'claude plugin marketplace add DietrichGebert/ponytail && claude plugin install ponytail@ponytail'
  # perfil do Orca
  CLAUDE_CONFIG_DIR="<pasta do perfil>" claude plugin install ponytail@ponytail
  ```
  ```powershell
  # global (PowerShell)
  pwsh -NoProfile -Command { Remove-Item Env:CLAUDE_CONFIG_DIR -ErrorAction SilentlyContinue; claude plugin marketplace add DietrichGebert/ponytail; claude plugin install ponytail@ponytail }
  # perfil do Orca
  pwsh -NoProfile -Command { $env:CLAUDE_CONFIG_DIR = "<pasta do perfil>"; claude plugin install ponytail@ponytail }
  ```
- **Skills** (`scope: "machine"`): só no global — o Orca vê-as por link. Corre só a linha `install`
  das skills em falta, cada uma como `env -u CLAUDE_CONFIG_DIR sh -c '<linha>'`. O gstack igual: o
  `./setup` corre depois de `&&` e, sem o `sh -c`, instalava no perfil do Orca. Um `npx skills` que imprime `PromptScript does not support global skill
  installation` instalou na mesma: confirma com a comparação. «skill X instalada de Y, o manifesto
  diz Z» quer dizer que a pasta tem o nome certo mas veio de outro repo (registo em
  `~/.agents/.skill-lock.json`): é decisão da pessoa; com o sim, corre a linha `install` do manifesto
  para essa skill e confirma com a comparação.
- **«Sem actualização há mais de 90 dias»** é só um aviso (vem da data no `.skill-lock.json`, sem
  rede) e não conta como trabalho a fazer. Diz-o à pessoa; se ela quiser, `npx skills check` vê se há
  mesmo versão nova e `npx skills update` actualiza — este só com o sim dela.
- **`skill-overrides`:** junta as entradas em falta ao `skillOverrides` de cada `settings.json`
  (em node, `JSON.parse`/`JSON.stringify`). Nunca apagues nem mudes as que lá estão.
- Um passo que falhe não pára os outros: anota e segue.

## 5. Orca: um bot por projecto de desenvolvimento

Só se o Orca estiver instalado. A lista está em `orca.projects` do manifesto (projecto, repo GitHub,
bot esperado, propósito); o `check.mjs` já diz, na secção «Bots do Orca», que bots faltam e quais
não têm «Como coordeno» no SOUL.md. Confirma com `orca bot list` e `orca repo list`.

- **Bot em falta:** vê primeiro em `orca repo list` se o projecto está adicionado neste Orca (pelo
  nome ou pelo remote `git@github.com:<repo>`; os caminhos mudam de PC para PC — usa o que lá está,
  nunca adivinhes). Se não estiver, diz à pessoa que adicione o projecto no Orca e não proponhas o
  bot. Se estiver, propõe o bot com o cartão — a pessoa carrega em «Create bot»; o Claude nunca cria o bot sozinho:
  ```bash
  orca bot create --offer --name "<bot>" --purpose "<purpose>"
  ```
  O `--offer` foi pensado para o chat de um bot; numa sessão normal do Claude Code pode falhar ou
  não mostrar o cartão. Nesse caso dá à pessoa, para cada bot em falta, o nome e o propósito do
  manifesto e diz-lhe para o criar à mão no Orca (criar bot, colar o nome e o propósito, e
  associar o projecto). Nunca insistas nem tentes outra forma de o criar.
- Projectos com `bot: null` (ex.: SIMULARE, o site de promoção) não levam bot: lê a `note`.
- **Sem «Como coordeno»:** o bloco é `orca.coordinator.block`. Entra no `SOUL.md` do bot
  (`~/.orca/bots/<pasta>/SOUL.md`; no Windows `%USERPROFILE%\.orca\bots\…`), antes de `## Never`, ou
  no fim se não houver. O resto do SOUL.md e a secção «Never» ficam iguais; se a secção já lá
  estiver, mesmo escrita à maneira do bot (outra caixa, «:» no fim), não se toca. O `soul.mjs`
  guarda sempre uma cópia do estado actual (`SOUL.md.bak-setup-<data>`, com número se já houver
  uma desse dia) e mantém os fins de linha do ficheiro. Corre primeiro com `--dry-run` e mostra o
  resultado; a corrida a sério só depois do «sim» explícito da pessoa. Aspas sem `~` (dentro de
  aspas o `~` não se expande): usa `$HOME`.
  ```bash
  tmp="$(mktemp -d)" && curl -fsSL https://skills.criativatek.com/install/soul.mjs -o "$tmp/soul.mjs" && node "$tmp/soul.mjs" --bot "$HOME/.orca/bots/<pasta>" --dry-run
  ```
- O modelo dos próprios bots não se muda aqui.

## 6. Confirmar e resumir

Volta a correr o `check.mjs`. O resumo final tem: o que mudou, por perfil; o que falhou e porquê;
o que ficou à espera de decisão; o que a pessoa tem de fazer à mão (tokens, `codex login`,
reiniciar o Claude Code). As mudanças só valem numa sessão nova.

## Guia de trabalho

Esta parte é só para ler, para as pessoas da equipa: não há nada a executar nem a instalar aqui.

**Porquê.** O custo vem de conversas longas em Opus, não de quantas conversas há. Medido em 30 dias:
o Opus faz 97% do gasto. As conversas muito compridas (acima de 200k de contexto) são 21% das
conversas e levam 85% do gasto. Voltar a uma conversa parada há mais de 1 hora custa cerca de 16%.

**Como se trabalha.**

1. Fala com o bot do teu projecto, não abras uma conversa solta no projecto. O bot coordena e passa o
   trabalho a workers. Ele escolhe o modelo de cada um: código em Opus, com revisão independente;
   rotina em Sonnet; explorar em Haiku.
2. Um separador por assunto. Podes ter vários separadores do mesmo bot ao mesmo tempo, um por
   assunto. Não precisas de esperar que o bot acabe: ele passa o trabalho e fica livre.
3. Assunto terminado: deixa de usar esse separador e abre um novo para o seguinte. Não apagues nada:
   o histórico fica, simplesmente não se continua nele.
4. Parado há mais de 1 hora: separador novo em vez de voltar ao antigo. Dentro do Orca não aparece
   aviso automático.
5. Antes de fechar um assunto, pergunta ao bot «Está tudo registado?». Fica guardado sozinho o que o
   bot escreveu nas tarefas, nas notas e nos PRs; o que só se disse na conversa perde-se.
6. O separador principal do bot cresce com o tempo. Quando o bot avisar que está grande, diz-lhe
   para abrir um novo: só tu o podes pedir.
7. Edições rápidas e pontuais: VS Code, em Sonnet por defeito (`/model`). Trabalho com várias
   tarefas: pelo bot.

**Cuidados.** Dois separadores (ou dois bots) a mexer nos mesmos ficheiros dão conflito no merge:
diz ao bot, ou faz uma tarefa de cada vez. Cada projecto tem um só bot dono: não peças alterações do
mesmo projecto a bots diferentes.

**O que não muda.** Nunca se faz merge nem deploy sem tu o pedires. O código nos projectos continua
com revisão independente.
