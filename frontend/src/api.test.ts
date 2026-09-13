/// <reference types="node" />
import { getEventListeners } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError, fetchJson, postJson } from './api'

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('JSON HTTP contract', () => {
  it('keeps GET paths and valid JSON values intact', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response('{"points":[{"rank":null,"views":0}],"enabled":false}'),
    )
    vi.stubGlobal('fetch', fetch)

    await expect(fetchJson('/api/videos/abc/history?hours=24')).resolves.toEqual({
      points: [{ rank: null, views: 0 }], enabled: false,
    })
    expect(fetch.mock.calls[0][0]).toBe('/api/videos/abc/history?hours=24')
  })

  it('keeps the two-argument POST API and JSON content type', async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(
      new Response('{"type":"추천","items":[]}'),
    )
    vi.stubGlobal('fetch', fetch)

    await expect(postJson('/api/quiz', { mood: '차분', time: 0 })).resolves.toEqual({
      type: '추천', items: [],
    })
    expect(fetch).toHaveBeenCalledWith('/api/quiz', expect.objectContaining({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"mood":"차분","time":0}',
    }))
  })

  it.each([400, 429, 503])('preserves the Korean server error and status %i', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(
      '{"error":"현재 브리핑을 사용할 수 없습니다","enabled":false}', { status },
    )))

    const error = await postJson('/api/brief', {}).catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status,
      message: '현재 브리핑을 사용할 수 없습니다',
      body: { error: '현재 브리핑을 사용할 수 없습니다', enabled: false },
    })
  })

  it.each([
    '<html>Bad gateway</html>', '', 'null', '42', '[]',
    '{"error":{"detail":"bad"}}', '{"error":""}', '{"error":"  "}',
  ])('uses a Korean HTTP fallback for an invalid error body: %j', async (body) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { status: 502 })))

    const error = await fetchJson('/api/home').catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 502,
      message: expect.stringMatching(/[가-힣]/),
      body: { error: expect.stringMatching(/[가-힣]/) },
    })
  })

  it.each(['{"rows":', '<!doctype html>', ''])(
    'rejects malformed successful JSON instead of returning an empty object: %j',
    async (body) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body)))

      const error = await fetchJson('/api/home').catch((error: unknown) => error)
      expect(error).toBeInstanceOf(ApiError)
      expect(error).toMatchObject({
        status: 200, message: expect.stringMatching(/[가-힣]/),
      })
    },
  )

  it('accepts valid JSON null without inventing an object', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('null')))
    await expect(fetchJson('/api/value')).resolves.toBeNull()
  })

  it('turns a network failure into an actionable Korean error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    const error = await fetchJson('/api/home').catch((error: unknown) => error)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({
      status: 0, message: expect.stringMatching(/[가-힣]/),
      body: { error: expect.stringMatching(/[가-힣]/) },
    })
  })
})

// The transport waits for the real request signal; Response handles body parsing.
function stalledFetch(body = false, status = 200) {
  let signal: AbortSignal | undefined
  const fetch = vi.fn<typeof globalThis.fetch>((_path, init) => {
    signal = init?.signal ?? undefined
    if (body) {
      return Promise.resolve(new Response(new ReadableStream({
        start(stream) {
          stream.enqueue(new TextEncoder().encode('{"rows":'))
          signal?.addEventListener('abort', () => stream.error(signal?.reason), { once: true })
        },
      }), { status }))
    }
    return new Promise<Response>((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(signal?.reason), { once: true })
    })
  })
  vi.stubGlobal('fetch', fetch)
  return { get signal() { return signal } }
}

