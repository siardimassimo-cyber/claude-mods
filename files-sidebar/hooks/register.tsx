import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { FileTouch, Tab } from '../types'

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
  return (await read($, selected)) || ordered(await read($, files))[0]?.path || ''
}

// Edited files first, then read-only ones: the order the sidebar draws and arrows walk.
function ordered(list: readonly FileTouch[]): FileTouch[] {
  return [...list.filter(f => f.edits > 0), ...list.filter(f => f.edits === 0)]
}

async function move($: EngineInterface, by: number) {
  const list = ordered(await read($, files))
  if (list.length === 0) return
  const current = await read($, selected)
  const at = list.findIndex(f => f.path === current)
  const next = Math.max(0, Math.min(list.length - 1, at < 0 ? 0 : at + by))
  await update($, selected, () => list[next]?.path ?? '')
}

async function openInEditor($: EngineInterface, path: string) {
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
      description: 'Toggle the files sidebar: files Claude worked on, and a tab to find and open any project file',
    })
    // A reload drops the pulse timer, so drop the paths it was pulsing too.
    await update($, active, () => [])
    return next(e)
  })

  on('command.run', { command: 'files' }, async $ => {
    const isShown = (await $.ui.panes()).some(p => p.id === PANE && p.isPlaced)
    if (isShown) {
      await $.ui.close({ id: PANE })
      return { text: 'Files sidebar closed.' }
    }
    const opened = await $.ui.open({ id: PANE, title: 'Files', columns: WIDTH, backgroundColor: 'black', focus: true })
    return { text: opened.isPlaced ? 'Files sidebar opened.' : `Files sidebar not shown: ${opened.reason}` }
  })

  on('tool.call', async ($, e, next) => {
    const working = pathOf(e)
    if (!working) return next(e)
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
      if (!isAll) $.clock.after(0, () => void loadProjectFiles($))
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
    const [list, cwd, busy] = await Promise.all([read($, files), $.session.cwd(), read($, active)])
    // Only read the pulse frame while something works, so an idle pane is not redrawn.
    const color = busy.length > 0 ? PULSE[await read($, phase)] : undefined
    const fresh = [...new Set(busy)].filter(p => !list.some(f => f.path === p))
    const short = (p: string) => (p.startsWith(cwd + '/') ? p.slice(cwd.length + 1) : p)
    const edited = list.filter(f => f.edits > 0)
    const readOnly = list.filter(f => f.edits === 0)
    const current = await read($, tab)
    const sel = await pickedPath($)
    const rows = e.viewport?.rows ?? 30
    const previewRows = Math.max(6, Math.floor(rows * 0.45))
    const listRows = rows - previewRows - 3

    const row = (f: FileTouch) => {
      const isSel = f.path === sel
      return (
        <Text wrap="truncate-start">
          <Text color={isSel ? 'white' : undefined} bold={isSel}>{isSel ? '› ' : '  '}</Text>
          {busy.includes(f.path) ? (
            <Text bold color={color}>{short(f.path)}</Text>
          ) : (
            <Text
              bold={isSel}
              color={isSel ? 'white' : f.edits > 0 ? 'blue' : undefined}
              dimColor={!isSel && f.edits === 0}
            >
              {short(f.path)}
            </Text>
          )}
          {f.edits > 0 ? <Text dimColor>{` ×${f.edits}`}</Text> : null}
        </Text>
      )
    }

    const allTab = async () => {
      const [all, q, n] = await Promise.all([read($, allFiles), read($, query), read($, allSel)])
      const shown = filter(all, q)
      const room = Math.max(3, listRows - 1)
      const top = Math.max(0, Math.min(n - Math.floor(room / 2), shown.length - room))
      return (
        <Box flexDirection="column" height={listRows}>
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

    const diff = current === 'session' && sel ? (await read($, patches))[sel] : undefined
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
        <Box flexDirection="column" height={listRows} overflowY={e.viewport?.isFullscreen ? 'scroll' : undefined}>
          {list.length === 0 && fresh.length === 0 && <Text dimColor>No files touched yet.</Text>}
          {fresh.map(p => (
            <Text wrap="truncate-start" bold color={color}>{`  ${short(p)}`}</Text>
          ))}
          {edited.length > 0 && <Text bold>{`Edited (${edited.length})`}</Text>}
          {edited.map(row)}
          {edited.length > 0 && readOnly.length > 0 && <Text> </Text>}
          {readOnly.length > 0 && <Text bold>{`Read (${readOnly.length})`}</Text>}
          {readOnly.map(row)}
        </Box>
        )}
        {sel ? (
          <Box flexDirection="column" borderStyle="round" borderColor="white" paddingX={1} height={previewRows} overflow="hidden">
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
