import { comparisonKey, MAX_COMPARISONS, resolveComparisonMetadata, type ComparisonSelection } from '../comparison'
import type { SearchEntry } from '../search'
import { ArrowRightIcon, CloseIcon, CompareIcon } from './Icons'

export function ComparisonTray({ selections, index, onRemove, onClear, onOpen }: {
  selections: ComparisonSelection[]
  index: SearchEntry[]
  onRemove: (selection: ComparisonSelection) => void
  onClear: () => void
  onOpen: () => void
}) {
  if (selections.length === 0) return null
  return (
    <section className="comparison-tray" aria-label="비교 목록">
      <div className="tray-label"><CompareIcon /><span>선택한 영상<strong aria-live="polite">{selections.length}<small> / {MAX_COMPARISONS}</small></strong></span></div>
      <div className="tray-items">
        {selections.map(selection => {
          const meta = resolveComparisonMetadata(selection, index)
          return <div className="tray-item" key={comparisonKey(selection)}>
            {meta.thumbnail && <img src={meta.thumbnail} alt="" />}
            <span title={meta.title}>{meta.title}</span>
            <button type="button" onClick={() => onRemove(selection)} aria-label={`${meta.title} 비교 목록에서 제거`}><CloseIcon /></button>
          </div>
        })}
      </div>
      <button type="button" className="tray-clear" onClick={onClear}>비우기</button>
      <button type="button" className="tray-open" onClick={onOpen}>비교 분석<ArrowRightIcon /></button>
    </section>
  )
}
