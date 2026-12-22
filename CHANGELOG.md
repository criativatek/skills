# Changelog

## 2.11.0 — 2026-12-22
- **`check.mjs` valida a origem das skills.** Antes bastava existir `skills/<nome>/SKILL.md`: uma skill
  com o mesmo nome vinda de outro repo passava por em dia. Agora, no global, compara a `source` do
  manifesto com a que o `npx skills add -g` registou em `~/.agents/.skill-lock.json` (sem distinguir
  maiúsculas) e, se forem diferentes, põe em «Precisa do sim da pessoa». Sem registo, não diz nada.
- `setup.md`: o que fazer com esse aviso. Teste novo pela entrada usada
  (`node check.mjs --manifest setup.json --json` com um HOME falso).
- **Aviso de skills paradas:** `check.mjs` lista, por repo e do mais antigo para o mais recente, as
  skills do manifesto sem actualização há mais de 90 dias (`updatedAt` do `.skill-lock.json`, sem
  rede; `stale` no `--json`). Não conta para «Nada a fazer»; o `setup.md` manda confirmar com
  `npx skills check` e só actualizar com o sim da pessoa.
- **Testes antes do deploy.** `deploy.yml` ganha um job `test` (`npm ci`, `npm test`, build) e o
  `deploy` passa a `needs: test`, só em push para `main`. Um PR para `main` corre só o `test`, sem
  deploy nem secrets; push de outro ramo não dispara nada. Antes o deploy corria sem testes.
  `src/workflow.test.js` verifica a forma do workflow.
- Revisão independente: um `.skill-lock.json` com `source` que não é texto ou data fora de ISO já não
  rebenta o relatório; a data do aviso sai sempre em ISO; repos com outra caixa ficam num só grupo.

## 2.10.0 — 2026-12-12
- **Guia de trabalho (Orca e bots), para toda a equipa.** Secção nova no `index.html`, logo depois de
  «Por onde começar» e antes da secção A, e a mesma explicação, curta, no fim do `setup.md` (e por
  isso do `setup.txt`), marcada como só para ler. Porquê (os três números medidos: Opus 97% do
  gasto; conversas acima de 200k são 21% e levam 85%; retomar depois de 1 h ≈ 16%), como se
  trabalha (bot do projecto, um separador por assunto, separador novo ao fim do assunto ou depois de
  1 h, «Está tudo registado?», VS Code em Sonnet para edições rápidas), cuidados e o que não muda.
  Os passos que o Claude executa ficam iguais.
- `src/guia.test.js`: o guia existe nos dois sítios com as mesmas regras, só com esses quatro
  números, e o build continua a publicar o `setup.txt` igual ao `setup.md`.

## 2.9.1 — 2026-12-12
- Correcção: `orca.botsDir.windows` era `%USERPROFILE%.orca` + backspace + `ots`; passa a
  `%USERPROFILE%\.orca\bots`.
- `soul.mjs`: escreve com os fins de linha do SOUL.md (CRLF fica CRLF); reconhece «Como coordeno»
  sem distinguir maiúsculas e com «:» no fim (o `check.mjs` também), para não duplicar; com BOM logo
  antes de `## Never` o bloco entra antes do Never; guarda sempre uma cópia do estado actual, com
  número se já houver uma desse dia.
- Manifesto 1.1.1: SIMULARE (`criativatek/simulare`) entra com `bot: null` — é o site de promoção da
  app simulador-electron, não a app; o `check.mjs` não pede bot para ele.
- `setup.md`: «sim» explícito entre o `--dry-run` e a escrita; `--bot "$HOME/.orca/bots/<pasta>"`
  (o `~` entre aspas não se expande); se o `orca bot create --offer` falhar ou não mostrar o cartão,
  o Claude dá o nome e o propósito para criar à mão, sem insistir.

## 2.9.0 — 2026-12-12
- **Orca: um bot por projecto de desenvolvimento, que coordena e não escreve código.** Medido em 30
  dias: Opus faz 97% do gasto; sessões acima de 200k de contexto são 21% das sessões e 85% do gasto.
  `setup.json` (manifesto 1.1.0) ganha `orca`: os 13 projectos (repo GitHub e bot esperado; HZLEVEL
  sem repo conhecido) e `orca.coordinator.block`, as regras «Como coordeno» em texto genérico.
