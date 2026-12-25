import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildDiscoverSearch, parseDiscoverUrl } from './discoverUrl.js'

test('parses search, type and filters including language from the URL', () => {
  assert.deepEqual(
    parseDiscoverUrl('?q=dune&type=movie&genre=878&year=2024&rating=7&sort=vote_average.desc&lang=ko'),
    {
      query: 'dune',
      type: 'movie',
      filters: { genre: '878', year: '2024', rating: '7', sort: 'vote_average.desc', language: 'ko' },
    },
  )
})

test('invalid URL values fall back to defaults', () => {
  assert.deepEqual(parseDiscoverUrl('?type=book&genre=abc&year=24&rating=3&sort=nope&lang=xx'), {
    query: '',
    type: 'all',
    filters: { genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc', language: 'all' },
  })
  assert.deepEqual(parseDiscoverUrl('').filters.language, 'all')
})

test('builds a query string, omitting defaults and keeping unrelated params', () => {
  assert.equal(
    buildDiscoverSearch('?m=123&q=old', {
      query: 'dune part two',
      type: 'tv',
      filters: { genre: 'all', year: '2024', rating: 'all', sort: 'popularity.desc', language: 'ja' },
    }),
    '?m=123&q=dune+part+two&type=tv&year=2024&lang=ja',
  )
  assert.equal(
    buildDiscoverSearch('?q=dune&lang=ko', {
      query: '',
      type: 'all',
      filters: { genre: 'all', year: 'all', rating: 'all', sort: 'popularity.desc', language: 'all' },
    }),
    '',
  )
})

test('round-trips through build and parse', () => {
  const state = {
    query: 'severance',
    type: 'tv',
    filters: { genre: '18', year: 'all', rating: '8', sort: 'primary_release_date.desc', language: 'en' },
  }
  assert.deepEqual(parseDiscoverUrl(buildDiscoverSearch('', state)), state)
})
