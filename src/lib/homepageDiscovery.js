import { api } from './api.js'
import { customerCatalogApi } from './customerCatalog.js'
import { cleanRow } from './catalogQuality.js'

export const GENRE_ROWS = [
  { id: 28, label: 'Action & Adventure' },
  { id: 35, label: 'Comedy' },
  { id: 18, label: 'Drama' },
  { id: 27, label: 'Horror' },
  { id: 10749, label: 'Romance' },
  { id: 878, label: 'Sci-Fi' },
  { id: 16, label: 'Animation & Family' },
  { id: 99, label: 'Documentary' },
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
  const [movies, tvSeries, recentlyAdded, featured, topRated, ...genreResults] = await Promise.allSettled([
    discoveryApi.trendingMovies(1),
    discoveryApi.trendingTV(1),
    catalogApi.listRecentlyAdded(20),
    catalogApi.getFeaturedMovies(HERO_MOVIE_LIMIT),
    discoveryApi.topRatedMovies ? discoveryApi.topRatedMovies(1) : Promise.reject(new Error('Top rated unavailable')),
    ...GENRE_ROWS.map(row => discoveryApi.discoverMovies ? discoveryApi.discoverMovies({ genre: row.id, sort: 'popularity.desc' }) : Promise.reject(new Error('Genre rows unavailable'))),
  ])
  const trendingMovies = cleanRow(movies.status === 'fulfilled' ? movies.value.results || [] : [])
  const trendingTV = cleanRow(tvSeries.status === 'fulfilled' ? tvSeries.value.results || [] : [], 'tv')
  const genreRows = GENRE_ROWS.map((row, i) => ({
    ...row,
    items: cleanRow(genreResults[i]?.status === 'fulfilled' ? genreResults[i].value.results || [] : []),
  })).filter(row => row.items.length)
  const featuredMovies = featured.status === 'fulfilled' ? heroFromFeatured(featured.value) : []

  return {
    // Featured picks win the hero; with none featured (or the catalogue
    // request failed) the hero falls back to the trending slice, so a
    // catalogue outage can never break or blank the billboard.
    heroMovies: featuredMovies.length ? featuredMovies : trendingMovies.slice(0, HERO_MOVIE_LIMIT),
    trendingMovies,
    topRatedMovies: cleanRow(topRated.status === 'fulfilled' ? topRated.value.results || [] : []),
    genreRows,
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