- `check.mjs` acrescenta «Bots do Orca», só leitura: bots em falta (pelo `name` de
  `~/.orca/bots/*/bot.json`) e bots sem a secção «Como coordeno» no SOUL.md.
- Novo `install/soul.mjs`: escreve o bloco antes de `## Never` (ou no fim), com cópia
  `SOUL.md.bak-setup-<data>` e `--dry-run`; não toca se a secção já existir, mesmo escrita à mão.
- `setup.md`: nota no topo (VS Code para edições rápidas, em Sonnet; trabalho com várias tarefas pelo
  bot do projecto) e secção 5: comparar com `orca bot list`/`orca repo list`, propor bots em falta só
  com `orca bot create --offer` (a pessoa carrega no cartão), e dizer quando o projecto ainda não está
  no Orca dessa pessoa. O modelo dos próprios bots não se muda.

## 2.8.3 — 2026-12-12
- **O pedido único passa a ser «Lê https://skills.criativatek.com/setup.txt e ajusta este computador».**
  Produção serve `.md` e `.mjs` como `application/octet-stream` (nginx do CloudPanel; o deploy é `scp`)
  e o WebFetch grava-os como binário. O build publica `setup.md` também como `setup.txt`, que o
  `mime.types` por defeito do nginx serve como `text/plain`: o WebFetch lê-o como texto, sem ficheiro.
  `index.html`, `setup.json` (`instructions`) e o próprio manual apontam para o `.txt`.
- Novo `scripts/check-mime.mjs` (`npm run check:mime [base]`), último passo do deploy: falha só se
  `setup.txt` não vier `text/plain` ou `setup.json` `application/json`; `.md` e `.mjs` são aviso.
- Opcional, no vhost (CloudPanel → Sites → skills.criativatek.com → Vhost), antes dos outros `location`
  com regex — `types {}` dentro do `location`, nunca no `server`, para não apagar o resto:
  ```nginx
  location ~* \.md$  { types {} default_type "text/markdown; charset=utf-8"; }
  location ~* \.mjs$ { types {} default_type "text/javascript; charset=utf-8"; }
  ```

## 2.8.2 — 2026-12-12
- `setup.md`: no global, a linha de instalação inteira corre sem `CLAUDE_CONFIG_DIR`
  (`env -u CLAUDE_CONFIG_DIR sh -c '…'`). Antes, o `env -u` só valia para o primeiro comando: o
  `./setup` do gstack e o `claude plugin install` depois do `marketplace add` iam para o perfil do Orca.
- No PowerShell o bloco corre num `pwsh -NoProfile -Command { … }` à parte; o `Remove-Item Env:`
  deixava a sessão sem a variável até ao fim.

## 2.8.1 — 2026-12-12
- **Correcção: `check.mjs`, `apply.mjs` e `resume-guard.mjs` saíam com 0 sem fazer nada quando
  chamados por um caminho com link** — no macOS o `mktemp -d` dá `/var/folders`, link para
  `/private/var`, e o Node só resolve o link em `import.meta.url`. Comparam agora o `realpathSync` dos dois.
- **Correcção: no Orca, plugins e MCP «do global» iam para o perfil do Orca.** O `setup.md` manda tirar
  `CLAUDE_CONFIG_DIR` (`env -u` em bash, `Remove-Item Env:` em PowerShell) e pôr os caminhos entre aspas.
- A cópia de segurança inclui o `.claude.json` de cada perfil, também o do Orca.
- `check.mjs`: um `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` ou effort diferente do manifesto/perfil instalado
  vai para «Precisa do sim da pessoa», em vez de passar por existir. Hooks com forma inesperada não rebentam.

## 2.8.0 — 2026-12-12
- **O site passa a ser o manual que o Claude aplica sozinho.** Um pedido — «Lê
  https://skills.criativatek.com/setup.md e ajusta este computador» — e o Claude compara o PC com o
  manifesto, mostra o plano, pede confirmação, faz cópia de segurança e instala só o que falta, em
  `~/.claude` e em cada perfil do Orca, macOS ou Windows. Correr outra vez não muda nada.
