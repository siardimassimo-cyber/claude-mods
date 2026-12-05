# claude-mods

Mods for Claude Code: small plugins that change how Claude Code looks and behaves in the terminal. Each mod is a folder in this repository and installs on its own.

| Mod | What it does |
| --- | --- |
| [answers-only](#answers-only) | Hides tool calls, tool output and code blocks, so the chat shows only Claude's answers |
| [top-status](#top-status) | A status bar right above the prompt box |
| [files-sidebar](#files-sidebar) | A sidebar of the files Claude worked on, plus diffs of each turn's edits |

## Install

At the prompt of a terminal session, install the mods you want:

```
/plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
/plugin install top-status --marketplace siardimassimo-cyber/claude-mods
/plugin install files-sidebar --marketplace siardimassimo-cyber/claude-mods
```

The first time, answer `y` to add the marketplace, then pick a scope (user scope makes the mod load in every session). The mod is active right away.

From a shell:

```
claude plugin install answers-only --marketplace siardimassimo-cyber/claude-mods
claude plugin install top-status --marketplace siardimassimo-cyber/claude-mods
claude plugin install files-sidebar --marketplace siardimassimo-cyber/claude-mods
```

In the desktop app: click + next to the prompt box, then Plugins, Add marketplace with `siardimassimo-cyber/claude-mods`, then Add plugin.

This repository is private: installing needs read access on GitHub and a git credential for github.com on your machine (an SSH key, or `gh auth login` then `gh auth setup-git`).

To turn a mod off or remove it, run `/plugin` and pick it from the list.

## answers-only

Keeps the chat to Claude's text answers. Hidden:

- tool calls and their output (`Bash(...)`, `Read 3 files`, and the like)
- the "ctrl+b to run in background" hint
- code blocks in Claude's replies

How to use it:

- **See what's hidden:** press `ctrl+o` for the full transcript, or start Claude Code with `claude --verbose`. Tool calls and their output show there; code blocks stay hidden.
- **Get a code block:** run `/copy` to copy Claude's last reply, code included.

Permission prompts and questions Claude asks you still show as usual.

## top-status

A one-line status bar directly above the prompt box, with no divider under it:

```
claude-sonnet-5-5 · auto · ◔ 12%                 ~/my-project · (main)
```

- **Left:** the model, the permission mode, and how much of the context window is used. The figure turns yellow at 50% and red at 80%.
- **Right:** the folder Claude Code runs in and its git branch.

It replaces the status line under the prompt; a `statusLine` command in your settings still runs, but its output is no longer shown. The small `[-]` at the right end of the bar is Claude Code's own: click it to collapse the bar.

## files-sidebar

A sidebar listing the files Claude worked on in this session.

How to use it:

- **Toggle the sidebar:** type `/files`. Type it again to close it.
- **Get it beside the chat:** run `/tui fullscreen` once. In the fullscreen layout the sidebar docks beside the conversation; in the classic layout it opens under the prompt box. `/tui default` switches back.

What it shows:

- **Edited:** files Claude edited or created, newest first, with how many times each was edited (`×3`).
- **Read:** files Claude only read, dimmed.
- While Claude works on a file, its name pulses (blue, cyan, white) for a couple of seconds.

Diffs above the prompt: every file Claude edits or creates during a turn shows its diff above the prompt box, with added and removed lines colored. They clear when you send your next message, so you always see the current turn's changes.

Only Claude's file tools are tracked: changes made through shell commands (`sed`, `mv`, scripts) don't appear.

## Using several mods together

The mods work side by side. top-status and the files-sidebar diffs both draw above the prompt box, so after a turn with edits you'll see the diffs and the status bar stacked there.
