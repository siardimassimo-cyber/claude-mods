import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Changed, FileTouch, Tab } from '../types'

const PANE = 'files'
const WIDTH = 100
const files = atom({ plugin: 'files-sidebar', key: 'files' } as const, [], { shape: 'files-1' })

// The highlighted file, by path so it stays put as the list reorders.
const selected = atom({ plugin: 'files-sidebar', key: 'selected' } as const, '')
const PREVIEW_BYTES = 16 * 1024

// The "All files" tab: every project file, a typed filter, and the highlighted row.
const tab = atom({ plugin: 'files-sidebar', key: 'tab' } as const, 'session' as Tab)
const allFiles = atom({ plugin: 'files-sidebar', key: 'allFiles' } as const, [])
const query = atom({ plugin: 'files-sidebar', key: 'query' } as const, '')
const allSel = atom({ plugin: 'files-sidebar', key: 'allSel' } as const, 0)
const MAX_SHOWN = 500

// Each edited file's session edits as unified-diff hunks, shown in place of its preview.
const patches = atom({ plugin: 'files-sidebar', key: 'patches' } as const, {})
// Under Code's 100000-character limit.
const MAX_PATCH = 90000

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
type EditResult = { structuredPatch?: Hunk[]; staged?: boolean; type?: string; content?: string }

export function toPatch(hunks: readonly Hunk[], created?: string): string {
  if (hunks.length === 0 && created !== undefined) {
    const lines = created.replace(/\n$/, '').split('\n')
    return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map(l => '+' + l)].join('\n')
  }
  return hunks
    .map(h => [`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`, ...h.lines].join('\n'))
    .join('\n')
}

// In a git repository the Session tab lists what git says changed; null elsewhere.
const git = atom({ plugin: 'files-sidebar', key: 'git' } as const, null)

// Cuts whole hunks off the end so a patch fits Code; '' when its first hunk alone is too big.
export function fit(patch: string, max = MAX_PATCH): string {
  return patch.length <= max ? patch : patch.slice(0, Math.max(0, patch.lastIndexOf('\n@@', max)))
}

async function refreshGit($: EngineInterface) {
  const cwd = await $.session.cwd()
  const copy = await $.vcs.detect({ path: cwd }).catch(() => null)
  const diff = copy ? await $.vcs.diff({ path: cwd, vcs: copy.vcs, base: 'head' }).catch(() => undefined) : undefined
  const changed: Changed[] | null =
    copy && diff?.files
      ? diff.files.map(f => ({
          path: `${copy.root}/${f.path}`,
          added: f.added,
          removed: f.removed,
          isUntracked: f.isUntracked,
          patch: f.isBinary ? '' : fit(f.patch ?? ''),
        }))
      : null
  await update($, git, () => changed)
}

// Newest edit on top, since the preview clips at its bottom; whole hunks drop off the end.
export function addPatch(old: string | undefined, patch: string, max = MAX_PATCH): string {
  const all = old ? `${patch}\n${old}` : patch
  if (all.length <= max) return all
  const at = all.lastIndexOf('\n@@', max)
  return at < 0 ? patch : all.slice(0, at)
}

// Subsequence match: every query char in order. Lower score is better.
export function score(path: string, q: string): number | undefined {
  if (!q) return 0
  const p = path.toLowerCase()
  let at = -1
  let first = -1
  for (const c of q.toLowerCase()) {
    if (c === ' ') continue
    at = p.indexOf(c, at + 1)
    if (at < 0) return undefined
    if (first < 0) first = at
  }
  const name = p.slice(p.lastIndexOf('/') + 1)
  const lq = q.toLowerCase()
  const inName = name.startsWith(lq) ? -2000 : name.includes(lq) ? -1000 : 0
  // A whole-name hit ranks by name length alone, so Button.tsx beats button-guide.md.
  return inName ? inName + name.length : (at - first) * 10 + first + p.length / 100
}