- **`setup.json`: o manifesto.** Agentes, bloco do `CLAUDE.md`, effort e env, hook de retoma (os quatro
  via `profile.sh`), plugins, Context7 (único MCP de âmbito user), gstack, skills, skills em conflito,
  `skillOverrides` e os MCP de projecto (nunca de âmbito user; o GitHub guarda `${GITHUB_TOKEN}` literal,
  o token fica no sistema). Cada entrada diz como se verifica e o comando para macOS e Windows.
- **Skills vêm do lock do `npx skills`** (`~/.agents/.skill-lock.json`), só as instaladas em
  `~/.claude/skills`: o lock guarda skills removidas, e copiá-lo tal como está reinstalava
  `subagent-driven-development` e `dispatching-parallel-agents`, que contradizem os perfis. As escondidas
  vêm de `skillOverrides`. `node scripts/sync-setup-skills.mjs` regenera as duas listas a partir deste PC.
- **`install/check.mjs`: a comparação, só leitura.** Por perfil: o que falta, o que precisa do sim da
  pessoa (skill em conflito, override diferente, MCP de projecto em âmbito user) e o MCP pessoal que fica.
  Nunca imprime valores de `settings.json` nem de `.claude.json`. O que é da máquina (skills, gstack)
  só se verifica no global: no Orca, `skills`, `agents`, `hooks` e `plugins` são links para lá;
  `settings.json` e `.claude.json` são cópias, e é aí que um perfil fica para trás.
- **As secções A e B do `index.html` passam a ser geradas do manifesto** — uma fonte. Saem os blocos à
  mão de Context7, skills globais, gstack, Caveman, Ponytail, Motion, Laravel Boost, MySQL, GitHub,
  Sentry e skills de stack. Task Observer (não está no lock nem instalado), GBrain, CodeBurn e Browser
  Harness passam para a secção C. «Verificar tudo» corre o `check.mjs`.
- Graphify fica fora do manifesto: não foi usado em 30 dias.

## 2.7.2 — 2026-12-12
- **Correcção: o backup de `settings.json` perdia a cópia de antes do instalador.** O
  `settings.json.bak-perfil` era reescrito em cada corrida e os `.bak-<data>` antigos apagados. Agora
  escreve-se só se não existir, e nenhum backup antigo é apagado.
- O `--rollback` só repõe uma variável se ela ainda tiver o valor que o instalador pôs: um valor mudado
  à mão depois fica. O `profile-state.json` guarda `{ previous, applied }`; o formato da 2.7.1 continua a ler-se.
- `--rollback` num perfil com uma só instalação diz que não há nada para repor e sai sem erro.
- Repor um perfil 1.2 mantém o env e o hook; só repor um anterior à 1.2 os tira.

## 2.7.1 — 2026-12-12
- **Correcção: o perfil do Orca não guardava estado.** O instalador saía de `install()` ao saltar o
  `CLAUDE.md` que só importa o global, sem escrever `profile-state.json` nem `profile-resolved.json`;
  o `--rollback` rebentava aí e o `profile.sh` saía com 1 em todos os PCs com Orca. Agora só salta o
  `CLAUDE.md`.
- `settings.json` com BOM passa a ler-se; inválido faz parar esse perfil antes de escrever o que quer
  que seja, com mensagem clara, e o `profile.sh` continua para os outros e sai com 1 no fim.
- O `--rollback` repõe as variáveis que o instalador mudou (o valor anterior fica no
  `profile-state.json`) e tira o hook de retoma.
- `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` só muda se faltar ou for o 50 antigo; um valor escolhido à mão fica.
  Um hook de retoma noutro caminho é actualizado, e duplicados colapsam num.
- Um só backup de `settings.json` por perfil (`settings.json.bak-perfil`), não um por corrida.
- Mensagem do hook: o texto bloqueado não fica na caixa, aparece em «Original prompt» para copiar.
  Verificado: `/clear` e outros comandos internos não disparam `UserPromptSubmit`.

