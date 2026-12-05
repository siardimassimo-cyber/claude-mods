export type FileDiff = { path: string; patch: string }

declare module 'claude-code' {
  interface PluginState {
    'clean-ui': { diffs: Shaped<FileDiff[]> }
  }
}
