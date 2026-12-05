import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import type { FileDiff } from '../types'

// The edits of the current turn, drawn as diffs above the prompt; reset on each prompt.
const diffs = atom({ plugin: 'clean-ui', key: 'diffs' } as const, [], { shape: 'diffs-1' })

type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }
type EditResult = { filePath: string; structuredPatch?: Hunk[]; staged?: boolean; type?: string; content?: string }

export function toPatch(hunks: readonly Hunk[], created?: string): string {
  if (hunks.length === 0 && created !== undefined) {
    const lines = created.replace(/\n$/, '').split('\n')
    return [`@@ -0,0 +1,${lines.length} @@`, ...lines.map(l => '+' + l)].join('\n')
  }
  return hunks
    .map(h => [`@@ -${h.oldStart},${h.oldLines} +${h.newStart},${h.newLines} @@`, ...h.lines].join('\n'))
    .join('\n')
}

const PIES = ['○', '◔', '◑', '◕', '●']

export const register: Register = on => {
  // Context %, branch and model change between turns; the mode read below redraws by itself.
  on('session.measure', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
  })

  // The status bar above the prompt replaces the status line under it.
  on('ui.render', { component: 'StatusLine' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // An empty Box stands in for the row; expanded views (ctrl+o, --verbose) still show everything.
  on('ui.render', { component: 'ToolUse' }, ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'ToolResult' }, ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'ToolGroup' }, ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  // The "Cogitated for 12s" / "Crunched for 3s" line after each turn.
  on('ui.render', { component: 'TurnDuration' }, ($, e, next) => {
    if (e.props.isExpanded) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'ToolProgress' }, ($, e, next) => next({ ...e, props: { ...e.props, hint: '' } }))

  on('ui.render', { component: 'CodeBlock' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('prompt.submit', async ($, e, next) => {
    await update($, diffs, () => [])
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if ((e.tool === 'Edit' || e.tool === 'Write') && 'result' in ran && !ran.isError) {
      const r = ran.result as EditResult
      const patch = r.staged ? '' : toPatch(r.structuredPatch ?? [], r.type === 'create' ? r.content : undefined)
      if (patch) await update($, diffs, list => [...list, { path: r.filePath, patch }].slice(-20))
    }
    return ran
  })

  // One band row: this turn's diffs, then the status bar right above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text, Code } = $.ui.resolve(e)
    const [list, model, { value: mode }, usage, cwd, repo] = await Promise.all([
      read($, diffs),
      $.session.model(),
      $.state.get({ plugin: 'engine', key: 'mode' }),
      $.session.usage(),
      $.session.cwd(),
      $.vcs.detect({ path: '.' }).catch(() => null),
    ])
    const short = (p: string) => (p.startsWith(cwd + '/') ? p.slice(cwd.length + 1) : p)
    const percent = usage.context.percent ?? 0
    const pie = PIES[Math.min(4, Math.floor(percent / 20))]
    // shortcut: assumes /Users/<name> or /home/<name> as home, fine on macOS and Linux
    const home = cwd.replace(/^\/(Users|home)\/[^/]+/, '~')
    const dot = <Text dimColor> · </Text>

    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
        {list.map((d: FileDiff) => (
          <Box flexDirection="column" borderStyle="round" borderColor="white" paddingX={1}>
            <Text bold color="blue">{short(d.path)}</Text>
            <Code source={d.patch} path={d.path} format="diff" wrap="wrap" />
          </Box>
        ))}
        <Box flexDirection="row" justifyContent="space-between">
          <Text wrap="truncate">
            <Text color="magenta">{model}</Text>
            {dot}
            <Text>{mode ?? 'default'}</Text>
            {dot}
            <Text color={percent >= 80 ? 'red' : percent >= 50 ? 'yellow' : 'green'}>{`${pie} ${percent}%`}</Text>
          </Text>
          <Text wrap="truncate">
            <Text color="magenta">{home}</Text>
            {repo?.branch ? <Text>{dot}{`(${repo.branch})`}</Text> : null}
          </Text>
        </Box>
      </Box>
    )
  })
}