## 2.7.0 — 2026-12-12
- **Hook de retoma (`install/resume-guard.mjs`, Node puro, macOS e Windows).** Em UserPromptSubmit, se a
  última resposta do modelo tem mais de 1 h, bloqueia o primeiro prompt uma vez e propõe sessão nova com
  nota de passagem; reenviar passa. Só em terminal e VS Code (`CLAUDE_CODE_ENTRYPOINT` `cli` ou
  `claude-vscode`, sem variáveis `ORCA_*`): workers, bots do Orca e `claude -p` nunca param. Qualquer erro
  deixa passar. Em 2026-12, retomar depois da cache expirar foi ~16% do gasto.
- **Auto-compactação aos 25%** (`env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`, era 50) passa a vir da base.
- **Effort `medium` por defeito** no modelo principal do Standard e do Quality (era `high`); `/effort high`
  quando a tarefa o pede. Perfis e base passam a 1.2.0.
- **O instalador corre em todos os perfis do PC:** `~/.claude` e cada perfil do Orca
  (`%APPDATA%`, `~/Library/Application Support` ou `~/.config` + `/orca/claude-profiles/*/home`), cujo
  `settings.json` é cópia. Não escreve o bloco num `CLAUDE.md` que só importa o global — duplicava-o.

## 2.6.1 — 2026-11-22
- `baseline-2026-11.md`: o script do modelo por subagente lia o primeiro `"model"` do transcript, que pode ser o
  do pai citado numa entrada que não é chamada — passa a ler só linhas facturadas. Acrescenta a primeira
  medição depois da 2.6.0: 1.ª chamada 56.9k (era 72k) e Explore em Haiku.

## 2.6.0 — 2026-11-22
- **`explorer` passa a `Explore`, para substituir o agente nativo.** Com outro nome, o plan mode
  continuava a lançar o Explore do Claude Code, que herda o modelo principal: em 60 dias foram
  2 928 chamadas em Opus contra 174 no `explorer` em Haiku. Mesmo corpo, mesmo Haiku/low.
- **Effort do modelo principal passa a fazer parte do perfil** (`mainEffort`: Quality e Standard
  `high`, Efficient `medium`). O instalador escreve só `modelSettings.<modelo>.effortLevel` no
  `settings.json`, com cópia de segurança — um `effortLevel` no topo já não se aplica aos modelos
  5.5. Antes, 95% das chamadas iam em `xhigh` sem nenhum perfil o pedir.
- **Quality: o volume sai para o `implementer` (Sonnet), não para o Kimi.** Em 60 dias o `kimi -p`
  correu 2 vezes e o `implementer` 42; o bloco instalado já tinha sido corrigido à mão e reinstalar
  repunha o Kimi. `null` no `dispatch` de um perfil retira um motor herdado da base.
- **O instalador remove agentes que saíram do perfil** (ficam na cópia `agents/.bak-<data>/`). Sem
  isto, o renomear deixava `explorer` e `Explore` instalados lado a lado.
- `baseline-2026-11.md`: diagnóstico de 60 dias de sessões e os scripts para repetir a medição.

## 2.5.1 — 2026-08-17
- **Correcção: o selector de perfis não aparecia em produção.** O servidor entrega `.mjs` como
  `application/octet-stream` e o browser recusa importar módulos com esse MIME — o `import()`
  dinâmico do renderer falhava só no site publicado, nunca no `vite preview`. O renderer passa a
  ser importado por caminho e empacotado no bundle; o ficheiro em `/install/render.mjs` continua
  publicado para o instalador o descarregar. Uma fonte, dois consumidores, sem depender do MIME.
- `.gitattributes` força LF em `*.sh`, nas fixtures e em `public/`. Com `autocrlf`, um clone em
  Windows punha CRLF no `profile.sh` e o `curl … | bash` rebentava em Linux e macOS com
  *bad interpreter*.

## 2.5.0 — 2026-08-17
- **Perfis de orquestração: Standard, Efficient e Quality.** O cartão de orquestração e o do
  `CLAUDE.md` passam a ter um selector; escolher um perfil reescreve o diagrama, o bloco dos agentes,
  a tabela de modelos e o bloco do `CLAUDE.md`. **Standard = o comportamento que já lá estava**, sem
  uma vírgula mudada — fica escrito à mão no HTML e é o que se vê sem JS ou com o site a meio de um
  deploy. Um teste compara o Standard gerado com o bloco antigo byte a byte e falha se divergirem.
