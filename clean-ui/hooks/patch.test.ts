import { expect, test } from 'claude-code/testing'

import { toPatch } from './register'

test('a created file becomes one all-added hunk', () => {
  expect(toPatch([], 'a\nb\n')).toBe('@@ -0,0 +1,2 @@\n+a\n+b')
})

test('an edit keeps its hunks in unified-diff form', () => {
  const hunk = { oldStart: 3, oldLines: 1, newStart: 3, newLines: 1, lines: ['-old', '+new'] }
  expect(toPatch([hunk])).toBe('@@ -3,1 +3,1 @@\n-old\n+new')
})
