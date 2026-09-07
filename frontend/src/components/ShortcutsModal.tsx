import { SHORTCUTS } from '../useShortcuts'
import { Modal } from './Modal'

/** 단축키 도움말 — 목록은 useShortcuts의 SHORTCUTS와 단일 정의다. */
export function ShortcutsModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal onClose={onClose} label="키보드 단축키">
      <h3>키보드 단축키</h3>
      <dl className="shortcuts">
        {SHORTCUTS.map((s) => (
          <div className="shortcut" key={s.label}>
            <dt>
              {s.keys.map((k) => <kbd key={k}>{k}</kbd>)}
            </dt>
            <dd>{s.label}</dd>
          </div>
        ))}
      </dl>
      <p className="muted">입력창에 포커스가 있을 때는 단축키가 동작하지 않습니다.</p>
      <button type="button" className="go" onClick={onClose}>닫기</button>
    </Modal>
  )
}