- **Instalador:** `curl -fsSL …/install/profile.sh | bash -s -- --profile quality --dry-run`. Escreve
  os quatro agentes e o bloco do `CLAUDE.md`, guarda os anteriores em `agents/.bak-<data>/` e
  **migra a secção `## Orquestração de modelos` que já exista sem marcadores** em vez de acrescentar
  uma segunda política ao mesmo ficheiro. `--dry-run` lista o que altera e o que não altera, ambas
  derivadas do que vai mesmo escrever. `--rollback` volta ao perfil anterior sem rede.
- Perfis publicados como dados em `/profiles/*.json`: `base.json` tem os corpos dos agentes, cada
  perfil só declara os overrides. As bandas de quota vivem em `quota-policy.json`, versionado à
  parte — afinar os limiares deixa de obrigar a mexer nos perfis.
- **Correcção:** faltava `data-raw` ao bloco dos agentes. Sem ele o botão Copiar apagava as linhas em
  branco dos corpos dos quatro agentes; quem copiasse instalava prompts colados num só parágrafo.
- Cartão do Codex: passa a dizer que é recurso protegido e onde se lê a quota — `rollout-*.jsonl`,
  filtrando `limit_id: "codex"` e ignorando `primary: null`, porque o ficheiro mais recente é
  muitas vezes de outro limite e não traz número.

## 2.4.0 — 2026-08-14
- **Task Observer** entra em `A · Uma vez por máquina` como **obrigatório**, e no top da secção
  «Por onde começar» (que passa de 6 para 7). Observa a sessão, regista correcções e padrões num
  log, e num ciclo de revisão separado propõe skills novas — sem alterar nenhuma sozinha.
  `npx skills add https://github.com/rebelytics/one-skill-to-rule-them-all --skill task-observer -g`
- Task Observer: o cartão diz o preço em números. O `SKILL.md` tem **24,9 KB** (~7k tokens) e a
  skill foi feita para estar activa a sessão inteira — pela regra das skills globais, o corpo entra
  quando é invocada e fica até ao fim. É a skill mais cara do guia; em sessões curtas ou mecânicas,
  não invocar. E aponta a sobreposição com `learn`, GBrain e a regra de memória do CLAUDE.md global.
- **Motion** entra em `B · Por projeto` como **obrigatório**.
  `claude mcp add --transport http motion https://mcp.motion.dev -s project` — endpoint sondado,
  sem token nem conta, duas ferramentas: `search-motion-docs` e `generate-css-easing`. A segunda é
  a que justifica o servidor: gera curvas `linear()` de mola, que nenhuma pesquisa de documentação
  produz. Docs do Motion já vinham pelo Context7.
- Motion: ressalva de que o `MotionScore` (auditoria de jank e layout thrash) e o editor de
  transições estão noutro endpoint (`/plus`) e exigem Motion+ pago. E de que o instalador oficial
  `npx motion-ai` é interactivo e reescreve a configuração MCP no sítio — daí a linha manual.
- Contador do hero passa de 7 para 8 skills globais; o cartão das skills globais aponta a oitava.

## 2.3.0 — 2026-08-14
- **Correcção: a instalação da `impeccable` estava partida.** O repositório reestruturou-se e já não
  expõe as skills à unidade — `npx skills add …/impeccable --skill polish` devolve
  `No matching skills found`. Passou a ser **uma** skill com os 23 verbos lá dentro, invocados por
  `/impeccable <verbo>`. Comando corrigido e aviso para quem tem as antigas soltas em
  `~/.claude/skills/`: duas versões do mesmo conselho carregadas ao mesmo tempo.
- Design ganha cartão próprio (`#design`), separado de marketing. O guia cobria 3 skills de design;
  o `leonxlnx/taste-skill` sozinho tem 13. Agora são 10, agrupadas por camada — base, linguagem
  visual, trabalho sobre o existente, material gráfico — com tabela de quando cada uma é a certa.