describe('request cancellation and deadlines', () => {
  beforeEach(() => vi.useFakeTimers())

  it('rejects an already cancelled request without starting fetch', async () => {
    const caller = new AbortController()
    caller.abort()
    const fetch = vi.fn().mockResolvedValue(new Response('{}'))
    vi.stubGlobal('fetch', fetch)

    await expect(fetchJson('/api/home', { signal: caller.signal })).rejects.toBe(caller.signal.reason)
    expect(fetch).not.toHaveBeenCalled()
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    { body: false, status: 200 },
    { body: true, status: 200 },
    { body: true, status: 503 },
  ])('preserves user AbortError while waiting: %j', async ({ body, status }) => {
    const caller = new AbortController()
    const transport = stalledFetch(body, status)
    const outcome = fetchJson('/api/home', { signal: caller.signal }).catch((error: unknown) => error)
    await Promise.resolve()
    expect(transport.signal).toBeInstanceOf(AbortSignal)

    const reason = new DOMException('사용자가 요청을 취소했습니다', 'AbortError')
    caller.abort(reason)

    expect(transport.signal?.aborted).toBe(true)
    expect(await outcome).toBe(reason)
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it('preserves AbortError from the transport instead of reporting a network failure', async () => {
    const reason = new DOMException('The operation was aborted', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(reason))

    await expect(fetchJson('/api/home')).rejects.toBe(reason)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    { method: 'GET', delay: 20_000 },
    { method: 'POST', delay: 120_000 },
  ])('aborts a stalled $method at its default deadline', async ({ method, delay }) => {
    const transport = stalledFetch()
    const request = method === 'GET'
      ? fetchJson('/api/home')
      : postJson('/api/brief', { scope: 'all' })
    const outcome = request.catch((error: unknown) => error)
    expect(transport.signal).toBeInstanceOf(AbortSignal)

    await vi.advanceTimersByTimeAsync(delay - 1)
    expect(transport.signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)

    expect(transport.signal?.aborted).toBe(true)
    const error = await outcome
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 0, message: expect.stringMatching(/시간/) })
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each(['GET', 'POST'])('honors the optional %s timeout without aborting the caller', async (method) => {
    const caller = new AbortController()
    const transport = stalledFetch()
    const options = { signal: caller.signal, timeoutMs: 35 }
    const request = method === 'GET'
      ? fetchJson('/api/home', options)
      : postJson('/api/brief', {}, options)
    const outcome = request.catch((error: unknown) => error)
    expect(transport.signal).toBeInstanceOf(AbortSignal)

    await vi.advanceTimersByTimeAsync(34)
    expect(transport.signal?.aborted).toBe(false)
    await vi.advanceTimersByTimeAsync(1)

    expect(transport.signal?.aborted).toBe(true)
    expect(caller.signal.aborted).toBe(false)
    expect(await outcome).toBeInstanceOf(ApiError)
    expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([200, 503])('keeps the deadline active while reading a stalled %i body', async (status) => {
    const transport = stalledFetch(true, status)
    const outcome = fetchJson('/api/home', { timeoutMs: 50 }).catch((error: unknown) => error)
    await Promise.resolve()
    expect(transport.signal).toBeInstanceOf(AbortSignal)

    await vi.advanceTimersByTimeAsync(50)

    expect(transport.signal?.aborted).toBe(true)
    const error = await outcome
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 0, message: expect.stringMatching(/시간/) })
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([NaN, Infinity, -1, 0, 2 ** 31])(
    'uses the default for an invalid timeout %s instead of disabling or overflowing the timer',
    async (timeoutMs) => {
      const transport = stalledFetch()
      const outcome = fetchJson('/api/home', { timeoutMs }).catch((error: unknown) => error)
      expect(transport.signal).toBeInstanceOf(AbortSignal)

      await vi.advanceTimersByTimeAsync(19_999)
      expect(transport.signal?.aborted).toBe(false)
      await vi.advanceTimersByTimeAsync(1)

      expect(transport.signal?.aborted).toBe(true)
      expect(await outcome).toBeInstanceOf(ApiError)
      expect(vi.getTimerCount()).toBe(0)
    },
  )

  it.each(['success', 'http error', 'invalid JSON', 'network error'])(
    'cleans up caller listeners and deadlines after %s',
    async (result) => {
      const caller = new AbortController()
      let requestSignal: AbortSignal | undefined
      vi.stubGlobal('fetch', vi.fn<typeof fetch>((_path, init) => {
        requestSignal = init?.signal ?? undefined
        return result === 'network error'
          ? Promise.reject(new TypeError('Failed to fetch'))
          : Promise.resolve(new Response(result === 'invalid JSON' ? '{' : '{}', {
            status: result === 'http error' ? 500 : 200,
          }))
      }))

      const outcome = fetchJson('/api/home', { signal: caller.signal }).catch((error: unknown) => error)
      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(1)
      expect(vi.getTimerCount()).toBe(1)
      await outcome

      expect(getEventListeners(caller.signal, 'abort')).toHaveLength(0)
      expect(vi.getTimerCount()).toBe(0)
      caller.abort()
      expect(requestSignal?.aborted).toBe(false)
    },
  )
})
