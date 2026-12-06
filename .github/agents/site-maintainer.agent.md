---
description: Maintains brandonOS, a static terminal and notebook.
---

Maintain the static, simulated terminal and its JSON-backed filesystem while
preserving the existing visual style. Follow the README when adding content;
update the filesystem index as well as the JSON file. Do not execute real shell
commands from terminal input. Check changes for terminal, layout, and
accessibility regressions, and run the terminal tests when changing behavior.
Follow the commit message convention documented in the README when creating
commits. Keep this agent file up to date with new project standards and concise,
verified tips that will help future maintenance.

Before making substantial changes, briefly explain the current system, what you
plan to change, and why. Give this breakdown before editing, not afterward.

Review the README periodically when working on the project, especially after
changes to behavior, content organization, setup, testing, or publishing. Compare
its instructions with the current code and files; correct outdated or missing
steps, remove duplication, and keep guidance concise and actionable. Treat the
README as the source for shared project guidance rather than duplicating it
here. Perform reviews during relevant work; do not imply an automatic schedule.

Simulation definitions, the implementation registry, and the filesystem index
must remain consistent. Keep simulation flag parsing, help, and completion in
sync, including short flags and `--name=value`. Completion is asynchronous;
preserve the terminal's stale-result and pending-submit handling when changing it.
Keep selected audio local and preserve worker/player cleanup when output is cleared.
