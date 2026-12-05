import { expect, test } from 'claude-code/testing'

import { addPatch, toPatch } from './register'

test('a created file becomes one all-added hunk', () => {
  expect(toPatch([], 'a\nb\n')).toBe('@@ -0,0 +1,2 @@\n+a\n+b')
})

test('newest patch goes on top and old hunks drop whole', () => {
  const a = '@@ -1,1 +1,1 @@\n-a\n+A'
  const b = '@@ -2,1 +2,1 @@\n-b\n+B'
  expect(addPatch(a, b)).toBe(`${b}\n${a}`)
  expect(addPatch(a, b, b.length + 5)).toBe(b)
})
