import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  featuredCast,
  movieCertification,
  movieDirector,
  productionNames,
  tvCertification,
} from './detailMetadata.js'

test('extracts movie metadata only when TMDB provides it', () => {
  assert.equal(movieCertification({
    results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13' }] }],
  }), 'PG-13')
  assert.equal(movieDirector({ crew: [{ job: 'Director', name: 'A. Director' }] }), 'A. Director')
  assert.deepEqual(featuredCast({ cast: [{ id: 1 }, { id: 2 }] }), [{ id: 1 }, { id: 2 }])
  assert.deepEqual(productionNames([{ name: 'Studio' }, { name: '' }]), ['Studio'])
})

test('metadata helpers handle missing regional ratings, credits, and production data', () => {
  assert.equal(movieCertification(undefined), null)
  assert.equal(movieDirector({ crew: [] }), null)
  assert.deepEqual(featuredCast(null), [])
  assert.deepEqual(productionNames(null), [])
  assert.equal(tvCertification({ results: [{ iso_3166_1: 'GB', rating: '12' }] }), null)
  assert.equal(tvCertification({ results: [{ iso_3166_1: 'US', rating: 'TV-14' }] }), 'TV-14')
})
