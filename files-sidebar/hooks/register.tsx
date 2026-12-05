import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { FileDiff, FileTouch } from '../types'

const PANE = 'files'
const files = atom({ plugin: 'files-sidebar', key: 'files' } as const, [], { shape: 'files-1' })

// The edits of the current turn, drawn as diffs above the prompt; reset on each prompt.
const diffs = atom({ plugin: 'files-sidebar', key: 'diffs' } as const, [], { shape: 'diffs-1' })

// Paths a tool is working on now, and the frame of their pulse.
const active = atom({ plugin: 'files-sidebar', key: 'active' } as const, [])
const phase = atom({ plugin: 'files-sidebar', key: 'phase' } as const, 0)
const PULSE = ['blue', 'cyan', 'white', 'cyan'] as const

type EditResult = { filePath: string; structuredPatch?: Hunk[]; staged?: boolean; type?: string; content?: string }
type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }

export function toPatch(hunks: readonly Hunk[], created?: string): string {
  if (hunks.length === 0 && created !== undefined) {
    const lines = created.replace(/\n$/, '').split('\n')
    return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map(l => '+' + l)].join('\n')
  }
  return hunks
    .map(h => [`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`, ...h.lines].join('\n'))
    .join('\n')
}

const EDITS = new Set(['Edit', 'Write', 'NotebookEdit'])

function pathOf(input: unknown): string | undefined {
  const i = input as { file_path?: unknown; notebook_path?: unknown }
  const p = i?.file_path ?? i?.notebook_path
  return typeof p === 'string' ? p : undefined
}

export const register: Register = on => {
  let pulse: { cancel: () => void } | undefined
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'files', description: 'Toggle the sidebar of files Claude worked on' })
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
    const opened = await $.ui.open({ id: PANE, title: 'Files', columns: 36, backgroundColor: 'black' })
    return { text: opened.isPlaced ? 'Files sidebar opened.' : `Files sidebar not shown: ${opened.reason}` }
  })

  on('prompt.submit', async ($, e, next) => {
    await update($, diffs, () => [])
    return next(e)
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
    if ((e.tool === 'Edit' || e.tool === 'Write') && 'result' in ran && !ran.isError) {
      const r = ran.result as EditResult
      const patch = r.staged ? '' : toPatch(r.structuredPatch ?? [], r.type === 'create' ? r.content : undefined)
      if (patch) await update($, diffs, list => [...list, { path: r.filePath, patch }].slice(-20))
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
    return ran
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const [list, cwd, busy] = await Promise.all([read($, files), $.session.cwd(), read($, active)])
    // Only read the pulse frame while something works, so an idle pane is not redrawn.
    const color = busy.length > 0 ? PULSE[await read($, phase)] : undefined
    const fresh = [...new Set(busy)].filter(p => !list.some(f => f.path === p))
    const short = (p: string) => (p.startsWith(cwd + '/') ? p.slice(cwd.length + 1) : p)
    const edited = list.filter(f => f.edits > 0)
    const readOnly = list.filter(f => f.edits === 0)
    const row = (f: FileTouch) => (
      <Text wrap="truncate-start">
        {busy.includes(f.path) ? (
          <Text bold color={color}>{short(f.path)}</Text>
        ) : (
          <Text color={f.edits > 0 ? 'blue' : undefined} dimColor={f.edits === 0}>{short(f.path)}</Text>
        )}
        {f.edits > 0 ? <Text dimColor>{` ×${f.edits}`}</Text> : null}
      </Text>
    )

    return (
      <Box flexDirection="column" overflowY={e.viewport?.isFullscreen ? 'scroll' : undefined}>
        {list.length === 0 && fresh.length === 0 && <Text dimColor>No files touched yet.</Text>}
        {fresh.map(p => (
          <Text wrap="truncate-start" bold color={color}>{short(p)}</Text>
        ))}
        {edited.length > 0 && <Text bold>{`Edited (${edited.length})`}</Text>}
        {edited.map(row)}
        {edited.length > 0 && readOnly.length > 0 && <Text> </Text>}
        {readOnly.length > 0 && <Text bold>{`Read (${readOnly.length})`}</Text>}
        {readOnly.map(row)}
      </Box>
    )
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, diffs)
    if (e.props.hasSurvey || list.length === 0) return next(e)
    const { Box, Text, Code } = $.ui.resolve(e)
    const cwd = await $.session.cwd()
    const short = (p: string) => (p.startsWith(cwd + '/') ? p.slice(cwd.length + 1) : p)

    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        {list.map((d: FileDiff) => (
          <Box flexDirection="column" borderStyle="round" borderColor="white" paddingX={1}>
            <Text bold color="blue">{short(d.path)}</Text>
            <Code source={d.patch} path={d.path} format="diff" />
          </Box>
        ))}
      </Box>
    )
  })
}
