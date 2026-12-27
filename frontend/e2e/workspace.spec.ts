import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from '@playwright/test'
import { feed, mockApi, videos } from './fixtures'
import { THEMES } from '../src/themes'

test.beforeEach(async ({ page }) => { await mockApi(page) })

test('filters, Korean search, table layout and browser history restore from the URL', async ({ page }) => {
  await page.goto('/#/explore')
  await expect(page.getByRole('heading', { name: '영상 탐색', exact: true })).toBeVisible()
  await page.getByLabel('영상 탐색 검색', { exact: true }).fill('ㅅㅇ')
  const filtersToggle = page.getByRole('button', { name: '상세 필터', exact: true })
  if (await filtersToggle.isVisible()) await filtersToggle.click()
  await page.getByRole('combobox', { name: '카테고리', exact: true }).selectOption('10')
  await page.getByRole('button', { name: '표 보기', exact: true }).click()
  await expect(page.getByRole('table')).toBeVisible()
  await expect(page).toHaveURL(/q=%E3%85%85%E3%85%87/)
  await page.reload()
  await expect(page.getByLabel('영상 탐색 검색', { exact: true })).toHaveValue('ㅅㅇ')
  if (await filtersToggle.isVisible()) await filtersToggle.click()
  await expect(page.getByRole('combobox', { name: '카테고리', exact: true })).toHaveValue('10')
  await expect(page.getByRole('table')).toBeVisible()
  await page.getByRole('combobox', { name: '순위 움직임', exact: true }).selectOption('new')
  await expect(page).toHaveURL(/momentum=new/)
  await page.goBack()
  await expect(page.getByRole('combobox', { name: '순위 움직임', exact: true })).toHaveValue('all')
})

test('bookmarks persist, can be managed directly, and have an actionable empty state', async ({ page }) => {
  await page.goto('/#/explore')
  await page.getByRole('button', { name: `${videos[0].title} 저장`, exact: true }).click()
  await page.getByRole('button', { name: '관심 보관함 1편', exact: true }).click()
  await expect(page.getByRole('heading', { name: '관심 보관함', exact: true })).toBeVisible()
  await expect(page.locator('.explorer-card')).toHaveCount(1)
  await page.reload()
  await expect(page.locator('.explorer-card')).toHaveCount(1)
  await page.getByRole('button', { name: `${videos[0].title} 저장 해제`, exact: true }).click()
  await expect(page.getByRole('heading', { name: '나만의 관심 목록을 만들어 보세요' })).toBeVisible()
  await page.getByRole('button', { name: '전체 영상 탐색', exact: true }).click()
  await expect(page.locator('.explorer-card').first()).toBeVisible()
})

test('archived music bookmarks do not borrow current Korean ranks in their detail view', async ({ page }) => {
  await page.addInitScript(video => {
    localStorage.setItem('yt-bookmarks', JSON.stringify([{
      ...video, music: true, chartId: 'songs', savedAt: new Date().toISOString(),
    }]))
  }, videos[0])
  await page.route('**/api/home', route => route.fulfill({ json: { ...feed, rows: feed.rows.filter(row => row.kind !== 'chart') } }))
  await page.goto('/#/explore?saved=1&source=chart%3Asongs&category=10')
  await expect(page.locator('.explorer-card')).toHaveCount(1)
  await expect(page.getByText('현재 목록 밖 · 저장 정보', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: videos[0].title, exact: true }).click()
  await expect(page.locator('.hero-rank')).toContainText('현재 수집 목록 밖')
  await expect(page.locator('.hero-rank')).not.toContainText('1위')
  await expect(page.locator('.hero-trend')).toHaveCount(0)
})

test('saved metadata and its detail stay usable when collection data cannot be loaded', async ({ page }) => {
  await page.addInitScript(video => {
    localStorage.setItem('yt-bookmarks', JSON.stringify([{
      ...video, music: false, chartId: null, savedAt: new Date().toISOString(),
    }]))
  }, videos[0])
  await page.route('**/api/home', route => route.fulfill({ status: 503, json: { error: '수집 서버 연결 실패' } }))
  await page.goto('/#/explore?saved=1&category=10')
  await expect(page.locator('.explorer-card')).toHaveCount(1)
  await page.getByRole('button', { name: videos[0].title, exact: true }).click()
  await expect(page.getByRole('heading', { name: videos[0].title, exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: '▶ 보러가기', exact: true })).toHaveAttribute('href', /youtube\.com\/watch/)
})

