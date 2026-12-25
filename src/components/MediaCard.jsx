import React, { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, posterUrl, formatRating, getYear } from '../lib/api.js'
import { movieCertification, tvCertification } from '../lib/detailMetadata.js'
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
const detailCache=new Map()
function loadHoverDetails(isTV,id){const k=`${isTV?'tv':'movie'}:${id}`;if(!detailCache.has(k))detailCache.set(k,(isTV?api.tvPresentationDetails(id):api.moviePresentationDetails(id)).catch(()=>null));return detailCache.get(k)}
function runtimeLabel(mins){if(!mins)return null;const h=Math.floor(mins/60),m=mins%60;return h?`${h}h ${m}m`:`${m}m`}
const I={play:<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>,plus:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>,check:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="m4 12.5 5 5L20 6.5"/></svg>,like:<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg>,dislike:<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true" style={{transform:'rotate(180deg)'}}><path d="M7 22V11M3 13v8a1 1 0 0 0 1 1h3V11H4a1 1 0 0 0-1 1Zm4-2 4.2-7.2c1.6 0 2.8 1.2 2.8 2.8L13.4 11H20a2 2 0 0 1 2 2.4l-1.2 6A2 2 0 0 1 18.8 21H7"/></svg>,eye:<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>,chev:<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>}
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
  portraitBase = false,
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

  // 1Flow hover: floating expanded card (portal, fixed) over neighbours,
  // artwork on top, dark panel below. Base card keeps its layout size.
  const [expanded, setExpanded] = useState(false)
  const [pos, setPos] = useState(null)
  const [details, setDetails] = useState(null)
  const [reaction, setReaction] = useState(null)
  const cardRef = useRef(null)
  const expandTimer = useRef(null)
  const closeTimer = useRef(null)
  useEffect(() => () => { clearTimeout(expandTimer.current); clearTimeout(closeTimer.current) }, [])
  useEffect(() => {
    if (!expanded) return
    let live = true
    loadHoverDetails(isTV, item.id).then(d => { if (live && d) setDetails(d) })
    // Persist while mouse is on expanded card: scroll/resize only
    // repositions it to follow the base card, never closes it.
    let raf = 0
    const follow = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => positionCard()) }
    window.addEventListener('scroll', follow, { passive: true, capture: true })
    window.addEventListener('resize', follow)
    return () => { live = false; cancelAnimationFrame(raf); window.removeEventListener('scroll', follow, { capture: true }); window.removeEventListener('resize', follow) }
  }, [expanded, isTV, item.id])
  function positionCard() {
    const el = cardRef.current
    if (!el) return
    const r = el.getBoundingClientRect()
    const w = Math.min(455, window.innerWidth - 16)
    const artH = w * 9 / 16
    const panelH = 168
    let left = r.left + r.width / 2 - w / 2
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8))
    let top = r.top - (artH - r.height) / 2
    top = Math.max(8, Math.min(top, window.innerHeight - artH - panelH - 8))
    setPos({ left, top, width: w })
  }
  function openExpanded() { positionCard(); setExpanded(true) }
  function closeExpanded() {
    clearTimeout(expandTimer.current); clearTimeout(closeTimer.current)
    setExpanded(false); previewLeave?.()
  }
  function scheduleClose() { closeExpanded() } // 0 grace out, like 1Flow
  function handleEnter() {
    clearTimeout(closeTimer.current)
    previewEnter?.()
    clearTimeout(expandTimer.current)
    expandTimer.current = setTimeout(openExpanded, 250)
  }
  function handleLeave() {
    clearTimeout(expandTimer.current)
    if (expanded) scheduleClose()
    else previewLeave?.()
  }
  function handleMainClick() {
    const touch = typeof window !== 'undefined'
      && window.matchMedia?.('(hover: none)').matches
    if (isRow && touch && !expanded) { openExpanded(); return }
    onClick(item)
  }
  const cert = isTV ? tvCertification(details?.content_ratings) : movieCertification(details?.release_dates)
  const runtime = runtimeLabel(details?.runtime || details?.episode_run_time?.[0] || item.runtime || item.episode_run_time?.[0])
    || (isTV && (details?.number_of_seasons || item.number_of_seasons) ? `${details?.number_of_seasons || item.number_of_seasons} Season${(details?.number_of_seasons || item.number_of_seasons) > 1 ? 's' : ''}` : null)
  const views = details?.vote_count ?? item.vote_count
  const genreNames = (details?.genres ? details.genres.map(g => g.name) : (item.genres ? item.genres.map(g => g.name) : (item.genre_ids || []).map(id => GENRES[id]).filter(Boolean))).slice(0, 3)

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
        <div className={`${isRow ? styles.landscape : styles.poster} ${portraitBase ? styles.portraitBase : ''}`}>
          {(portraitBase ? poster : landscape)
            ? <img src={portraitBase ? poster : landscape} alt="" loading="lazy" decoding="async" fetchPriority="low" />
            : <div className={styles.noPoster}>{title?.slice(0, 2)}</div>
          }
          {badge === 'top10' && <span className={styles.topBadge}>TOP<br />10</span>}
          {(badge === 'recently-added' || isRecent(item)) && <span className={styles.recentBadge}>Recently added</span>}
          {isTV && item.last_air_date && (Date.now()-new Date(item.last_air_date).getTime())/86400000 <= 14 && (Date.now()-new Date(item.last_air_date).getTime()) >= 0 && <span className={styles.newEpBadge}>{(Date.now()-new Date(item.last_air_date).getTime())/86400000 <= 1 ? 'Watch Now' : 'New Episode'}</span>}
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
      {isRow && expanded && pos && createPortal(
        <div className={styles.hoverCard} style={{ left: pos.left, top: pos.top, width: pos.width }}
          onMouseEnter={() => clearTimeout(closeTimer.current)} onMouseLeave={scheduleClose}>
          <button type="button" className={styles.hoverArt} onClick={() => onClick(item)} aria-label={`Open ${title}`}>
            {landscape ? <img src={backdropUrl(item.backdrop_path) || landscape} alt="" /> : <span className={styles.noPoster}>{title?.slice(0, 2)}</span>}
            {previewVideo && <TrailerPlayer key={previewVideo.key} videoId={previewVideo.key} title={title} mutedAutoplay chrome fill onUnavailable={onPreviewUnavailable} />}
          </button>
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
              {cert && <span className={styles.certPill}>{cert}</span>}
              {runtime && <span>{runtime}</span>}
              <span className={styles.expandHd}>HD</span>
              {views > 0 && <span className={styles.views} aria-label={`${views} votes`}>{I.eye}{views}</span>}
            </div>
            {genreNames.length > 0 && <div className={styles.expandGenres}>{genreNames.map(g=><span key={g}>{g}</span>)}</div>}
          </div>
        </div>, document.body)}
      {!isRow && onToggleList && (
        <button type="button" className={`${styles.listButton} ${isSaved ? styles.saved : ''}`} onClick={() => onToggleList(item, type)} disabled={libraryBusy} aria-label={`${isSaved ? 'Remove from' : 'Add to'} My List: ${title}`} aria-pressed={isSaved}><span aria-hidden="true">{isSaved ? '✓' : '+'}</span></button>
      )}
    </article>
  )
}
