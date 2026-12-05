import type { Register } from 'claude-code'

const PIES = ['○', '◔', '◑', '◕', '●']

const LIMIT_NAMES: Record<string, string> = { five_hour: '5h', seven_day: 'week', spend_limit: 'spend' }

// Time left until a window resets, as /usage counts it: `2h10m`, `3d4h`, `45m`.
export function untilReset(resetsAt: string | undefined, now: number): string {
  const ms = resetsAt ? Date.parse(resetsAt) - now : NaN
  if (!(ms > 0)) return ''
  const m = Math.ceil(ms / 60000)
  const [d, h, min] = [Math.floor(m / 1440), Math.floor((m % 1440) / 60), m % 60]
  return d ? `${d}d${h}h` : h ? `${h}h${min}m` : `${min}m`
}

const usageColor = (percent: number) => (percent >= 80 ? 'red' : percent >= 50 ? 'yellow' : 'green')

export const register: Register = on => {
  // Context %, branch and model change between turns; the mode read below redraws by itself.
  on('session.measure', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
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

  // A DONE line beneath each answered main-loop turn; subagents and interrupted or failed turns get none.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    return e.agentId || e.reason !== 'answer' ? done : { ...done, text: 'DONE' }
  })

  // The status bar under the prompt, in place of the status line command's output.
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    // Managed settings draw their command above this site; no room to spare leaves the row alone.
    if (e.props.isManaged || e.props.maxRows < 1) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const [model, { value: mode }, usage, cwd, repo, now] = await Promise.all([
      $.session.model(),
      $.state.get({ plugin: 'engine', key: 'mode' }),
      $.session.usage(),
      $.session.cwd(),
      $.vcs.detect({ path: '.' }).catch(() => null),
      $.clock.now(),
    ])
    const percent = usage.context.percent ?? 0
    const pie = PIES[Math.min(4, Math.floor(percent / 20))]
    // shortcut: assumes /Users/<name> or /home/<name> as home, fine on macOS and Linux
    const home = cwd.replace(/^\/(Users|home)\/[^/]+/, '~')
    const dot = <Text dimColor> · </Text>

    return (
      <Box flexDirection="column" width={e.props.columns}>
        <Box flexDirection="row" justifyContent="space-between">
          <Text wrap="truncate">
            <Text color="magenta">{model}</Text>
            {dot}
            <Text>{mode ?? 'default'}</Text>
            {dot}
            <Text color={usageColor(percent)}>{`${pie} ${percent}%`}</Text>
            {/* The plan's usage windows, as /usage shows them; none off a subscription or before the first reply. */}
            {usage.rateLimits.length > 0 ? (
              <Text>
                {dot}
                <Text bold dimColor>USAGE</Text>
              </Text>
            ) : null}
            {usage.rateLimits.map((l, i) => {
              const left = untilReset(l.resetsAt, now)
              return (
                <Text>
                  {i > 0 ? dot : ' '}
                  <Text dimColor>{`${LIMIT_NAMES[l.kind] ?? l.kind} `}</Text>
                  <Text color={usageColor(l.percentUsed)}>{`${l.percentUsed}%`}</Text>
                  {left ? <Text dimColor>{` ↻${left}`}</Text> : null}
                </Text>
              )
            })}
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