- Design: entram `frontend-design`, `high-end-visual-design`, `minimalist-ui`,
  `industrial-brutalist-ui`, `extract-design-system`, `emil-design-eng` e `brandkit`. Todos os
  comandos foram verificados por instalação real — os nomes das skills do `taste-skill` **não** são
  os nomes das pastas (`minimalist-skill` instala-se como `minimalist-ui`).
- Design: aviso de que `minimalist-ui` e `industrial-brutalist-ui` definem paletas e grelhas
  incompatíveis — uma de cada vez. E que `dataviz` e `artifact-design` já vêm embutidas no Claude
  Code, não se instalam.
- Design: aponta a sobreposição com o gstack (`/design-consultation`, `/design-review`,
  `/design-html`, `/design-shotgun`) em vez de a deixar por descobrir.
- Marketing fica com copy, SEO, social e conteúdo, mais a ressalva de que a `seo-audit` só tem o que
  medir em páginas públicas. `#design-marketing` redirecciona para `#design`.
- Catálogo: a extracção do `--skill` passou a exigir `npx skills add` na mesma linha. Um comando
  citado numa frase — a dizer que deixou de funcionar — estava a entrar no catálogo como instalação.

## 2.2.0 — 2026-08-14
- Pesquisa: passa a encontrar skills pelo nome. Escrever `ui-ux-pro-max` não dava nada porque o
  índice era uma lista de selectores escolhidos à mão (`h3`, `.desc`, `h4`, `.note`,
  `.codeblock pre`) e a comparação era `indexOf` sobre `toLowerCase()`. Agora indexa o cartão
  inteiro e normaliza os dois lados: sem acentos e com `-` `_` `/` `.` tratados como separador.
  `ui-ux-pro-max`, `uiuxpromax`, `ui ux pro max`, `UI/UX Pro Max` e `sessao` chegam todos ao sítio.
- Pesquisa: tolerância a gralhas (`playwrigth`, `ui-ux-pro-mx`) por distância de edição contra a
  melhor janela do nome — 1 edição entre 5 e 8 caracteres, 2 acima. Abaixo de 5 não há tolerância:
  com 4 letras quase tudo fica a uma edição de quase tudo.
- Pesquisa: um identificador escrito junto conta como um termo. `ui-ux-pro-max` deixou de bater em
  cartões longos só por terem `ui`, `ux`, `pro` e `max` espalhados pelo texto.
- Pesquisa: dropdown de sugestões com o nome da skill/MCP, o tipo, e o cartão onde vive. Setas,
  Enter e Escape; activar salta para o cartão e dá-lhe um flash.
- Pesquisa: o termo encontrado fica realçado no resultado — incluindo com acentos diferentes dos
  escritos, e o nome da entidade quando a correspondência foi aproximada.
- Pesquisa: escrever repõe os chips de prioridade e frequência. Estavam em AND com a query e
  davam zero resultados sem dizer porquê.
- Pesquisa: com filtro activo escondem-se as secções sem resultados e o conteúdo fora dos cartões
  (leads, tabelas de introdução, listas de passos). Antes ficava no ecrã uma tabela inteira sem
  relação com o termo, entre o utilizador e o resultado.
- Pesquisa: estado vazio explícito com atalho para o catálogo, em vez de uma página em branco com
  «0 resultados» na barra.
- Pesquisa: cartões e notas que nunca tinham entrado no ecrã ficavam em `opacity: 0` ao serem
  desfiltrados — o reveal é forçado no que passa a estar visível.
- **Catálogo A–Z** — secção nova com as 44 skills, MCP, plugins e ferramentas que o guia instala,
  com o comando e o link para o cartão. É gerado a partir dos próprios comandos da página, por
  isso não pode ficar dessincronizado. Filtro por tipo.
- Motor de correspondência isolado em `src/search.js`, sem DOM, com testes: `npm test`.

## 2.1.0 — 2026-08-10
- Codex: card passa a cobrir também **geração de imagem**. O Codex CLI traz a skill `$imagegen`
  (gpt-image-2) embutida e incluída na subscrição ChatGPT Plus/Pro/Business — sem API key, sem
  billing separado. Com o comando `codex exec`, o caminho de destino obrigatório no prompt (senão
  o PNG fica em `~/.codex/generated_images/<uuid>/`) e o detalhe das plicas simples em bash.
