import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isChunkLoadError } from '../chunkError'

interface Props {
  children: ReactNode
  /** 값이 바뀌면 오류 상태를 초기화한다(화면 전환·모달 닫힘·새로고침). */
  resetKey?: unknown
  label?: string
  /** 기본 안내 대신 그릴 폴백(null이면 아무것도 그리지 않는다 — onError로 처리하는 경우). */
  fallback?: ReactNode
  /** 오류를 잡았을 때 호출된다(토스트·모달 닫기 등 부수 효과용). */
  onError?: (error: Error) => void
}

interface State {
  error: Error | null
  /** 마지막으로 본 resetKey — 매 렌더마다 갱신되므로 오류 직후 렌더에서도 최신값이다 */
  lastKey: unknown
}

/** 화면 단위 오류 경계 — 차트·마크다운 등 한 영역의 렌더 예외가 앱 전체를
 *  빈 화면으로 만들지 않게 한다. 오류는 콘솔에만 남긴다(외부 전송 없음).
 *
 *  resetKey 비교 기준(lastKey)은 getDerivedStateFromProps가 매 렌더에 기록한다.
 *  componentDidCatch(커밋 단계)에서 기록하면 오류 직후 재렌더 시점에는 아직
 *  비어 있어 오류가 즉시 지워지고, 자식이 다시 throw 한 오류는 이 경계를 건너
 *  상위(루트) 경계로 올라가 앱 전체가 사라진다. */
export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props)
    this.state = { error: null, lastKey: props.resetKey }
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (state.lastKey !== props.resetKey) return { lastKey: props.resetKey, error: null }
    return null
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('render error', error, info.componentStack)
    this.props.onError?.(error)
  }

  reset = (): void => this.setState({ error: null })

  render(): ReactNode {
    const { error } = this.state
    if (!error) return this.props.children
    if (this.props.fallback !== undefined) return this.props.fallback
    const chunk = isChunkLoadError(error)
    return (
      <div className="state-message" role="alert">
        <p>
          {chunk
            ? '새 버전이 배포되어 이 화면 조각을 불러오지 못했습니다 — 새로고침해 주세요'
            : this.props.label ?? '이 영역을 그리지 못했습니다'}
        </p>
        <div className="state-actions">
          {!chunk && <button type="button" onClick={this.reset}>다시 시도</button>}
          <button type="button" onClick={() => window.location.reload()}>새로고침</button>
        </div>
      </div>
    )
  }
}
