import { useEffect, useState } from 'react'
import { ArrowUpIcon } from './Icons'

const SHOW_AFTER_PX = 600

/** 긴 홈 스크롤에서 맨 위로 — 600px 이상 내려갔을 때만 나타난다. */
export function BackToTop() {
  const [show, setShow] = useState(false)

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > SHOW_AFTER_PX)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  if (!show) return null
  return (
    <button
      type="button"
      className="fab-top"
      aria-label="맨 위로"
      onClick={() => {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
      }}
    >
      <ArrowUpIcon />
    </button>
  )
}