test('comparison selection caps at four, survives reload and loads chart analysis', async ({ page }, testInfo) => {
  await page.goto('/#/explore?source=kr')
  for (const video of videos.slice(0, 4)) await page.getByRole('button', { name: `${video.title} 비교 추가`, exact: true }).click()
  await expect(page.getByRole('button', { name: `${videos[4].title} 비교 추가`, exact: true })).toBeDisabled()
  await expect(page.getByRole('region', { name: '비교 목록' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: `${videos[0].title} 비교 제거`, exact: true })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('link', { name: '비교 분석', exact: true }).click()
  await expect(page.getByRole('heading', { name: /비교/, level: 1 })).toBeVisible()
  await expect(page.locator('.recharts-line-curve')).toHaveCount(4)
  await page.getByRole('button', { name: '24시간', exact: true }).click()
  await expect(page).toHaveURL(/hours=24/)
  await page.reload()
  await expect(page.locator('.recharts-line-curve')).toHaveCount(4)
  await page.getByRole('button', { name: '순위', exact: true }).click()
  await expect(page).toHaveURL(/metric=rank/)
  await page.getByRole('button', { name: '첫 관측 대비 증가', exact: true }).click()
  await expect(page).toHaveURL(/metric=gain/)
  await expect(page.getByRole('cell', { name: /\+230,000/ }).first()).toBeVisible()
  await page.screenshot({ path: testInfo.outputPath('comparison.png'), fullPage: true })
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: '시계열 CSV', exact: true }).click()
  const download = await pending
  const output = testInfo.outputPath('comparison.csv')
  await download.saveAs(output)
  const csv = await readFile(output, 'utf8')
  expect(csv).toContain('gain_since_first_observation')
  expect(csv).toContain('baseline_timestamp_utc')
  expect(csv).toContain(videos[0].videoId)
})

test('a music selection queries its music chart history, not the Korean ranking', async ({ page }) => {
  await page.goto('/#/explore?source=chart%3Asongs')
  await page.getByRole('button', { name: `${videos[0].title} 비교 추가`, exact: true }).click()
  const request = page.waitForRequest(r => r.url().includes(`/api/charts/songs/videos/${videos[0].videoId}/history`))
  await page.getByRole('link', { name: '비교 분석', exact: true }).click()
  await request
  await expect(page.locator('.compare-source').first()).toContainText('YouTube Music · songs')
  await expect(page).toHaveURL(/pick=trend000001%3Asongs/)
})

test('CSV export contains every matching result, not only the visible page', async ({ page }, testInfo) => {
  await page.goto('/#/explore?source=kr')
  await expect(page.locator('.explorer-card')).toHaveCount(24)
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV 내보내기', exact: true }).click()
  const download = await pending
  const output = testInfo.outputPath('explore.csv')
  await download.saveAs(output)
  const csv = await readFile(output, 'utf8')
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv.split('\r\n').filter(Boolean)).toHaveLength(31)
  expect(csv).toContain(videos[29].videoId)
})

test('refresh failure retains data and a successful retry clears the warning', async ({ page }) => {
  await page.goto('/#/explore?source=kr')
  await expect(page.locator('.explorer-card')).toHaveCount(24)
  let failing = true
  await page.route('**/api/home', route => failing
    ? route.fulfill({ status: 503, json: { error: '일시적으로 수집 서버에 연결할 수 없습니다' } })
    : route.fulfill({ json: feed }))
  await page.getByRole('button', { name: '새로고침 (단축키 r)', exact: true }).click()
  await expect(page.locator('.refresh-notice')).toBeVisible()
  await expect(page.locator('.explorer-card')).toHaveCount(24)
  failing = false
  await page.locator('.refresh-notice').getByRole('button', { name: '다시 시도', exact: true }).click()
  await expect(page.locator('.refresh-notice')).toHaveCount(0)
})