export function filter(list: readonly string[], q: string): string[] {
  return list
    .map(path => ({ path, s: score(path, q) }))
    .filter((x): x is { path: string; s: number } => x.s !== undefined)
    .sort((a, b) => a.s - b.s)
    .slice(0, MAX_SHOWN)
    .map(x => x.path)
}

const SKIP_DIRS = new Set(['.git', 'node_modules'])
const MAX_FILES = 5000

// Walks the working directory with $.fs, breadth first, so shallow files come first.
async function walkFiles($: EngineInterface): Promise<string[]> {
  const out: string[] = []
  const queue = ['']
  while (queue.length > 0 && out.length < MAX_FILES) {
    const dir = queue.shift() ?? ''
    const entries = await $.fs.list(dir || '.').catch(() => [])
    for (const entry of entries) {
      const path = dir ? `${dir}/${entry.name}` : entry.name
      if (entry.kind === 'file') out.push(path)
      else if (entry.kind === 'dir' && !SKIP_DIRS.has(entry.name)) queue.push(path)
    }
  }
  return out.slice(0, MAX_FILES)
}

async function loadProjectFiles($: EngineInterface) {
  // In a git repository, git knows what's ignored; elsewhere walk the folder.
  const git = await $.process.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard']).catch(() => undefined)
  const fromGit = git?.exitCode === 0 ? git.stdout.split('\n').filter(Boolean) : []
  const list = fromGit.length > 0 ? fromGit : await walkFiles($)
  if (list.length === 0) $.ui.toast('files-sidebar: no project files found in this folder.')
  await update($, allFiles, () => list)
}

async function moveAll($: EngineInterface, by: number) {
  const shown = filter(await read($, allFiles), await read($, query))
  await update($, allSel, n => Math.max(0, Math.min(shown.length - 1, n + by)))
}

async function pickedPath($: EngineInterface): Promise<string> {
  if ((await read($, tab)) === 'all') {
    const shown = filter(await read($, allFiles), await read($, query))
    return shown[Math.min(await read($, allSel), shown.length - 1)] ?? ''
  }
  const list = sessionList(await read($, files), await read($, git))
  const sel = await read($, selected)
  return (list.some(f => f.path === sel) ? sel : list[0]?.path) ?? ''
}

// The Session tab's two groups, in the order it draws and the arrows walk: changed files
// (git's list in a repository, else the ones Claude edited), then files Claude only read.
export function sessionGroups(list: readonly FileTouch[], changed: readonly Changed[] | null) {
  const edited = changed ?? list.filter(f => f.edits > 0)
  const readOnly = list.filter(f => f.edits === 0 && !edited.some(c => c.path === f.path))
  return { edited, readOnly }
}

const sessionList = (list: readonly FileTouch[], changed: readonly Changed[] | null) => {
  const { edited, readOnly } = sessionGroups(list, changed)
  return [...edited, ...readOnly]
}

async function move($: EngineInterface, by: number) {
  const list = sessionList(await read($, files), await read($, git))
  if (list.length === 0) return
  const current = await read($, selected)
  const at = list.findIndex(f => f.path === current)
  const next = Math.max(0, Math.min(list.length - 1, at < 0 ? 0 : at + by))
  await update($, selected, () => list[next]?.path ?? '')
}

// A comment for Claude: `// @claude make this async`, in any comment syntax.
const MARKER = /@claude\b:?\s*(.*)$/

