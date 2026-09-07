/**
 * 공유 — Web Share API(모바일·PWA)가 있으면 시스템 공유 시트를, 없으면
 * 클립보드 복사를 쓴다. 호출부는 결과에 맞는 토스트를 띄운다.
 */
export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed'

export interface SharePayload {
  title: string
  text: string
  url: string
}

export async function share(payload: SharePayload): Promise<ShareOutcome> {
  const nav = navigator as Navigator & { share?: (d: SharePayload) => Promise<void> }
  if (typeof nav.share === 'function') {
    try {
      await nav.share(payload)
      return 'shared'
    } catch (e) {
      // 사용자가 시트를 닫으면 AbortError — 실패로 알리지 않는다
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled'
      // 그 외(권한·미지원 데이터)는 클립보드로 폴백
    }
  }
  try {
    await navigator.clipboard.writeText(`${payload.text}\n${payload.url}`)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/** 앱 내부 딥링크 — 히어로 선택 상태로 열리는 URL. */
export function appLinkFor(hash: string): string {
  return `${window.location.origin}${window.location.pathname}${hash}`
}
