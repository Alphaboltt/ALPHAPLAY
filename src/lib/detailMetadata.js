export function movieCertification(releaseDates, country = 'US') {
  const region = releaseDates?.results?.find(item => item.iso_3166_1 === country)
  return region?.release_dates?.find(item => item.certification)?.certification || null
}

export function tvCertification(contentRatings, country = 'US') {
  const region = contentRatings?.results?.find(item => item.iso_3166_1 === country)
  return region?.rating || null
}

export function movieDirector(credits) {
  return credits?.crew?.find(person => person.job === 'Director')?.name || null
}

export function featuredCast(credits, limit = 6) {
  return Array.isArray(credits?.cast) ? credits.cast.slice(0, limit) : []
}

export function productionNames(companies) {
  return Array.isArray(companies)
    ? companies.map(company => company.name).filter(name => typeof name === 'string' && name.trim())
    : []
}
