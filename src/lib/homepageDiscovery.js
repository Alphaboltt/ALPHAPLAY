import { api } from './api.js'

function message(error) {
  return error instanceof Error ? error.message : 'Discovery data could not be loaded.'
}

export async function loadHomepageDiscovery({ discoveryApi = api } = {}) {
  const [movies, tvSeries] = await Promise.allSettled([
    discoveryApi.trendingMovies(1),
    discoveryApi.trendingTV(1),
  ])
  const trendingMovies = movies.status === 'fulfilled' ? movies.value.results || [] : []
  const trendingTV = tvSeries.status === 'fulfilled' ? tvSeries.value.results || [] : []

  return {
    heroMovies: trendingMovies.slice(0, 5),
    trendingMovies,
    topRatedMovies: [...trendingMovies]
      .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0)),
    trendingTV,
    errors: {
      movies: movies.status === 'rejected' ? message(movies.reason) : '',
      tvSeries: tvSeries.status === 'rejected' ? message(tvSeries.reason) : '',
    },
  }
}