- Codex: avisos de custo e limite — turnos de imagem queimam a quota do Plus 3–5× mais depressa que
  os de texto; sem transparência nativa (alpha continua a ser SVG); 4K em beta instável.
- Banana: a nota do «sem tier grátis» passa a mandar quem já paga ChatGPT Plus para o Codex, em vez
  de o deixar montar billing na Google para o mesmo resultado.

## 2.0.2 — 2026-08-06
- Problemas comuns: a entrada do `Class extends value undefined` estava incompleta. Não parte só o
  `npx` — parte **toda a camada de rede do npm**: `npm view`, `npm install -g`, `claude update` e
  todos os MCP que arrancam por `npx`. Os comandos offline continuam a passar, o que faz parecer
  que o npm está bom.
- Problemas comuns: entrada nova para a armadilha da correcção. No nvm-windows os pacotes globais
  são **por versão** — `nvm use` órfã o `claude`, `codex`, `gemini` e `codeburn` de uma só vez, e
  o `claude` sai do PATH. Com o comando para listar o que ficou para trás e reinstalar.

## 2.0.1 — 2026-08-06
- CI: `actions/checkout` e `actions/setup-node` de v4 para v5. O runner já avisava que o Node 20
  destas actions está deprecado e a ser forçado para Node 24 — o deploy passava, mas partia quando
  removessem o fallback.
- CI: Node do build de 20 para 22 (LTS). O 20 chegou a fim de vida.

## 2.0.0 — 2026-08-06

Reorganização do guia **por frequência** em vez de por tipo de ferramenta. A estrutura antiga
(pré-requisitos / MCP / skills) punha ao mesmo nível o que se instala uma vez por máquina, o que
entra em cada projeto novo e o que se liga por uma tarefa. Colada inteira num projeto novo,
reinstalava globais que já lá estavam e ligava servidores com credenciais que esse projeto nunca
ia usar.

### Estrutura
- Secções novas: **A · Uma vez por máquina** (`#maquina`), **B · Por projeto** (`#projeto`),
  **C · Conforme a necessidade** (`#pontual`), mais **Como medir** (`#medir`).
- Os `id` dos cards mantêm-se; os anchors de secção antigos (`#prereq`, `#mcp`, `#plugins`)
  **redirecionam** para `#maquina` em vez de ficarem partidos.
- Chips de categoria passam a chips de **frequência**.
- Regra em C: **liga, usa, desliga** — tudo com `-s project` e `claude mcp remove` no fim.
- Cada bloco executável passa a ter, por cima, uma linha a dizer **o que faz à máquina** — a página
  é colada em agentes, tem de haver onde parar antes de correr.
- Hero stats deixam de contar servidores e skills (um contador que sobe premeia instalar mais):
  passam a 3 frequências / 7 skills globais / 1 MCP transversal.

### Orquestração de modelos
- `architect` passa a **Fable**, `reviewer` a **Opus**. No Max o Fable tem tecto de 50% do limite
  semanal — gasta-se onde a decisão é difícil de reverter, não a rever formulários e CSS.
- `reviewer` fica **sem `Bash`**: `disallowedTools: Write, Edit` não impede escritas por shell
  (`sed -i`, `>`), e o `permissionMode` do subagente pode ser sobreposto pelo modo da sessão.
  A única garantia é não dar a ferramenta. O `architect` mantém `Bash` — excepção deliberada,
  porque verificar contra dados reais é o que lhe dá valor.
- Cada subagente ganha **orçamento de saída** na definição. O relatório devolvido entra no contexto
  principal e é relido em todos os turnos seguintes.
- Notas novas: alias `fable` requer Claude Code 2.1.170+; `CLAUDE_CODE_SUBAGENT_MODEL` sobrepõe-se
  ao `model:` de todos os ficheiros.

### Cortes
- **Caveman** desce de obrigatório a opcional: numa sessão medida o output foi 838k de ~373M de
  tokens — fracção de por cento — e em troca degrada explicações.
