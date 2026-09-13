export class ApiError extends Error {
  constructor(public status: number, public body: { error?: string; enabled?: boolean }) {
    super(body.error ?? `요청에 실패했습니다 (HTTP ${status})`)
    this.name = 'ApiError'
  }
}

export interface JsonOptions {
  signal?: AbortSignal
  timeoutMs?: number
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

async function handle<T>(res: Response): Promise<T> {
  let body: unknown
  try {
    body = await res.json()
  } catch (error) {
    if (isAbortError(error)) throw error
    if (res.ok) {
      throw new ApiError(res.status, { error: '서버 응답을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요.' })
    }
  }
  if (!res.ok) {
    const fields = body !== null && typeof body === 'object' && !Array.isArray(body)
      ? body as Record<string, unknown>
      : {}
    throw new ApiError(res.status, {
      error: typeof fields.error === 'string' && fields.error.trim()
        ? fields.error
        : `요청에 실패했습니다 (HTTP ${res.status}). 잠시 후 다시 시도해 주세요.`,
      ...(typeof fields.enabled === 'boolean' ? { enabled: fields.enabled } : {}),
    })
  }
  return body as T
}

async function request<T>(
  path: string,
  init: RequestInit,
  { signal, timeoutMs }: JsonOptions = {},
): Promise<T> {
  signal?.throwIfAborted()
  const controller = new AbortController()
  const abort = () => controller.abort(signal?.reason)
  signal?.addEventListener('abort', abort, { once: true })
  // 잘못된 값과 32비트 타이머 범위 초과는 기본 제한 시간으로 되돌린다.
  const delay = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs)
    && timeoutMs > 0 && timeoutMs <= 2_147_483_647
    ? timeoutMs
    : init.method === 'POST' ? 120_000 : 20_000
  const timer = setTimeout(() => controller.abort(new ApiError(0, {
    error: '요청 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요.',
  })), delay)

  try {
    const res = await fetch(path, { ...init, signal: controller.signal })
    const body = await handle<T>(res)
    controller.signal.throwIfAborted()
    return body
  } catch (error) {
    // 본문 읽기 중 취소도 원래 사유(사용자 AbortError 또는 제한 시간)를 유지한다.
    controller.signal.throwIfAborted()
    if (error instanceof ApiError || isAbortError(error)) throw error
    throw new ApiError(0, { error: '네트워크 연결을 확인한 뒤 다시 시도해 주세요.' })
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', abort)
  }
}

export const fetchJson = <T,>(path: string, options?: JsonOptions) =>
  request<T>(path, {}, options)

export const postJson = <T,>(path: string, body: unknown, options?: JsonOptions) =>
  request<T>(path, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  }, options)
