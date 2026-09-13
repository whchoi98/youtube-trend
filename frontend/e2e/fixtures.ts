import type { Page } from '@playwright/test'
import type { HomeCard, HomeData } from '../src/types'

const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000
const titles = [
  '서울 라이브 · 도심을 채우는 음악', '새로운 게임의 시작', '일상 속 작은 발견',
  '한국의 골목을 걷다', '한 주의 기술 소식', '주말을 위한 플레이리스트',
]
export const videos: HomeCard[] = Array.from({ length: 30 }, (_, i) => ({
  videoId: `trend${String(i + 1).padStart(6, '0')}`, rank: i + 1,
  title: titles[i] ?? `${i % 2 === 0 ? '서울 음악' : '게임 탐험'} 이야기 ${i + 1}`,
  channel: ['서울 사운드', '플레이 스튜디오', '오늘의 발견'][i % 3],
  views: 5_000_000 - i * 100_000, likes: 50_000 - i * 100,
  category: i % 2 === 0 ? '음악' : '게임', categoryId: i % 2 === 0 ? '10' : '20',
  thumbnail: `https://i.ytimg.com/vi/trend${String(i + 1).padStart(6, '0')}/hqdefault.jpg`,
  publishedAt: new Date(hour - (i + 2) * 3_600_000).toISOString(),
  baseline: new Date(hour - 3_600_000).toISOString().slice(0, 13),
  prevRank: i % 5 === 0 ? null : i + 3, delta: i % 5 === 0 ? null : 2,
  viewsPerHour: i === 4 ? null : i === 5 ? 0 : 100_000 - i * 1000,
  tags: { topics: [i % 2 === 0 ? '음악' : '게임'], age: null, vibe: '힐링', comment: null },
}))

export const feed: HomeData = {
  capturedAt: new Date(hour).toISOString(),
  tagged: true, llmEnabled: false, insights: ['음악 15편 · 게임 15편', '이번 시간 신규 진입 6편'],
  hero: { ...videos[0], tenureHours: 6, heroThumbnail: videos[0].thumbnail },
  channels: [],
  categoryShares: [{ id: '10', name: '음악', count: 15 }, { id: '20', name: '게임', count: 15 }],
  rows: [
    { kind: 'top10', title: '지금 한국 급상승 TOP 10', items: videos.slice(0, 20) },
    { kind: 'accel', title: '조회수가 빠르게 늘고 있어요', items: videos.slice(0, 10) },
    { kind: 'vibe', title: '힐링이 필요할 때', items: videos },
    { kind: 'category', title: '음악', categoryId: '10', items: videos.filter(v => v.categoryId === '10').map((v, i) => ({ ...v, rank: i + 1 })) },
    { kind: 'category', title: '게임', categoryId: '20', items: videos.filter(v => v.categoryId === '20').map((v, i) => ({ ...v, rank: i + 1 })) },
    { kind: 'region', title: '미국 급상승', regionCode: 'US', items: [
      { ...videos[1], rank: 1 },
      { ...videos[2], videoId: 'world000001', title: 'A new perspective', rank: 2 },
    ] },
    { kind: 'chart', title: 'YouTube Music · 인기곡', chartId: 'songs', items: [
      { ...videos[0], rank: 2 },
      { ...videos[5], videoId: 'music000001', title: '밤의 플레이리스트', rank: 1 },
    ] },
  ],
}

export async function mockApi(page: Page) {
  await page.route('https://i.ytimg.com/**', route => {
    const n = Number(route.request().url().match(/\d{6}/)?.[0] ?? 0)
    const colors = ['#314a79', '#a64c5e', '#37746c', '#946b40', '#674c83', '#38667d']
    const label = n % 2 === 0 ? 'PLAY / DISCOVER' : 'SEOUL / LIVE'
    return route.fulfill({
      contentType: 'image/svg+xml',
      body: `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${colors[n % 6]}"/><stop offset="1" stop-color="#101722"/></linearGradient></defs><path fill="url(#g)" d="M0 0h640v360H0z"/><circle cx="490" cy="130" r="145" fill="#fff" opacity=".07"/><path d="M0 280 220 120 410 300 640 130v230H0" fill="#09111c" opacity=".45"/><text x="38" y="200" fill="#fff" font-family="sans-serif" font-size="36" font-weight="700">${label}</text><text x="40" y="238" fill="#ffffffaa" font-family="sans-serif" font-size="16">TREND MONITOR · BROWSER TEST</text></svg>`,
    })
  })
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/api/home') return route.fulfill({ json: feed })
    if (/\/videos\/[^/]+\/history$/.test(url.pathname)) {
      const id = url.pathname.split('/').at(-2)!
      const hours = Number(url.searchParams.get('hours')) || 168
      const points = Array.from({ length: Math.min(hours, 48) }, (_, i) => ({
        ts: new Date(hour - (Math.min(hours, 48) - i - 1) * 3_600_000).toISOString().slice(0, 13),
        rank: Math.max(1, 20 - Math.floor(i / 3)),
        views: 1_000_000 + i * 10_000 + Number(id.slice(-2)) * 1000,
      }))
      return route.fulfill({ json: { videoId: id, points } })
    }
    if (url.pathname === '/api/trending') return route.fulfill({ json: videos })
    if (url.pathname === '/api/categories') return route.fulfill({ json: [{ id: '10', name: '음악' }, { id: '20', name: '게임' }] })
    if (url.pathname === '/api/trends/categories') return route.fulfill({
      json: { stepHours: 1, buckets: [0, 1, 2].map(i => ({ ts: new Date(hour - (2 - i) * 3_600_000).toISOString().slice(0, 13), shares: { '10': 0.5, '20': 0.5 }, entered: i ? 2 : null, exited: i ? 2 : null })) },
    })
    return route.fulfill({ status: 503, json: { error: '브라우저 테스트에서 제공하지 않는 요청입니다' } })
  })
}