// The comment opener left before `@claude`, so a trailing comment comes off its code line cleanly.
const OPENER = /\s*(\/\/+|#+|--+|;+|%+|\/\*+|<!--|\{\{!--|\{#)\s*$/

export type Note = { line: number; note: string; code: string }

// Takes the @claude comments out of `text`. Each note points at the code it was about, by its
// line in the cleaned text: a comment on its own line at the next non-blank line, a trailing one
// at its own. `keep` counts the comment lines that were there before: that many copies of each stay.
export function takeNotes(text: string, keep: ReadonlyMap<string, number> = new Map()): { text: string; notes: Note[] } {
  const left = new Map(keep)
  const out: string[] = []
  const notes: Note[] = []
  let waiting: string[] = []
  const attach = (code: string) => {
    for (const note of waiting) notes.push({ line: out.length, note, code: code.trim() })
    waiting = []
  }
  for (const l of text.split('\n')) {
    const kept = left.get(l) ?? 0
    if (kept > 0) left.set(l, kept - 1)
    const m = kept > 0 ? null : MARKER.exec(l)
    const note = m?.[1]?.replace(/\s*(\*\/|-->|--}}|#})\s*$/, '').trim()
    if (!m || !note) {
      out.push(l)
      if (l.trim()) attach(l)
      continue
    }
    const code = l.slice(0, m.index).replace(OPENER, '')
    if (!code.trim()) {
      waiting.push(note)
      continue
    }
    out.push(code.trimEnd())
    waiting.push(note)
    attach(code)
  }
  // Comments at the end of the file point at its last line.
  attach(out.findLast(l => l.trim()) ?? '')
  return { text: out.join('\n'), notes }
}

export function markerCounts(text: string): Map<string, number> {
  const counts = new Map<string, number>()
  for (const l of text.split('\n')) if (MARKER.exec(l)?.[1]?.trim()) counts.set(l, (counts.get(l) ?? 0) + 1)
  return counts
}

// Unified hunks from `old` to the file at `path` as it is now, by the system's `diff`; '' when the same.
async function diffFile($: EngineInterface, old: string, path: string): Promise<string> {
  const tmp = `${((await $.env.get('TMPDIR')) || '/tmp').replace(/\/$/, '')}/files-sidebar-${Date.now()}.orig`
  try {
    await $.fs.write(tmp, old)
    const run = await $.process.run(['diff', '-U3', tmp, path])
    // diff exits 1 when the files differ; the ---/+++ header pair is dropped.
    return run.exitCode === 1 ? run.stdout.split('\n').slice(2).join('\n').trimEnd() : ''
  } finally {
    await $.fs.remove(tmp).catch(() => undefined)
  }
}

async function openInEditor($: EngineInterface, path: string) {
  const original = await $.fs.read(path).catch(() => undefined)
  await runEditor($, path)
  // A failed read must not lead to a write: it would empty the file.
  const after = await $.fs.read(path).catch(() => undefined)
  if (after === undefined || after.includes('\0')) return
  // Comments already in the file are not yours from this edit: leave them be.
  const { text: cleaned, notes } = takeNotes(after, markerCounts(original ?? ''))
  if (notes.length > 0) await sendNotes($, path, cleaned, notes)
  await refreshGit($)
  // Your own changes join the file's diff in the sidebar, as Claude's do.
  if (original === undefined || original.includes('\0')) return
  const patch = await diffFile($, original, path).catch(() => '')
  // Keyed by absolute path, as tool calls give it: the All files tab hands a relative one.
  const key = path.startsWith('/') ? path : `${await $.session.cwd()}/${path}`
  if (patch) await update($, patches, all => ({ ...all, [key]: addPatch(all[key], patch) }))
}

async function sendNotes($: EngineInterface, path: string, cleaned: string, notes: Note[]) {
  const cwd = await $.session.cwd()
  const shown = path.startsWith(cwd + '/') ? path.slice(cwd.length + 1) : path
  const text = notes.map(n => `${shown}:${n.line} ${n.note}\n  > ${n.code}`).join('\n') + '\n'
  try {
    await $.fs.write(path, cleaned)
  } catch (err) {
    $.ui.toast(`files-sidebar: could not remove the @claude comments from ${shown}: ${String(err)}`)
    return
  }
  const filled = await $.prompt.fill({ text, mode: 'append' })
  if (!filled.isFilled) $.ui.toast(`files-sidebar: could not fill the prompt with your @claude comments:\n${text}`, { timeoutMs: 20000 })
}

async function runEditor($: EngineInterface, path: string) {
  const editor = (await $.env.get('VISUAL')) || (await $.env.get('EDITOR')) || 'vi'
  // shortcut: splits $EDITOR on spaces, so a quoted editor path with spaces won't parse
  const run = await $.process
    .run([...editor.split(/\s+/).filter(Boolean), path], { terminal: true })
    .catch((err: unknown) => ({ exitCode: -1, stderr: String(err) }))
  if (run.exitCode !== 0) {
    $.ui.toast(`Could not open ${path} with ${editor} (exit ${run.exitCode}): ${run.stderr.slice(0, 300)}`, {
      timeoutMs: 20000,
    })
  }
}

// Paths a tool is working on now, and the frame of their pulse.
const active = atom({ plugin: 'files-sidebar', key: 'active' } as const, [])
const phase = atom({ plugin: 'files-sidebar', key: 'phase' } as const, 0)
const PULSE = ['blue', 'cyan', 'white', 'cyan'] as const

const EDITS = new Set(['Edit', 'Write', 'NotebookEdit'])

function pathOf(input: unknown): string | undefined {
  const i = input as { file_path?: unknown; notebook_path?: unknown }
  const p = i?.file_path ?? i?.notebook_path
  return typeof p === 'string' ? p : undefined
}

export const register: Register = on => {
  let pulse: { cancel: () => void } | undefined
  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'files',
      description: 'Toggle the files sidebar: changed files (git, or Claude\'s edits) with their diffs, and a tab to find and open any project file',
    })
    // A reload drops the pulse timer, so drop the paths it was pulsing too.
    await update($, active, () => [])
    $.clock.after(0, () => void refreshGit($))
    return next(e)
  })

  // Catches changes made outside Claude (another terminal, an editor) before each prompt.
  on('prompt.submit', async ($, e, next) => {
    $.clock.after(0, () => void refreshGit($))
    return next(e)
  })

  on('command.run', { command: 'files' }, async $ => {
    const isShown = (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)
    if (isShown) {
      await $.ui.close({ id: PANE })
      return { text: 'Files sidebar closed.' }
    }
    const opened = await $.ui.open({ id: PANE, title: 'Files', columns: WIDTH, backgroundColor: 'black', focus: true })
    $.clock.after(0, () => void refreshGit($))
    return { text: opened.isPlaced ? 'Files sidebar opened.' : `Files sidebar not shown: ${opened.reason}` }
  })

  on('tool.call', async ($, e, next) => {
    const working = pathOf(e)
    if (!working) {
      const ran = await next(e)
      // A shell command may have changed files.
      if (e.tool === 'Bash') $.clock.after(0, () => void refreshGit($))
      return ran
    }
    await update($, active, list => [...list, working])
    pulse ??= $.clock.every(300, () => void update($, phase, n => (n + 1) % PULSE.length))
    let ran
    try {
      ran = await next(e)
    } finally {
      // Edits finish in milliseconds: keep the pulse 2s past the call so it can be seen.
      $.clock.after(2000, async () => {
        const left = await update($, active, list => {
          const i = list.indexOf(working)
          return i < 0 ? list : [...list.slice(0, i), ...list.slice(i + 1)]
        })
        if (left.length === 0) {
          pulse?.cancel()
          pulse = undefined
        }
      })
    }
    const isEdit = EDITS.has(e.tool)
    const path = pathOf(e)
    if (!path || (!isEdit && e.tool !== 'Read') || !('result' in ran) || ran.isError) return ran
    await update($, files, list => {
      const old = list.find(f => f.path === path) ?? { path, edits: 0, reads: 0, last: 0 }
      const now: FileTouch = {
        ...old,
        edits: old.edits + (isEdit ? 1 : 0),
        reads: old.reads + (isEdit ? 0 : 1),
        last: Date.now(),
      }
      return [now, ...list.filter(f => f.path !== path)].slice(0, 300)
    })
    if (isEdit) {
      const r = ran.result as EditResult
      const patch = r.staged ? '' : toPatch(r.structuredPatch ?? [], r.type === 'create' ? r.content : undefined)
      if (patch) await update($, patches, all => ({ ...all, [path]: addPatch(all[path], patch) }))
      // Follow the latest edit so its diff is the one on show.
      await update($, selected, () => path)
      $.clock.after(0, () => void refreshGit($))
    }
    return ran
  })

  // ctrl+l at the prompt moves the keyboard into the sidebar (opening it if closed); Esc gives it back.
  on('ui.key', { component: 'Prompt' }, async ($, e, next) => {
    if (!(e.ctrl && e.key === 'l')) return next(e)
    await $.ui.open({ id: PANE, title: 'Files', columns: WIDTH, backgroundColor: 'black', focus: true })
    return {}
  })

  on('ui.key', { component: 'Pane', requestId: PANE }, async ($, e, next) => {
    const isAll = (await read($, tab)) === 'all'
    // A key hook must answer fast or it is aborted with every call it made, so slow
    // work (listing files, the editor holding the terminal) runs from a timer after it returns.
    if (e.key === 'tab') {
      await update($, tab, () => (isAll ? 'session' : 'all'))
      $.clock.after(0, () => void (isAll ? refreshGit($) : loadProjectFiles($)))
      return {}
    }
    if (e.key === 'return') {
      const path = await pickedPath($)
      if (path) $.clock.after(0, () => void openInEditor($, path))
      return {}
    }
    if (isAll) {
      if (e.key === 'up') return (await moveAll($, -1), {})
      if (e.key === 'down') return (await moveAll($, 1), {})
      if (e.key === 'pageup') return (await moveAll($, -10), {})
      if (e.key === 'pagedown') return (await moveAll($, 10), {})
      if (e.key === 'backspace' || e.key === 'delete') {
        await update($, query, q => q.slice(0, -1))
        await update($, allSel, () => 0)
        return {}
      }
      // A plain printable key types into the filter.
      if (e.key.length === 1 && !e.ctrl && !e.meta) {
        await update($, query, q => q + e.key)
        await update($, allSel, () => 0)
        return {}
      }
      return next(e)
    }
    if (e.key === 'up' || e.key === 'k') return (await move($, -1), {})
    if (e.key === 'down' || e.key === 'j') return (await move($, 1), {})
    return next(e)
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Code } = $.ui.resolve(e)
    const [list, cwd, busy, changed] = await Promise.all([read($, files), $.session.cwd(), read($, active), read($, git)])
    // Only read the pulse frame while something works, so an idle pane is not redrawn.
    const color = busy.length > 0 ? PULSE[await read($, phase)] : undefined
    const { edited, readOnly } = sessionGroups(list, changed)
    const fresh = [...new Set(busy)].filter(p => !list.some(f => f.path === p) && !edited.some(f => f.path === p))
    const short = (p: string) => (p.startsWith(cwd + '/') ? p.slice(cwd.length + 1) : p)
    const current = await read($, tab)
    const sel = await pickedPath($)
    // The body's rows, less the tab row and the hint.
    const rows = e.props.scroll.bodyRows - 2
    const maxList = Math.floor(rows * 0.4)
    const sessionRows = fresh.length + (edited.length ? edited.length + 1 : 0) + (readOnly.length ? readOnly.length + 1 : 0) +
      (edited.length && readOnly.length ? 1 : 0)
    // The list takes what it needs up to 40%; the preview fills the rest.
    const listRows = current === 'all' ? maxList : Math.max(1, Math.min(sessionRows, maxList))
    const previewRows = Math.max(3, rows - listRows)

    const row = (f: FileTouch | Changed) => {
      const isSel = f.path === sel
      const isChanged = !('edits' in f) || f.edits > 0
      return (
        <Text wrap="truncate-start">
          <Text color={isSel ? 'white' : undefined} bold={isSel}>{isSel ? '› ' : '  '}</Text>
          {busy.includes(f.path) ? (
            <Text bold color={color}>{short(f.path)}</Text>
          ) : (
            <Text
              bold={isSel}
              color={isSel ? 'white' : isChanged ? 'blue' : undefined}
              dimColor={!isSel && !isChanged}
            >
              {short(f.path)}
            </Text>
          )}
          {'edits' in f ? (
            f.edits > 0 ? <Text dimColor>{` ×${f.edits}`}</Text> : null
          ) : f.isUntracked ? (
            <Text color="green">{' new'}</Text>
          ) : (
            <Text>
              {f.added ? <Text color="green">{` +${f.added}`}</Text> : null}
              {f.removed ? <Text color="red">{` -${f.removed}`}</Text> : null}
            </Text>
          )}
        </Text>
      )
    }

    const allTab = async () => {
      const [all, q, n] = await Promise.all([read($, allFiles), read($, query), read($, allSel)])
      const shown = filter(all, q)
      const room = Math.max(3, listRows - 1)
      const top = Math.max(0, Math.min(n - Math.floor(room / 2), shown.length - room))
      return (
        <Box flexDirection="column" height={listRows} flexShrink={0} overflow="hidden">
          <Text wrap="truncate-start">
            <Text color="blue">{'› '}</Text>
            {q ? <Text>{q}</Text> : <Text dimColor>type to filter</Text>}
            <Text dimColor>{`  ${shown.length}${shown.length === MAX_SHOWN ? '+' : ''}/${all.length}`}</Text>
          </Text>
          {shown.slice(top, top + room).map((p, i) =>
            top + i === n ? (
              <Text wrap="truncate-start" bold color="white">{`› ${p}`}</Text>
            ) : (
              <Text wrap="truncate-start">{`  ${p}`}</Text>
            ),
          )}
        </Box>
      )
    }

    const diff =
      current !== 'session' || !sel
        ? undefined
        : changed
          ? changed.find(f => f.path === sel)?.patch || undefined
          : (await read($, patches))[sel]
    let preview = ''
    if (sel && !diff) {
      const text = await $.fs.read(sel, { length: PREVIEW_BYTES }).catch(() => '(file not readable)')
      preview = text.includes('\0') ? '(binary file)' : text.split('\n').slice(0, previewRows - 3).join('\n')
    }

    return (
      <Box flexDirection="column">
        <Text>
          <Text bold={current === 'session'} color={current === 'session' ? 'white' : undefined} dimColor={current !== 'session'} underline={current === 'session'}>
            Session
          </Text>
          <Text dimColor>{'  '}</Text>
          <Text bold={current === 'all'} color={current === 'all' ? 'white' : undefined} dimColor={current !== 'all'} underline={current === 'all'}>
            All files
          </Text>
        </Text>
        {current === 'all' ? await allTab() : (
        <Box flexDirection="column" height={listRows} flexShrink={0} overflow="hidden">
          {edited.length === 0 && readOnly.length === 0 && fresh.length === 0 && (
            <Text dimColor>{changed ? 'No changes against HEAD, no files read yet.' : 'No files touched yet.'}</Text>
          )}
          {fresh.map(p => (
            <Text wrap="truncate-start" bold color={color}>{`  ${short(p)}`}</Text>
          ))}
          {edited.length > 0 && <Text bold>{`${changed ? 'Changed' : 'Edited'} (${edited.length})`}</Text>}
          {edited.map(row)}
          {edited.length > 0 && readOnly.length > 0 && <Text> </Text>}
          {readOnly.length > 0 && <Text bold>{`Read (${readOnly.length})`}</Text>}
          {readOnly.map(row)}
        </Box>
        )}
        {sel ? (
          <Box flexDirection="column" borderStyle="round" borderColor="white" paddingX={1} height={previewRows} flexShrink={0} overflow="hidden">
            {diff ? (
              <Code source={diff} path={sel} format="diff" wrap="wrap" />
            ) : (
              <Code source={preview || ' '} path={sel} startLine={1} wrap="wrap" />
            )}
          </Box>
        ) : null}
        <Text dimColor wrap="truncate-end">{current === 'all' ? 'type to filter · ↑↓ · Enter open · Tab' : '↑↓ · Enter open · Tab all files'}</Text>
      </Box>
    )
  })
}
