#!/usr/bin/env bash
# Instala um perfil de orquestração a partir de skills.criativatek.com.
#
#   curl -fsSL https://skills.criativatek.com/install/profile.sh | bash -s -- --profile quality --dry-run
#
# Windows: correr em Git Bash, como o resto dos blocos do guia.
# Precisa de node (já lá está — o Claude Code corre em node).
#
# Este ficheiro só arranca: descarrega o instalador e o renderer para uma pasta
# temporária e passa-lhes os argumentos. A lógica toda vive no apply.mjs.

set -euo pipefail

BASE_URL="${PROFILE_BASE_URL:-https://skills.criativatek.com}"

if ! command -v node > /dev/null 2>&1; then
  echo "erro: preciso de node no PATH" >&2
  exit 1
fi

workDirectory="$(mktemp -d)"
trap 'rm -rf "$workDirectory"' EXIT

for file in render.mjs apply.mjs resume-guard.mjs; do
  if ! curl -fsSL "$BASE_URL/install/$file" -o "$workDirectory/$file"; then
    echo "erro: não consegui descarregar $BASE_URL/install/$file" >&2
    exit 1
  fi
done

# Um PC pode ter mais de um perfil do Claude Code: o global e os do Orca, que têm
# settings.json próprio (cópia, não link). Instala em todos; a correr dentro do Orca,
# o CLAUDE_CONFIG_DIR apontava só para o perfil do Orca.
# Um perfil que falhe (ex.: settings.json estragado) não impede os outros; o código de
# saída diz no fim que algum ficou por instalar.
failed=0

echo "== ~/.claude"
env -u CLAUDE_CONFIG_DIR node "$workDirectory/apply.mjs" --base-url "$BASE_URL" "$@" || failed=1

# Git Bash: o APPDATA vem com barras invertidas, que um glob lê como escapes.
appData="${APPDATA:-}"
if [ -n "$appData" ] && command -v cygpath > /dev/null 2>&1; then appData="$(cygpath -u "$appData")"; fi

for orcaProfiles in "$appData/orca/claude-profiles" "$HOME/Library/Application Support/orca/claude-profiles" "$HOME/.config/orca/claude-profiles"; do
  for home in "$orcaProfiles"/*/home; do
    [ -d "$home" ] || continue
    # O node do Windows não percebe /c/...; o caminho nativo vai na variável.
    nativeHome="$home"
    if command -v cygpath > /dev/null 2>&1; then nativeHome="$(cygpath -w "$home")"; fi
    echo "== $nativeHome"
    CLAUDE_CONFIG_DIR="$nativeHome" node "$workDirectory/apply.mjs" --base-url "$BASE_URL" "$@" || failed=1
  done
done

if [ "$failed" -ne 0 ]; then
  echo "erro: pelo menos um perfil ficou por instalar — ver as mensagens acima" >&2
  exit 1
fi
