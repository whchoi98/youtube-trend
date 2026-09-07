import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'

const FOCUSABLE =
  'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** 공통 모달 셸 — 배경 클릭·Escape로 닫히고, 포커스를 다이얼로그 안에 가둔다.
 *  열릴 때 다이얼로그로 포커스를 옮기고 닫히면 이전 포커스를 복원한다. */
export function Modal({ onClose, label, className, children }: {
  onClose: () => void
  label: string
  /** 폭·배치를 바꾸는 변형(예: 검색 모달은 상단 정렬·넓은 폭) */
  className?: string
  children: ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const restoreTo = document.activeElement as HTMLElement | null
    boxRef.current?.focus()
    return () => restoreTo?.focus()
  }, [])

  // 키 처리는 window가 아니라 다이얼로그 트리에 건다 — 포커스가 안에 갇혀
  // 있으므로 항상 도달하고, 모달이 겹쳐도 자신의 Escape만 처리한다.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key !== 'Tab' || !boxRef.current) return
    const focusables = boxRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)
    if (focusables.length === 0) {
      e.preventDefault()
      return
    }
    // tabindex="-1" 요소(결과 목록 버튼 등)는 Tab 순서에 없다 — 선택자의 button 절이 이를
    // 걸러내지 못해 input이 '마지막 요소'로 인식되지 않으면 트랩이 기본 이동을 막지 못한다
    const list = Array.from(focusables).filter((el) => el.getAttribute('tabindex') !== '-1')
    if (list.length === 0) {
      e.preventDefault()
      return
    }
    const first = list[0]
    const last = list[list.length - 1]
    const idx = list.indexOf(document.activeElement as HTMLElement)
    // 포커스가 목록 밖(다이얼로그 자체, 키보드 포커스가 가능한 스크롤 컨테이너 등)이면
    // 브라우저 기본 이동이 다이얼로그를 벗어날 수 있다 — 항상 안쪽 끝으로 보낸다
    if (idx === -1) {
      e.preventDefault()
      ;(e.shiftKey ? last : first).focus()
    } else if (e.shiftKey && idx === 0) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && idx === list.length - 1) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className="modal-bg"
      onKeyDown={onKeyDown}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={className ? `modal ${className}` : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        ref={boxRef}
      >
        {children}
      </div>
    </div>
  )
}
