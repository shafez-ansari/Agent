# shellcheck shell=bash
# AICO shared MCP invocation helpers. Sourced by other scripts in this dir.
# Never executed directly.
#
# Contract: every helper is fail-quiet. If the claude-flow CLI isn't reachable
# or a tool isn't registered, the helper prints nothing on stdout and exits 1.
# This lets callers degrade gracefully in offline / partial-install contexts.
#
# The claude-flow CLI prints `[INFO] Executing tool: ...` / `[OK] Tool executed
# in ...` headers before a `Result:` line followed by the actual JSON. Our
# helpers strip the wrapper and expose only the JSON body (and for retrievals,
# the unwrapped `.value` field).

AICO_CLI=(npx --prefer-offline @claude-flow/cli)

# mcp_has TOOL — returns 0 if the named tool is registered, 1 otherwise.
# Uses --format json because the human-formatted listing truncates long names
# at "..." which caused false negatives on hooks_intelligence_trajectory-*.
mcp_has() {
  command -v npx >/dev/null 2>&1 || return 1
  # Cached per-process to avoid re-spawning the CLI per check
  if [ -z "${_AICO_TOOLS_CACHE:-}" ]; then
    _AICO_TOOLS_CACHE="$("${AICO_CLI[@]}" mcp tools --format json 2>/dev/null \
      | grep -oE '"name":[[:space:]]*"[^"]+"' \
      | sed 's/.*"\([^"]*\)"$/\1/' \
      | tr '\n' '|')"
  fi
  case "|${_AICO_TOOLS_CACHE}" in
    *"|$1|"*) return 0 ;;
    *) return 1 ;;
  esac
}

# _mcp_raw TOOL JSON — invoke `mcp exec` and emit ONLY the Result JSON body,
# stripping CLI status lines. Internal helper; callers use the wrappers below.
_mcp_raw() {
  command -v npx >/dev/null 2>&1 || return 1
  "${AICO_CLI[@]}" mcp exec -t "$1" -p "$2" 2>/dev/null \
    | awk '/^Result:[[:space:]]*$/{flag=1;next} flag{print}' \
    | sed '/^$/d'
}

# mcp_exec TOOL JSON — invoke and return the Result JSON.
mcp_exec() { _mcp_raw "$@"; }

# mem_retrieve NS KEY — exact-key lookup; emits the unwrapped JSON value or
# empty string if not found.
mem_retrieve() {
  local resp value
  resp="$(_mcp_raw memory_retrieve "$(printf '{"namespace":"%s","key":"%s"}' "$1" "$2")")" || return 1
  [ -z "$resp" ] && return 1
  # found:false OR value:null → emit nothing
  value="$(printf '%s' "$resp" | jq -c 'select(.found != false) | .value // empty' 2>/dev/null)"
  [ -z "$value" ] || [ "$value" = "null" ] && return 1
  printf '%s' "$value"
}

# mem_store NS KEY VALUE_JSON [TTL_SEC] — write a JSON value (must be a valid
# JSON literal; the CLI auto-decodes strings).
mem_store() {
  local ttl=""
  [ -n "${4:-}" ] && ttl=$(printf ',"ttl_seconds":%s' "$4")
  _mcp_raw memory_store "$(printf '{"namespace":"%s","key":"%s","value":%s%s}' "$1" "$2" "$3" "$ttl")"
}

# mem_list NS [PREFIX] — enumerate; the CLI returns an entries array.
mem_list() {
  local pref=""
  [ -n "${2:-}" ] && pref=$(printf ',"key_prefix":"%s"' "$2")
  _mcp_raw memory_list "$(printf '{"namespace":"%s"%s}' "$1" "$pref")"
}

# mem_search NS QUERY [LIMIT] — semantic vector search.
mem_search() {
  local lim="${3:-10}"
  _mcp_raw memory_search "$(printf '{"namespace":"%s","query":"%s","limit":%s}' "$1" "$2" "$lim")"
}