test('home polling pauses while hidden or offline and refreshes on return', async ({ page, context }) => {
  await page.clock.install()
  let homeCalls = 0
  page.on('request', request => { if (new URL(request.url()).pathname === '/api/home') homeCalls += 1 })
  await page.goto('/#/explore')
  await expect(page.locator('.explorer-card').first()).toBeVisible()
  await expect.poll(() => homeCalls).toBe(1)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await page.clock.fastForward(120_000)
  expect(homeCalls).toBe(1)
  const resumed = page.waitForResponse(response => new URL(response.url()).pathname === '/api/home')
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await (await resumed).finished()
  await expect.poll(() => homeCalls).toBe(2)
  await context.setOffline(true)
  await expect(page.locator('.offline-banner')).toBeVisible()
  await page.clock.fastForward(120_000)
  expect(homeCalls).toBe(2)
  await context.setOffline(false)
  await expect.poll(() => homeCalls).toBe(3)
  await expect(page.locator('.offline-banner')).toHaveCount(0)
})

test('switching comparison periods cancels the old request and preserves the new result', async ({ page }) => {
  let releaseOld!: () => void
  const oldGate = new Promise<void>(resolve => { releaseOld = resolve })
  const ts = new Date(Math.floor(Date.now() / 3_600_000) * 3_600_000).toISOString().slice(0, 13)
  await page.route(`**/api/videos/${videos[0].videoId}/history?*`, async route => {
    const old = new URL(route.request().url()).searchParams.get('hours') === '24'
    if (old) await oldGate
    await route.fulfill({ json: { videoId: videos[0].videoId, points: [{ ts, rank: 4, views: old ? 1_111_111 : 2_222_222 }] } }).catch(() => {})
  })
  const oldRequest = page.waitForRequest(request => request.url().includes(`/api/videos/${videos[0].videoId}/history?hours=24`))
  try {
    await page.goto(`/#/compare?pick=${videos[0].videoId}&hours=24`)
    const request = await oldRequest
    await page.getByRole('button', { name: '일주일', exact: true }).click()
    await expect(page.getByRole('cell', { name: '2,222,222', exact: true })).toBeVisible()
    await expect.poll(() => request.failure()?.errorText).toBeTruthy()
    releaseOld()
    await expect(page.getByRole('cell', { name: '2,222,222', exact: true })).toBeVisible()
  } finally {
    releaseOld()
  }
})

test('partial comparison failures can be retried without losing successful lines', async ({ page }) => {
  let failing = true
  await page.route(`**/api/videos/${videos[1].videoId}/history?*`, route => {
    if (!failing) return route.fallback()
    return route.fulfill({ status: 503, json: { error: '이 영상의 기록을 불러오지 못했습니다' } })
  })
  await page.goto(`/#/compare?pick=${videos[0].videoId}&pick=${videos[1].videoId}`)
  await expect(page.getByRole('list', { name: '비교 영상과 차트 범례' }).getByText('이 영상의 기록을 불러오지 못했습니다', { exact: true })).toBeVisible()
  await expect(page.locator('.recharts-line-curve')).toHaveCount(1)
  failing = false
  await page.getByRole('button', { name: /이력 다시 시도/ }).click()
  await expect(page.locator('.recharts-line-curve')).toHaveCount(2)
})

