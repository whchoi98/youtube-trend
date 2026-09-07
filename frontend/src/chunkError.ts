// 재배포 뒤 옛 index.js가 사라진 청크를 import 할 때 브라우저가 내는 메시지들.
// React.lazy는 한 번 거부된 import를 다시 시도하지 않으므로 "다시 시도"로는
// 복구되지 않는다 — 새로고침만이 해법이다.
const CHUNK_ERROR_RE =
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk|ChunkLoadError/i

export function isChunkLoadError(error: Error | null): boolean {
  return error !== null && CHUNK_ERROR_RE.test(`${error.name} ${error.message}`)
}
