# claude-mods

Mods for Claude Code.

## Install

No need to clone this repository: Claude Code downloads the mods from GitHub. Run this at the Claude Code prompt:

```
/plugin install clean-ui --marketplace siardimassimo-cyber/claude-mods
/plugin install files-sidebar --marketplace siardimassimo-cyber/claude-mods
```

The first time, answer `y` to add the marketplace. The repository is private: you need read access on GitHub and a git credential for github.com.

## clean-ui

- Hides tool calls, tool output and code blocks. `ctrl+o` shows tool output again.
- Writes **DONE** beneath each answered turn (not after interrupted or failed turns).
- A status bar under the prompt, in place of the status line command: model, mode, context used, plan usage (5-hour and weekly windows with time to reset, as `/usage` shows), folder, git branch.

## files-sidebar

- `/files` toggles the sidebar, `ctrl+l` jumps into it, `Esc` goes back.
- **Session** tab: in a git repository, every file git reports changed against HEAD (untracked included), with its git diff; elsewhere, the files Claude edited, with a diff of the session's edits (yours in the editor too), newest on top. Files Claude only read are listed below. Files pulse while being worked on, and each new edit selects its file.
- `@claude` comments: write `// @claude make this async` (any comment syntax) in a file opened with `Enter`. When the editor closes, the comment is removed from the file and lands in the prompt as `file:line note` with the line of code it was about.
- **All files** tab: type to filter any project file.
- `Tab` switches tabs, `↑↓` move, `Enter` opens the file in `$EDITOR`.
- For a real sidebar beside the chat, run `/tui fullscreen`.

## Develop

Each mod is a folder: `.claude-plugin/plugin.json` (manifest), `hooks/register.tsx` (the code), `types/index.d.ts` (its `$.state` contract, if it keeps state) and `hooks/*.test.ts`. `.claude-plugin/marketplace.json` at the root lists the mods.

1. Clone and start Claude Code with the mod loaded from disk. Saving a file reloads it:

   ```
   git clone git@github.com:siardimassimo-cyber/claude-mods.git
   cd claude-mods
   claude --plugin-dir ./clean-ui --plugin-dir ./files-sidebar
   ```

   If you installed the mod from the marketplace, run `/plugin uninstall <mod>` first so it does not load twice.

2. Once loaded, Claude Code writes the API types to `<mod>/.claude-plugin/types/` (generated, do not edit). Check your changes:

   ```
   claude plugin validate ./clean-ui   # manifest and hooks, as the engine reads them
   tsc -p ./clean-ui                    # type-check
   claude plugin test ./clean-ui        # run hooks/*.test.ts
   ```

3. Run with `claude --debug` to see hooks the engine skipped and why.

4. To add a mod, create its folder as above, add it to `.claude-plugin/marketplace.json` and to the Install section. Bump `version` in a mod's `plugin.json` when you release a change, so `claude plugin update` picks it up.