test('layout, empty results, keyboard search and existing screens remain usable', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto('/#/explore')
  await expect(page.locator('.explorer-card').first()).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('explorer.png'), fullPage: false })
  if (testInfo.project.name === 'mobile') {
    await page.setViewportSize({ width: 320, height: 740 })
    expect(await page.locator('.topbar').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
    await page.screenshot({ path: testInfo.outputPath('explorer-compact.png'), fullPage: false })
  }
  await page.getByLabel('영상 탐색 검색', { exact: true }).fill('없는-검색-결과')
  await expect(page.getByRole('heading', { name: '조건에 맞는 영상이 없어요' })).toBeVisible()
  await page.getByRole('button', { name: '전체 영상 탐색', exact: true }).click()
  await page.getByRole('button', { name: '검색 (단축키 /)', exact: true }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('link', { name: '시계열 추이', exact: true }).click()
  await expect(page.getByRole('heading', { name: '영상 시계열', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '홈', exact: true }).click()
  await expect(page.getByRole('heading', { name: videos[0].title, exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('primary actions retain readable contrast in all ten themes', async ({ page }, testInfo) => {
  await page.goto('/#/explore')
  const action = page.getByRole('button', { name: 'CSV 내보내기', exact: true })
  await expect(action).toBeVisible()
  for (const theme of THEMES) {
    await page.getByRole('button', { name: '테마 (단축키 t)', exact: true }).click()
    await page.getByRole('button', { name: theme.name, exact: true }).click()
    await page.keyboard.press('Escape')
    const contrast = await action.evaluate(element => {
      const style = getComputedStyle(element)
      const luminance = (color: string) => {
        const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
          const s = value / 255
          return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4
        })
        return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2]
      }
      const a = luminance(style.color)
      const b = luminance(style.backgroundColor)
      return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
    })
    expect(contrast, `${theme.name} action text contrast`).toBeGreaterThanOrEqual(4.5)
    if (theme.id === 'cotton-candy') await page.screenshot({ path: testInfo.outputPath('explorer-light.png'), fullPage: false })
  }
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'golden-hour')
})

function briefStream(...events: [event: string, data: unknown][]) {
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join('')
}

async function openBrief(page: Page, body: string) {
  await page.route('**/api/trends/categories**', route => route.fulfill({ json: { hours: 48, stepHours: 1, series: [] } }))
  await page.route('**/api/brief/stream**', route => route.fulfill({ contentType: 'text/event-stream', body }))
  await page.goto('/#/trends')
  await page.getByRole('button', { name: '오늘의 브리핑', exact: true }).click()
}

test('a brief stream that closes before completion is marked as partial', async ({ page }) => {
  await openBrief(page, briefStream(
    ['step', { label: '프롬프트 구성', ms: 1 }], ['delta', { text: '음악 분야가 상위권을' }]))
  await expect(page.getByText('음악 분야가 상위권을')).toBeVisible()
  await expect(page.getByText('위 내용은 생성 도중 중단된 부분 결과입니다.')).toBeVisible()
  await expect(page.getByText('연결이 끊겨 브리핑을 끝까지 받지 못했습니다. 다시 시도해 주세요.')).toBeVisible()
})

test('a brief stream that fails mid-response keeps the text and marks it as partial', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch
    window.fetch = (input, init) => {
      if (!String(input).startsWith('/api/brief/stream')) return original(input, init)
      let sent = false
      return Promise.resolve(new Response(new ReadableStream({
        pull(controller) {
          if (sent) { controller.error(new TypeError('network error')); return }
          sent = true
          controller.enqueue(new TextEncoder().encode('event: delta\ndata: {"text":"음악 분야가 상위권을"}\n\n'))
        },
      })))
    }
  })
  await openBrief(page, '')
  await expect(page.getByText('음악 분야가 상위권을')).toBeVisible()
  await expect(page.getByText('위 내용은 생성 도중 중단된 부분 결과입니다.')).toBeVisible()
  await expect(page.getByText('네트워크 오류')).toBeVisible()
})

test('a completed brief stream shows no interruption notice', async ({ page }) => {
  await openBrief(page, briefStream(
    ['delta', { text: '음악 분야가 상위권을 차지했습니다.' }], ['done', { cached: true }]))
  await expect(page.getByText('캐시된 응답 (같은 시간대 재사용)')).toBeVisible()
  await expect(page.getByText('음악 분야가 상위권을 차지했습니다.')).toBeVisible()
  await expect(page.locator('.brief-error')).toHaveCount(0)
})

test('category trends group categories outside the eight under one neutral series', async ({ page }) => {
  await page.route('**/api/trends/categories**', route => route.fulfill({
    json: { hours: 48, stepHours: 1, series: ['2026-12-26T12', '2026-12-26T13'].map(ts => (
      { ts, shares: { '10': 27, '20': 2, '22': 1 }, entered: null, exited: null })) },
  }))
  await page.goto('/#/trends')
  const legend = page.locator('.recharts-legend-wrapper').first()
  await expect(legend.locator('.recharts-legend-item-text')).toHaveText(['음악', '게임', '기타'])
  const colors = await legend.locator('.recharts-legend-item-text').evaluateAll(
    items => items.map(item => getComputedStyle(item).color))
  expect(new Set(colors).size).toBe(3)
})
