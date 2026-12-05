export type FileTouch = { path: string; edits: number; reads: number; last: number }
export type FileDiff = { path: string; patch: string }

declare module 'claude-code' {
  interface PluginState {
    'files-sidebar': { files: Shaped<FileTouch[]>; diffs: Shaped<FileDiff[]>; active: string[]; phase: number }
  }
}
