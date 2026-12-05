import type { Register } from 'claude-code'

const PIES = ['○', '◔', '◑', '◕', '●']

export const register: Register = on => {
  // Context %, branch and model change between turns; the mode read below redraws by itself.
  on('session.measure', ($, e, next) => {
    $.ui.invalidate('ui.render')
    return next(e)
  })

  on('ui.render', { component: 'StatusLine' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const { Box, Text } = $.ui.resolve(e)
    const [model, { value: mode }, usage, cwd, repo] = await Promise.all([
      $.session.model(),
      $.state.get({ plugin: 'engine', key: 'mode' }),
      $.session.usage(),
      $.session.cwd(),
      $.vcs.detect({ path: "." }).catch(() => null),
    ])
    const percent = usage.context.percent ?? 0
    const pie = PIES[Math.min(4, Math.floor(percent / 20))]
    // shortcut: assumes /Users/<name> or /home/<name> as home, fine on macOS and Linux
    const path = cwd.replace(/^\/(Users|home)\/[^/]+/, '~')
    const dot = <Text dimColor> · </Text>

    return (
      <Box flexDirection="row" justifyContent="space-between" width={e.props.bodyColumns}>
        <Text wrap="truncate">
          <Text color="magenta">{model}</Text>
          {dot}
          <Text>{mode ?? 'default'}</Text>
          {dot}
          <Text color={percent >= 80 ? 'red' : percent >= 50 ? 'yellow' : 'green'}>{`${pie} ${percent}%`}</Text>
        </Text>
        <Text wrap="truncate">
          <Text color="magenta">{path}</Text>
          {repo?.branch ? <Text>{dot}{`(${repo.branch})`}</Text> : null}
        </Text>
      </Box>
    )
  })
}
