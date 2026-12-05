import type { Register } from 'claude-code'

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

  // A DONE line beneath each answered main-loop turn; subagents and interrupted or failed turns get none.
  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    return e.agentId || e.reason !== 'answer' ? done : { ...done, text: 'DONE' }
  })

  // The status bar right above the prompt.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const [model, { value: mode }, usage, cwd, repo] = await Promise.all([
      $.session.model(),
      $.state.get({ plugin: 'engine', key: 'mode' }),
      $.session.usage(),
      $.session.cwd(),
      $.vcs.detect({ path: '.' }).catch(() => null),
    ])
    const percent = usage.context.percent ?? 0
    const pie = PIES[Math.min(4, Math.floor(percent / 20))]
    // shortcut: assumes /Users/<name> or /home/<name> as home, fine on macOS and Linux
    const home = cwd.replace(/^\/(Users|home)\/[^/]+/, '~')
    const dot = <Text dimColor> · </Text>

    return (
      <Box flexDirection="column" width={e.props.bodyColumns}>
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
