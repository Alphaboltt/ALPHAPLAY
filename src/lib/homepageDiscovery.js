import { api } from './api.js'
import { customerCatalogApi } from './customerCatalog.js'
import { cleanRow } from './catalogQuality.js'

export const GENRE_ROWS = [
  { id: 28, label: 'Action & Adventure Movies' },
  { id: 35, label: 'Comedy Movies' },
  { id: 18, label: 'Drama Movies' },
  { id: 878, label: 'Sci-Fi Movies' },
  { id: 27, label: 'Horror Movies' },
  { id: 10749, label: 'Romance Movies' },
  { id: 16, label: 'Animation & Family Movies' },
  { id: 99, label: 'Documentary Movies' },
]
export const TV_GENRE_ROWS = [
  { id: 35, label: 'Comedy TV Shows' },
  { id: 18, label: 'Drama TV Shows' },
  { id: 80, label: 'Crime TV Shows' },
  { id: 10765, label: 'Sci-Fi & Fantasy TV Shows' },
]
// TV Shows page: 17 rails like 1Flow = Continue, Trending, Popular,
// Top 10, Top Rated, Airing Today, Currently On The Air + these 10.
export const TV_PAGE_GENRE_ROWS = [
  { id: 10759, label: 'Action & Adventure TV Shows' },
  { id: 16, label: 'Animation TV Shows' },
  { id: 35, label: 'Comedy TV Shows' },
  { id: 80, label: 'Crime TV Shows' },
  { id: 99, label: 'Documentary TV Shows' },
  { id: 18, label: 'Drama TV Shows' },
  { id: 10751, label: 'Family TV Shows' },
  { id: 10762, label: 'Kids TV Shows' },
  { id: 9648, label: 'Mystery TV Shows' },
  { id: 10765, label: 'Sci-Fi & Fantasy TV Shows' },
]

const HERO_MOVIE_LIMIT = 5

function message(error) {
  return error instanceof Error ? error.message : 'Discovery data could not be loaded.'
}

// Admin-featured catalogue movies drive the hero when any exist. The
// catalogue API already serialises entries in TMDB shape (its movie
// mapper puts the TMDB id in `id` and renames the snapshot fields to
// poster_path/backdrop_path/release_date); map defensively anyway so
// the hero's trailer lookup, the details fetch and navigation — all of
// which key off `item.id` — always find the TMDB id there, raw snapshot
// field names still land, and each entry is tagged as a movie exactly
// like TMDB trending items are.
function toHeroMovie(item) {
  if (!item || typeof item !== 'object') return null
  const id = Number(item.id ?? item.tmdbId)
  if (!Number.isSafeInteger(id) || id < 1) return null
  return {
    ...item,
    id,
    tmdbId: id,
    backdrop_path: item.backdrop_path ?? item.backdropPath ?? null,
    poster_path: item.poster_path ?? item.posterPath ?? null,
    release_date: item.release_date ?? item.releaseDate ?? '',
    media_type: 'movie',
  }
}

function heroFromFeatured(items) {
  if (!Array.isArray(items)) return []
  return items
    .map(toHeroMovie)
    .filter(item => item !== null)
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .slice(0, HERO_MOVIE_LIMIT)
}

export async function loadHomepageDiscovery({
  discoveryApi = api,
  catalogApi = customerCatalogApi,
} = {}) {
  const opt = (fn, fallback) => (fn ? fn() : Promise.reject(new Error(fallback)))
  const [movies, tvSeries, recentlyAdded, featured, topRated, popularMovies, popularTV, topRatedTV, ...rest] = await Promise.allSettled([
    discoveryApi.trendingMovies(1),
    discoveryApi.trendingTV(1),
    catalogApi.listRecentlyAdded(20),
    catalogApi.getFeaturedMovies(HERO_MOVIE_LIMIT),
    opt(() => discoveryApi.topRatedMovies(1), 'Top rated unavailable'),
    opt(() => discoveryApi.popularMovies(1), 'Popular unavailable'),
    opt(() => discoveryApi.popularTV(1), 'Popular TV unavailable'),
    opt(() => discoveryApi.topRatedTV(1), 'Top rated TV unavailable'),
    ...GENRE_ROWS.map(row => opt(() => discoveryApi.discoverMovies({ genre: row.id, sort: 'popularity.desc' }), 'Genre rows unavailable')),
    ...TV_GENRE_ROWS.map(row => opt(() => discoveryApi.discoverTV({ genre: row.id, sort: 'popularity.desc' }), 'TV genre rows unavailable')),
  ])
  const genreResults = rest.slice(0, GENRE_ROWS.length)
  const tvGenreResults = rest.slice(GENRE_ROWS.length)
  const trendingMovies = cleanRow(movies.status === 'fulfilled' ? movies.value.results || [] : [])
  const trendingTV = cleanRow(tvSeries.status === 'fulfilled' ? tvSeries.value.results || [] : [], 'tv')
  const rows = (defs, results, type) => defs.map((row, i) => ({
    ...row,
    items: cleanRow(results[i]?.status === 'fulfilled' ? results[i].value.results || [] : [], type),
  })).filter(row => row.items.length)
  const featuredMovies = featured.status === 'fulfilled' ? heroFromFeatured(featured.value) : []
  const list = (r, type) => cleanRow(r.status === 'fulfilled' ? r.value.results || [] : [], type)

  // Because-you-watched rails from real TMDB recommendations seeded by
  // trending titles. Honest labelling: seed title is in the heading.
  const seeds = [
    trendingMovies[0] && { seed: trendingMovies[0], type: 'movie' },
    trendingTV[0] && { seed: trendingTV[0], type: 'tv' },
    trendingMovies[1] && { seed: trendingMovies[1], type: 'movie' },
  ].filter(Boolean)
  const recResults = await Promise.allSettled(seeds.map(({ seed, type }) => (
    type === 'tv' ? discoveryApi.tvRecommendations(seed.id) : discoveryApi.movieRecommendations(seed.id)
  )))
  const becauseRows = seeds.map(({ seed, type }, i) => ({
    id: `because-${type}-${seed.id}`,
    label: `Because you watched ${seed.title || seed.name}`,
    type,
    items: cleanRow(recResults[i]?.status === 'fulfilled' ? recResults[i].value.results || [] : [], type),
  })).filter(row => row.items.length)

  return {
    heroMovies: featuredMovies.length ? featuredMovies : trendingMovies.slice(0, HERO_MOVIE_LIMIT),
    trendingMovies,
    trendingNow: cleanRow([...trendingMovies.slice(0, 10), ...trendingTV.slice(0, 10)]),
    popularMovies: list(popularMovies),
    popularTV: list(popularTV, 'tv'),
    topRatedMovies: list(topRated),
    topRatedTV: list(topRatedTV, 'tv'),
    genreRows: rows(GENRE_ROWS, genreResults),
    tvGenreRows: rows(TV_GENRE_ROWS, tvGenreResults, 'tv'),
    becauseRows,
    trendingTV,
    recentlyAdded: recentlyAdded.status === 'fulfilled' ? recentlyAdded.value : [],
    errors: {
      movies: movies.status === 'rejected' ? message(movies.reason) : '',
      tvSeries: tvSeries.status === 'rejected' ? message(tvSeries.reason) : '',
      recentlyAdded: recentlyAdded.status === 'rejected' ? message(recentlyAdded.reason) : '',
      featured: featured.status === 'rejected' ? message(featured.reason) : '',
    },
  }
}
