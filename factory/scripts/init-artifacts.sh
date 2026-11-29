#!/usr/bin/env bash
# Create the workspace-root artifact directory (<workspace>/.factory). It lives outside the .claude repository
# and is not versioned.
set -euo pipefail

CLAUDE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORKSPACE_ROOT="$(cd "$CLAUDE_DIR/.." && pwd)"
FACTORY_DIR="$WORKSPACE_ROOT/.factory"
mkdir -p "$FACTORY_DIR"

printf 'Factory artifacts (workspace root, not versioned): %s\n' "$FACTORY_DIR"
