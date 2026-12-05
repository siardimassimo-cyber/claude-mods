# claude-mods

Mods for Claude Code.

## answers-only

Hides tool calls, tool output and code blocks in the transcript, leaving only Claude's text answers. Press ctrl+o (or run with `--verbose`) to see tool calls and their output again; code blocks stay hidden there too, so use `/copy` to get one.

## Install

At the prompt of a terminal session:

```
/plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
```

Answer `y` to add the marketplace, then pick a scope.

From a shell:

```
claude plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `siardimassimo-cyber/claude-mods`, then Add plugin.

This repository is private: installing needs read access on GitHub and a git credential for github.com on your machine (an SSH key, or `gh auth login` then `gh auth setup-git`).
