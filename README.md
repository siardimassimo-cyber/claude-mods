# claude-mods

Mods for Claude Code.

## answers-only

Hides tool calls, tool output and code blocks in the transcript, leaving only Claude's text answers. Press ctrl+o (or run with `--verbose`) to see tool calls and their output again; code blocks stay hidden there too, so use `/copy` to get one.

## top-status

A status bar directly above the prompt box, with no line under it: model, permission mode and context used on the left, the folder and git branch on the right. It hides the status line under the prompt.

## Install

At the prompt of a terminal session:

```
/plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
/plugin install top-status --marketplace siardimassimo-cyber/claude-mods
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
claude plugin install top-status --marketplace siardimassimo-cyber/claude-mods
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `siardimassimo-cyber/claude-mods`, then Add plugin.

This repository is private: installing needs read access on GitHub and a git credential for github.com on your machine (an SSH key, or `gh auth login` then `gh auth setup-git`).
