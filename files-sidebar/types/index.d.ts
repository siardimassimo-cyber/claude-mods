export type FileTouch = { path: string; edits: number; reads: number; last: number }
export type Tab = 'session' | 'all'
// A file git reports changed against HEAD, by absolute path.
export type Changed = { path: string; added: number; removed: number; isUntracked: boolean; patch: string }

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
      git: Changed[] | null
    }
  }
}
