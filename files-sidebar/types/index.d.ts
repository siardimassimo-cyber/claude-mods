export type FileTouch = { path: string; edits: number; reads: number; last: number }
export type Tab = 'session' | 'all'

declare module 'claude-code' {
  interface PluginState {
    'files-sidebar': {
      files: Shaped<FileTouch[]>
      active: string[]
      phase: number
      selected: string
      tab: Tab
      allFiles: string[]
      query: string
      allSel: number
      patches: Record<string, string>
    }
  }
}
