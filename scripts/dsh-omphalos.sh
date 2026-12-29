#!/usr/bin/env bash
# Launch the isolated dsh dev instance for omphalos.
# Foreground only: no daemon, tmux, shell rc changes, or writes to ~/.dsh.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DSH_DIR="${DSH_OMPHALOS_HOME:-$ROOT/.dsh}"
PORT="${DSH_OMPHALOS_PORT:-3081}"

command -v dsh >/dev/null 2>&1 || { echo "dsh not found in PATH" >&2; exit 1; }

# Do not inherit the caller's session/profile identity.
unset DSH_SESSION_ID DSH_PROFILE DSH_PROFILE_DIR DSH_WEB_URL DSH_SHELL
export DSH_HOME="$DSH_DIR"

# First run: materialize the isolated web profile from the shipped template.
if [ ! -f "$DSH_HOME/profiles/web/package.json" ]; then
  echo "initializing profile: $DSH_HOME/profiles/web" >&2
  dsh --profile web --dump-config >/dev/null
fi

# Development plugin overlay. It is optional until the plugin exists.
PATCH="${DSH_OMPHALOS_PATCH:-$DSH_HOME/omphalos/dev.patch.yml}"
case "$PATCH" in
  /*) ;;
  *) PATCH="$ROOT/$PATCH" ;;
esac

ARGS=(--profile web)
if [ -n "$PATCH" ] && [ -f "$PATCH" ]; then
  ARGS+=(--patch "$PATCH")
fi
ARGS+=(--port "$PORT" --no-open)

echo "dsh home: $DSH_HOME"
echo "port:     $PORT"
if [ -f "$DSH_HOME/.credentials.yaml" ] && grep -q '^  DEEPSEEK_API_KEY:' "$DSH_HOME/.credentials.yaml"; then
  echo "api key:  set (isolated credentials)"
elif [ -n "${DEEPSEEK_API_KEY:-}" ]; then
  echo "api key:  set (environment)"
else
  echo "api key:  missing; model calls will fail" >&2
fi
if [ -n "$PATCH" ] && [ -f "$PATCH" ]; then
  echo "patch:    $PATCH"
elif [ -n "$PATCH" ]; then
  echo "patch:    none (optional: $PATCH)"
fi

cd "$ROOT"
exec dsh "${ARGS[@]}" "$@"
