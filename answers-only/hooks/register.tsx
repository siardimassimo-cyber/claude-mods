import type { Register } from 'claude-code'

export const register: Register = on => {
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

  on('ui.render', { component: 'ToolProgress' }, ($, e, next) => next({ ...e, props: { ...e.props, hint: '' } }))

  on('ui.render', { component: 'CodeBlock' }, ($, e) => {
    const { Box } = $.ui.resolve(e)
    return <Box />
  })
}
