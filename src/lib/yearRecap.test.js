import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { computeYearRecap, recapShareText } from './yearRecap.js'

const recent = [
  { mediaType: 'MOVIE', tmdbId: 1, title: 'Dune', posterPath: '/a.jpg', openedAt: '2026-01-05T10:00:00Z' },
  { mediaType: 'TV', tmdbId: 2, title: 'Show', posterPath: '/b.jpg', seasonNumber: 1, episodeNumber: 1, openedAt: '2026-03-01T10:00:00Z' },
  { mediaType: 'TV', tmdbId: 2, title: 'Show', posterPath: '/b.jpg', seasonNumber: 1, episodeNumber: 2, openedAt: '2026-03-02T10:00:00Z' },
  { mediaType: 'MOVIE', tmdbId: 3, title: 'Old', openedAt: '2025-12-31T10:00:00Z' },
]
const watchlist = [{ mediaType: 'MOVIE', tmdbId: 9, title: 'Saved', addedAt: '2026-02-01T10:00:00Z' }]

describe('computeYearRecap', () => {
  it('counts only this year, dedupes titles, counts episodes', () => {
    const r = computeYearRecap({ recent, watchlist }, 2026)
    assert.equal(r.titlesOpened, 2)
    assert.equal(r.moviesOpened, 1)
    assert.equal(r.showsOpened, 1)
    assert.equal(r.episodesOpened, 2)
    assert.equal(r.savedToList, 1)
    assert.equal(r.topTitle.title, 'Show')
    assert.equal(r.firstTitle.title, 'Dune')
    assert.equal(r.activeMonths, 2)
    assert.match(recapShareText(r), /My 2026 on ALPHAPLAY/)
  })
  it('empty history is honest', () => {
    const r = computeYearRecap({}, 2026)
    assert.equal(r.hasActivity, false)
    assert.equal(r.topTitle, null)
  })
})
