# CONTNM-180-native-editor-spike — state
shell: bash (bash -ic, JDK 21 via `sdk use java 21.0.11-tem`)
phase: spike (running)
User request: spike whether a Theia-native embedded Monaco editor on a temp file gets completion from the existing fwcd.kotlin VSX plugin; if yes, plan replacing the bridge.
Autopilot. No commits. Spike code is throwaway unless it proves the route.

## Build (user approved plan: "Go ahead ... from workbench commit b8db88b ... clean start")
- continuum-workbench: new branch CONTNM-180-native-editor created from b8db88b (before any LSP work). Branch CONTNM-180 (with the bridge, commits 45ed18c, efdfe8a) is left untouched; reuse code via `git show efdfe8a:<path>`.
- continuum-feature-base (CONTNM-180) already reports options.scriptContext: unchanged.
- phase: 3 build
