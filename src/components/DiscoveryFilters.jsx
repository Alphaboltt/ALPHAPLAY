import React from 'react'
import { DISCOVER_LANGUAGES } from '../lib/discoverUrl.js'
import styles from './DiscoveryFilters.module.css'

export default function DiscoveryFilters({ genres, years, value, onChange, onReset, sortOptions }) {
  return (
    <div className={styles.filters} role="group" aria-label="Filter titles">
      <label className={styles.control}>
        <span>Genre</span>
        <select
          value={value.genre}
          onChange={event => onChange({ ...value, genre: event.target.value })}
        >
          <option value="all">All genres</option>
          {genres.map(genre => (
            <option key={genre.id} value={genre.id}>{genre.name}</option>
          ))}
        </select>
      </label>

      <label className={styles.control}>
        <span>Year</span>
        <select
          value={value.year}
          onChange={event => onChange({ ...value, year: event.target.value })}
        >
          <option value="all">All years</option>
          {years.map(year => <option key={year} value={year}>{year}</option>)}
        </select>
      </label>

      <label className={styles.control}>
        <span>Minimum rating</span>
        <select
          value={value.rating || 'all'}
          onChange={event => onChange({ ...value, rating: event.target.value })}
        >
          <option value="all">Any rating</option>
          <option value="5">5+</option>
          <option value="6">6+</option>
          <option value="7">7+</option>
          <option value="8">8+</option>
          <option value="9">9+</option>
        </select>
      </label>

      <label className={styles.control}>
        <span>Original language</span>
        <select
          value={value.language || 'all'}
          onChange={event => onChange({ ...value, language: event.target.value })}
        >
          {DISCOVER_LANGUAGES.map(language => (
            <option key={language.value} value={language.value}>{language.label}</option>
          ))}
        </select>
      </label>

      <label className={styles.control}>
        <span>Sort by</span>
        <select
          value={value.sort}
          onChange={event => onChange({ ...value, sort: event.target.value })}
        >
          {(sortOptions || [
            { value: 'popular', label: 'Most popular' },
            { value: 'rating', label: 'Top rated' },
            { value: 'newest', label: 'Newest first' },
          ]).map(option => (
            <option key={option.value} value={option.value}>{option.label}</option>
          ))}
        </select>
      </label>

      <button type="button" className={styles.reset} onClick={onReset}>
        Reset
      </button>
    </div>
  )
}
