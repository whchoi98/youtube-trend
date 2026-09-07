import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ToastContext, type ToastKind } from '../toastContext'

interface Toast { id: number; kind: ToastKind; text: string }

const TOAST_MS = 4000
const TOAST_MAX = 3

/** 토스트 스택 — 최대 3개, 4초 자동 소멸. aria-live로 스크린리더에도 알린다. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Map<number, number>())

  const dismiss = useCallback((id: number) => {
    const t = timers.current.get(id)
    if (t !== undefined) {
      window.clearTimeout(t)
      timers.current.delete(id)
    }
    setItems((prev) => prev.filter((x) => x.id !== id))
  }, [])

  const toast = useCallback((text: string, kind: ToastKind = 'info') => {
    const id = nextId.current++
    setItems((prev) => [...prev.slice(-(TOAST_MAX - 1)), { id, kind, text }])
    timers.current.set(id, window.setTimeout(() => dismiss(id), TOAST_MS))
  }, [dismiss])

  useEffect(() => () => {
    for (const t of timers.current.values()) window.clearTimeout(t)
  }, [])

  const api = useMemo(() => ({ toast }), [toast])

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`toast ${t.kind}`}
            onClick={() => dismiss(t.id)}
            aria-label={`${t.text} — 닫기`}
          >
            {t.text}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
