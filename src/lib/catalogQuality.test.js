import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { cleanRow, dedupeMedia, isComingSoon } from './catalogQuality.js'

const today = new Date('2026-12-12T12:00:00Z')

describe('catalogQuality', () => {
  it('dedupes by media type and id, keeping first occurrence', () => {
    const items = [
      { id: 1, title: 'A' },
      { id: 1, title: 'A again' },
      { id: 1, name: 'Show', media_type: 'tv' },
      { id: 2, title: 'B' },
    ]
    assert.deepEqual(dedupeMedia(items).map(i => i.title || i.name), ['A', 'Show', 'B'])
  })

  it('flags future releases as coming soon, unknown dates as released', () => {
    assert.equal(isComingSoon({ release_date: '2027-01-01' }, today), true)
    assert.equal(isComingSoon({ release_date: '2026-12-12' }, today), false)
    assert.equal(isComingSoon({ first_air_date: '2026-12-20' }, today), true)
    assert.equal(isComingSoon({}, today), false)
  })

  it('cleanRow removes duplicates and unreleased titles', () => {
    const items = [
      { id: 1, title: 'Out', release_date: '2026-01-01' },
      { id: 1, title: 'Out dup', release_date: '2026-01-01' },
      { id: 2, title: 'Future', release_date: '2027-06-01' },
    ]
    assert.deepEqual(cleanRow(items, 'movie', today).map(i => i.title), ['Out'])
  })
})
