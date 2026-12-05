import { expect, test } from 'claude-code/testing'

import { filter } from './register'

test('fuzzy filter keeps subsequence matches and ranks file-name hits first', () => {
  const list = ['src/components/Button.tsx', 'docs/button-guide.md', 'src/utils/bootstrap.ts', 'README.md']
  expect([...filter(list, 'btn')].sort()).toEqual(['docs/button-guide.md', 'src/components/Button.tsx'])
  expect(filter(list, 'button')[0]).toBe('src/components/Button.tsx')
  expect(filter(list, '')).toEqual(list)
  expect(filter(list, 'zzz')).toEqual([])
})
