import { api } from './api.js'
import { customerCatalogApi } from './customerCatalog.js'

function message(error) {
  return error instanceof Error ? error.message : 'Discovery data could not be loaded.'
}

export async function loadHomepageDiscovery({
  discoveryApi = api,
  catalogApi = customerCatalogApi,
} = {}) {
  const [movies, tvSeries, recentlyAdded] = await Promise.allSettled([
    discoveryApi.trendingMovies(1),
    discoveryApi.trendingTV(1),
    catalogApi.listRecentlyAdded(20),
  ])
  const trendingMovies = movies.status === 'fulfilled' ? movies.value.results || [] : []
  const trendingTV = tvSeries.status === 'fulfilled' ? tvSeries.value.results || [] : []

  return {
    heroMovies: trendingMovies.slice(0, 5),
    trendingMovies,
    topRatedMovies: [...trendingMovies]
      .sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0)),
    trendingTV,
    recentlyAdded: recentlyAdded.status === 'fulfilled' ? recentlyAdded.value : [],
    errors: {
      movies: movies.status === 'rejected' ? message(movies.reason) : '',
      tvSeries: tvSeries.status === 'rejected' ? message(tvSeries.reason) : '',
      recentlyAdded: recentlyAdded.status === 'rejected' ? message(recentlyAdded.reason) : '',
    },
  }
}
