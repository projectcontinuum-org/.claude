#!/usr/bin/env bash
# Runs a command in the user's own shell environment, so tools installed through nvm, sdkman, jenv, pyenv,
# Homebrew, asdf and similar (which are set up only in the user's profile files) are found.
#
# The user's shell is detected from $SHELL (override with -s). Its profile files are sourced explicitly, in order:
#   bash: ~/.bash_profile (or ~/.profile), then ~/.bashrc
#   zsh : ~/.zshenv, ~/.zprofile, ~/.zsh_profile, then ~/.zshrc
# Missing files are skipped. The shell is started interactive (-i) because many profiles (nvm, sdkman) return early
# in a non-interactive shell; the files are also sourced explicitly.
#
# Usage: run-with-env.sh [-s bash|zsh|sh] [--] command [args...]      (a single quoted string also works)
#   run-with-env.sh yarn --version
#   run-with-env.sh 'cd continuum-workbench && yarn test'
set -uo pipefail

SHELL_NAME="$(basename "${SHELL:-bash}")"
while [[ $# -gt 0 ]]; do
  case "$1" in
    -s|--shell) SHELL_NAME="$(basename "$2")"; shift 2 ;;
    --) shift; break ;;
    *) break ;;
  esac
done
[[ $# -eq 0 ]] && { echo "Error: no command given" >&2; exit 1; }

case "$SHELL_NAME" in
  zsh) INIT='for f in ~/.zshenv ~/.zprofile ~/.zsh_profile ~/.zshrc; do [ -r "$f" ] && . "$f" >/dev/null 2>&1; done' ;;
  *)   SHELL_NAME=bash
       INIT='for f in ~/.bash_profile ~/.profile ~/.bashrc; do [ -r "$f" ] && . "$f" >/dev/null 2>&1; done' ;;
esac
command -v "$SHELL_NAME" >/dev/null 2>&1 || SHELL_NAME=bash

# "$*" joins the arguments, so both a quoted command string and separate words work.
exec "$SHELL_NAME" -i -c "$INIT; $*" 2> >(grep -v -e 'no job control' -e 'cannot set terminal process group' >&2)
