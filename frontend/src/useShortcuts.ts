import { useEffect, useRef } from 'react'
import type { ViewKey } from './router'

export interface ShortcutHandlers {
  onSearch: () => void
  onView: (view: ViewKey) => void
  onRefresh: () => void
  onTheme: () => void
  onHelp: () => void
}

/** 검색 단축키의 보조키 표기 — Mac 계열은 ⌘, 그 외는 Ctrl(둘 다 동작한다). */
export const MOD_KEY: string =
  typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? '⌘' : 'Ctrl'

/** 도움말 모달과 동기화되는 단축키 목록(표시용). */
export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['/', `${MOD_KEY}K`], label: '검색' },
  { keys: ['1'], label: '홈' },
  { keys: ['2'], label: '시계열 추이' },
  { keys: ['3'], label: '점유율 · 리포트' },
  { keys: ['4'], label: '영상 탐색' },
  { keys: ['5'], label: '비교 분석' },
  { keys: ['r'], label: '새로고침' },
  { keys: ['t'], label: '테마' },
  { keys: ['?'], label: '단축키 도움말' },
  { keys: ['Esc'], label: '닫기' },
]

function isTyping(el: Element | null): boolean {
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT'
    || (el as HTMLElement).isContentEditable
}

/** 전역 키보드 단축키. enabled=false(모달 열림)면 전부 무시한다 — 모달은 자체
 *  Escape를 처리한다. 입력 요소에 포커스가 있을 때도 무시한다. */
export function useShortcuts(handlers: ShortcutHandlers, enabled: boolean) {
  const ref = useRef(handlers)
  ref.current = handlers

  useEffect(() => {
    if (!enabled) return
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.code === 'KeyK' || e.key.toLowerCase() === 'k')) {
        e.preventDefault()
        ref.current.onSearch()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (isTyping(document.activeElement)) return
      // e.key와 함께 물리 키(e.code)도 본다 — Caps Lock이나 한글 자판 상태에서는
      // e.key가 'R'·'ㄱ'이 되어 글자 단축키가 조용히 죽는다
      const key = e.key
      const code = e.code
      if (key === '?' || (e.shiftKey && code === 'Slash')) {
        e.preventDefault()
        ref.current.onHelp()
        return
      }
      if (key === '/' || (!e.shiftKey && code === 'Slash')) {
        e.preventDefault()
        ref.current.onSearch()
        return
      }
      if (e.shiftKey) return
      if (key === '1' || code === 'Digit1') ref.current.onView('home')
      else if (key === '2' || code === 'Digit2') ref.current.onView('series')
      else if (key === '3' || code === 'Digit3') ref.current.onView('trends')
      else if (key === '4' || code === 'Digit4') ref.current.onView('explore')
      else if (key === '5' || code === 'Digit5') ref.current.onView('compare')
      else if (key.toLowerCase() === 'r' || code === 'KeyR') ref.current.onRefresh()
      else if (key.toLowerCase() === 't' || code === 'KeyT') ref.current.onTheme()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [enabled])
}