- Fora: `full-output-enforcement` (contradiz os orçamentos de saída), `subagent-driven-development`
  e `dispatching-parallel-agents` (delegam por sistema, quando a configuração nova delega por
  excepção), Browser Tools (terceira ferramenta de browser), Sequential Thinking (o raciocínio já
  está no `effort`), e os duplicados `architecture-designer`, `diagnose` e
  `playwright-generate-test`.
- **Graphify** passa de recomendado a secção C: só compensa em codebase grande e desconhecida —
  num Laravel a convenção já é o mapa e o Boost dá o resto, e o grafo desactualiza-se a cada
  refactor.
- Bloco de 31 comandos `npx skills add` substituído por **sete skills globais**; o resto passa a
  por projeto.

### Segurança
- Aviso explícito para **não** pôr tokens no `env` do `~/.claude/settings.json` — dali são
  injectados em todas as sessões e todos os projetos.
- Hook de sessão com o aviso de que vai no `settings.json` do **projeto**: o stdout do hook entra
  directamente no contexto, portanto um hook global permitiria a qualquer repositório injectar
  conteúdo à escolha na sessão.
- Secção «Verificar tudo» ganha scan de segredos (`ghp_` **e** `github_pat_`) por ficheiro nomeado,
  e verificação do histórico do Git.

### Problemas comuns
Reescrito com o que se apurou na prática, não com hipóteses:
- `npx` a falhar com `Class extends value undefined is not a constructor or null` — não é a cache
  nem o pacote: é uma pasta de versão do nvm sobreposta por binários de outra major. Parte também
  o Chrome DevTools MCP e tudo o que arranque por `npx`.
- `gbrain ✗ Failed to connect` — processo órfão a segurar o lock do PGLite.
- `npx skills add` a imprimir `PromptScript does not support global skill installation` **e a
  instalar à mesma** — falha só um PromptScript acessório do mesmo pacote.

### Correcções
- Tabelas de 3 colunas rolam dentro da própria caixa abaixo de 560px, em vez de empurrar a página.
- `code.inl` passa a quebrar em palavras longas.

## 1.4.1 — 2026-07-22
- Fix: correcção da claim do Banana. A API de imagem do Gemini **não tem tier grátis** — é paga
  por defeito (sem billing devolve `429 · limit: 0`, verificado end-to-end). O «500 img/dia grátis»
  é só do AI Studio web, não da API. Nota clarificada + link para activar billing.

## 1.4.0 — 2026-07-22
- Adicionado o Banana (skill de geração de imagem via Gemini/Nano Banana, 500 img/dia grátis).
  Inclui nota Windows: precisa de symlink `python3.exe` porque os scripts chamam `python3`.
- `framer-motion` → `motion` na tabela de stacks (novo nome do pacote, import `motion/react`).
- Adicionado o Higgsfield (geração de imagem/vídeo AI, OAuth sem API key) como opcional para
  quem trabalha em conteúdo. Avisa sobre o duplicado se já existir o connector no claude.ai.
- Adicionado o MCP do shadcn (registo de componentes, sem API key). Nota: é por projeto,
  não user scope — escreve `.mcp.json` na raiz e depende de `components.json`.
- 21st.dev actualizado: passa de "opcional — pago" a **recomendado**. O CLI `@21st-dev/cli install`
  foi substituído pelo endpoint HTTP `https://21st.dev/api/mcp` com header `x-api-key`, e o tier
  gratuito deixou de ser ~5 pedidos/mês — busca semântica e logos são ilimitados, só a instalação
  de código está limitada a 2/dia. Acrescentado aviso sobre a chave em claro no `~/.claude.json`.

## 1.2.1 — 2026-07-13
- Fix: pesquisar a partir do topo da página (hero) não mostrava resultados visíveis —
  a caixa de pesquisa recebe foco sem fazer scroll, deixando os cards filtrados fora
  do ecrã. Agora a página desce automaticamente para os resultados na primeira pesquisa.

## 1.2.0 — 2026-07-13
- Adicionado GBrain (memória persistente local) como obrigatório à secção de Pré-requisitos.

## 1.1.1 — 2026-07-02
- Removido o Manifest do guia.

## 1.1.0 — 2026-07-01
- Adicionado Manifest (router de modelos open-source) à secção de Plugins & Skills.

## 1.0.0
- Setup inicial do guia MCP/Skills CriativaTek.
