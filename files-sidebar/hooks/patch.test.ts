import { expect, test } from 'claude-code/testing'

import { addPatch, fit, markerCounts, sessionGroups, takeNotes, toPatch } from './register'

test('a created file becomes one all-added hunk', () => {
  expect(toPatch([], 'a\nb\n')).toBe('@@ -0,0 +1,2 @@\n+a\n+b')
})

test('newest patch goes on top and old hunks drop whole', () => {
  const a = '@@ -1,1 +1,1 @@\n-a\n+A'
  const b = '@@ -2,1 +2,1 @@\n-b\n+B'
  expect(addPatch(a, b)).toBe(`${b}\n${a}`)
  expect(addPatch(a, b, b.length + 5)).toBe(b)
})

test('@claude comments come out and each points at its code in the cleaned file', () => {
  const src = [
    'a',
    '  // @claude handle 404',
    '',
    '  return res',
    'b() // @claude: rename',
    '/* @claude tidy */',
    '// @claudette no',
    '# @claude old one',
    '<!-- @claude last -->',
  ].join('\n')
  const { text, notes } = takeNotes(src, new Map([['# @claude old one', 1]]))
  expect(text).toBe(['a', '', '  return res', 'b()', '// @claudette no', '# @claude old one'].join('\n'))
  expect(notes).toEqual([
    { line: 3, note: 'handle 404', code: 'return res' },
    { line: 4, note: 'rename', code: 'b()' },
    { line: 5, note: 'tidy', code: '// @claudette no' },
    { line: 6, note: 'last', code: '# @claude old one' },
  ])
})

test('a comment written again next to an old copy of it still comes out', () => {
  const old = 'x\n// @claude fix\ny'
  const { text, notes } = takeNotes('x\n// @claude fix\n// @claude fix\ny', markerCounts(old))
  expect(text).toBe(old)
  expect(notes).toEqual([{ line: 3, note: 'fix', code: 'y' }])
})

test('in a git repository the changed group is git\'s list, reads of other files stay', () => {
  const touched = [
    { path: '/r/a.ts', edits: 2, reads: 0, last: 2 },
    { path: '/r/b.ts', edits: 0, reads: 1, last: 1 },
    { path: '/r/c.ts', edits: 0, reads: 1, last: 0 },
  ]
  const changed = [{ path: '/r/c.ts', added: 1, removed: 0, isUntracked: false, patch: '' }]
  expect(sessionGroups(touched, changed)).toEqual({ edited: changed, readOnly: [touched[1]] })
  expect(sessionGroups(touched, null)).toEqual({ edited: [touched[0]], readOnly: [touched[1], touched[2]] })
})

test('a patch too long for the preview loses whole hunks from its end', () => {
  const a = '@@ -1,1 +1,1 @@\n-a\n+A'
  expect(fit(`${a}\n${a}`, a.length + 5)).toBe(a)
  expect(fit(a, 3)).toBe('')
})
