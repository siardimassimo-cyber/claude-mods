import { expect, test } from 'claude-code/testing'

import { untilReset } from './register'

test('time to a reset reads like /usage, empty when past or unknown', () => {
  const now = Date.parse('2026-12-05T10:00:00Z')
  expect(untilReset('2026-12-05T12:10:00Z', now)).toBe('2h10m')
  expect(untilReset('2026-12-08T14:00:00Z', now)).toBe('3d4h')
  expect(untilReset('2026-12-05T10:45:00Z', now)).toBe('45m')
  expect(untilReset('2026-12-05T09:00:00Z', now)).toBe('')
  expect(untilReset(undefined, now)).toBe('')
})

