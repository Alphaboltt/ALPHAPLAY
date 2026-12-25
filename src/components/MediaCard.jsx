import React, { useEffect, useRef, useState } from 'react'
import { posterUrl, formatRating, getYear } from '../lib/api.js'
import TrailerPlayer from './TrailerPlayer.jsx'
import { useHoverTrailerPreview } from './useHoverTrailerPreview.js'
import { isComingSoon } from '../lib/catalogQuality.js'
import styles from './MediaCard.module.css'

const BACKDROP_BASE = 'https://image.tmdb.org/t/p/w500'
function isRecent(item) {
  const d = item.release_date || item.first_air_date
  if (!d) return false
  const days = (Date.now() - new Date(d).getTime()) / 86400000
  return days >= -7 && days <= 45
}

export function backdropUrl(path) {
  if (!path) return null
  return BACKDROP_BASE + path
}

const GENRES={28:'Action',12:'Adventure',16:'Animation',35:'Comedy',80:'Crime',99:'Documentary',18:'Drama',10751:'Family',14:'Fantasy',36:'History',27:'Horror',10402:'Music',9648:'Mystery',10749:'Romance',878:'Sci-Fi',53:'Thriller',10752:'War',37:'Western',10759:'Action & Adventure',10762:'Kids',10763:'News',10764:'Reality',10765:'Sci-Fi & Fantasy',10766:'Soap',10767:'Talk',10768:'War & Politics'}
const I={play:<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>,plus:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>,check:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>,like:<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg>,dislike:<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{transform:'rotate(180deg)'}}><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg>,chev:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>}
export default function MediaCard({
  item,
  type = 'movie',
  onClick,
  onPlay,
  selected,
  variant = 'grid',
  isSaved = false,
  onToggleList,
  libraryBusy = false,
  showMediaTypeBadge = false,
  badge = null,
}) {
  const mediaType = item.media_type || type
  const isTV = mediaType === 'tv'
  const title = isTV ? item.name : item.title
  const date = isTV ? item.first_air_date : item.release_date
  const year = getYear(date)
  const rating = formatRating(item.vote_average)
  const poster = posterUrl(item.poster_path)
  const isRow = variant === 'row'
  const landscape = isRow ? (backdropUrl(item.backdrop_path) || poster) : poster

  // Row (landscape) cards get the Netflix hover preview: dwell briefly and
  // the backdrop crossfades into the muted trailer; leaving stops it.
  const {
    previewVideo,
    onMouseEnter: previewEnter,
    onMouseLeave: previewLeave,
    onPreviewUnavailable,
  } = useHoverTrailerPreview({ mediaType: isTV ? 'tv' : 'movie', id: item.id, enabled: isRow })

  // 1Flow hover expansion: dwell expands the card in-flow so neighbours
  // shift smoothly; touch first tap expands, second tap opens.
  const [expanded, setExpanded] = useState(false)
  const [reaction, setReaction] = useState(null)
  const cardRef = useRef(null)
  const expandTimer = useRef(null)
  useEffect(()=>{ if(!expanded||!cardRef.current) return; const t=setTimeout(()=>{const el=cardRef.current; if(!el) return; const row=el.closest('[data-row-scroll]')||el.parentElement; if(!row) return; const er=el.getBoundingClientRect(), rr=row.getBoundingClientRect(); let d=0; if(er.left<rr.left+8) d=er.left-rr.left-8; else if(er.right>rr.right-8) d=er.right-rr.right+8; if(d) row.scrollBy({left:d,behavior:'smooth'}); const r2=el.getBoundingClientRect(); if(r2.bottom>window.innerHeight-96) window.scrollBy({top:r2.bottom-(window.innerHeight-96),behavior:'smooth'})},400); return ()=>clearTimeout(t)},[expanded])
  useEffect(() => () => clearTimeout(expandTimer.current), [])
  function handleEnter() {
    previewEnter?.()
    clearTimeout(expandTimer.current)
    expandTimer.current = setTimeout(() => setExpanded(true), 380)
  }
  function handleLeave() {
    previewLeave?.()
    clearTimeout(expandTimer.current)
    setExpanded(false)
  }
  function handleMainClick() {
    const touch = typeof window !== 'undefined'
      && window.matchMedia?.('(hover: none)').matches
    if (isRow && touch && !expanded) { setExpanded(true); return }
    onClick(item)
  }

  return (
    <article ref={cardRef}
      className={`${styles.card} ${isRow ? styles.rowCard : ''} ${selected ? styles.selected : ''} ${previewVideo ? styles.previewing : ''} ${expanded ? styles.expanded : ''}`}
      onMouseEnter={isRow ? handleEnter : undefined}
      onMouseLeave={isRow ? handleLeave : undefined}
    >
      <button
        type="button"
        className={styles.cardMain}
        onClick={handleMainClick}
        aria-pressed={selected}
        aria-label={`Open ${title}${year ? `, ${year}` : ''}${rating ? `, rated ${rating}` : ''}`}
      >
        <div className={isRow ? styles.landscape : styles.poster}>
          {landscape
            ? <img src={landscape} alt="" loading="lazy" decoding="async" fetchPriority="low" />
            : <div className={styles.noPoster}>{title?.slice(0, 2)}</div>
          }
          {isRow && previewVideo && (
            <TrailerPlayer
              key={previewVideo.key}
              videoId={previewVideo.key}
              title={title}
              mutedAutoplay
              chrome
              fill
              onUnavailable={onPreviewUnavailable}
            />
          )}
          {badge === 'top10' && <span className={styles.topBadge}>TOP<br />10</span>}
          {badge !== 'top10' && (badge === 'recently-added' || isRecent(item)) && <span className={styles.recentBadge}>Recently added</span>}
          {isTV && item.last_air_date && (Date.now()-new Date(item.last_air_date).getTime())/86400000 <= 14 && (Date.now()-new Date(item.last_air_date).getTime()) >= 0 && <span className={styles.newEpBadge}>New Episode</span>}
          {isComingSoon(item) && <span className={styles.comingSoonBadge}>Coming soon</span>}
        </div>
        {!isRow && (
          <div className={styles.info}>
            {showMediaTypeBadge && (
              <span className={styles.mediaTypeBadge}>{isTV ? 'TV Series' : 'Movie'}</span>
            )}
            {rating && <span className={styles.rating}>★ {rating}</span>}
            <div className={styles.title}>{title}</div>
            {year && <div className={styles.year}>{year}</div>}
          </div>
        )}
      </button>
      {isRow && expanded && (
        <div className={styles.expandPanel}>
          <div className={styles.expandActions}>
            <span className={styles.expandLeft}>
              <button type="button" className={`${styles.circleBtn} ${styles.circlePlay}`} onClick={() => (onPlay ? onPlay(item) : onClick(item))} aria-label={`Play ${title}`}>{I.play}</button>
              {onToggleList && <button type="button" className={styles.circleBtn} onClick={() => onToggleList(item, type)} disabled={libraryBusy} aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${title}`} aria-pressed={isSaved}>{isSaved ? I.check : I.plus}</button>}
              <button type="button" className={`${styles.circleBtn} ${reaction==='like'?styles.reacted:''}`} onClick={() => setReaction(r=>r==='like'?null:'like')} aria-label={`I like ${title}`} aria-pressed={reaction==='like'}>{I.like}</button>
              <button type="button" className={`${styles.circleBtn} ${reaction==='dislike'?styles.reacted:''}`} onClick={() => setReaction(r=>r==='dislike'?null:'dislike')} aria-label={`Not for me: ${title}`} aria-pressed={reaction==='dislike'}>{I.dislike}</button>
            </span>
            <button type="button" className={styles.circleBtn} onClick={() => onClick(item)} aria-label={`More info about ${title}`}>{I.chev}</button>
          </div>
          <div className={styles.expandMeta}>
            {item.vote_average>0 && <span className={styles.match}>{Math.round(item.vote_average*10)}% Match</span>}
            {rating && <span>★ {rating}</span>}
            {year && <span>{year}</span>}
            {(item.runtime||item.episode_run_time?.[0]) ? <span>{item.runtime||item.episode_run_time[0]}m</span> : isTV && item.number_of_seasons ? <span>{item.number_of_seasons} Season{item.number_of_seasons>1?'s':''}</span> : null}
            <span className={styles.expandHd}>HD</span>
          </div>
          {(item.genre_ids?.length||item.genres?.length) ? <div className={styles.expandGenres}>{(item.genres?item.genres.map(g=>g.name):item.genre_ids.map(id=>GENRES[id]).filter(Boolean)).slice(0,3).map(g=><span key={g}>{g}</span>)}</div> : null}
        </div>
      )}
      {!isRow && onToggleList && (
        <button type="button" className={`${styles.listButton} ${isSaved ? styles.saved : ''}`} onClick={() => onToggleList(item, type)} disabled={libraryBusy} aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${title}`} aria-pressed={isSaved}><span aria-hidden="true">{isSaved ? '✓' : '+'}</span></button>
      )}
    </article>
  )
}
