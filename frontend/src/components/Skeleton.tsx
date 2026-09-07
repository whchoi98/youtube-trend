/** 스켈레톤 로딩 — 실제 레이아웃과 같은 자리를 시머 블록으로 채워 체감 대기를
 *  줄인다. 전부 장식(aria-hidden)이고, 컨테이너 하나만 role="status"로 알린다. */

export function HeroSkeleton() {
  return (
    <div className="hero hero-skeleton" aria-hidden="true">
      <div className="hero-info">
        <div className="sk sk-line w-30" />
        <div className="sk sk-title" />
        <div className="sk sk-line w-80" />
        <div className="sk sk-line w-60" />
        <div className="sk-actions">
          <div className="sk sk-btn" />
          <div className="sk sk-btn" />
        </div>
      </div>
    </div>
  )
}

/** 타일 자리표시자 묶음 — Row의 지연 렌더 자리와 RowSkeleton이 공유한다. */
export function SkeletonTiles({ count = 6, top = false }: { count?: number; top?: boolean }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={top ? 'sk-tile top' : 'sk-tile'}>
          <div className="sk sk-thumb" />
          {/* 실제 타일의 정보 블록(제목 2줄·채널·통계 줄)과 같은 높이 — 자리표시자가 실제 행과
              키가 다르면 스크롤 중 레이아웃이 밀린다 */}
          <div className="sk-info">
            <div className="sk sk-line sk-t" />
            <div className="sk sk-line sk-c" />
            <div className="sk sk-line sk-n" />
          </div>
        </div>
      ))}
    </>
  )
}

export function RowSkeleton({ tiles = 6, top = false }: { tiles?: number; top?: boolean }) {
  return (
    <section className="row" aria-hidden="true">
      <h2><span className="sk sk-line inline" /></h2>
      <div className="strip sk-strip">
        <SkeletonTiles count={tiles} top={top} />
      </div>
    </section>
  )
}

/** 홈 첫 로드 전체 스켈레톤. */
export function HomeSkeleton() {
  return (
    <div role="status" aria-live="polite">
      <span className="sr-only">트렌드를 불러오는 중입니다</span>
      <HeroSkeleton />
      <div className="insights" aria-hidden="true">
        {Array.from({ length: 3 }, (_, i) => <div key={i} className="sk sk-chip" />)}
      </div>
      <div className="home-layout" aria-hidden="true">
        <div className="sidebar sk-sidebar">
          {Array.from({ length: 9 }, (_, i) => <div key={i} className="sk sk-line w-70" />)}
        </div>
        <main className="rows">
          <RowSkeleton top tiles={5} />
          <RowSkeleton />
          <RowSkeleton />
        </main>
      </div>
    </div>
  )
}

/** 지연 로드(코드 분할) 패널 자리표시자. */
export function PanelSkeleton({ height = 240 }: { height?: number }) {
  return <div className="sk sk-panel" style={{ height }} aria-hidden="true" />
}
