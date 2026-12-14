import { Avatar, BottomSheet, ListRow } from '../ui'
import { getInitials } from '../../services/statsService'
import type { SquadPlayer } from '../../types/match'

export interface SelectionSheetProps {
  title: string
  options: SquadPlayer[]
  onSelect: (name: string) => void
  onClose?: () => void
}

export function SelectionSheet({ title, options, onSelect, onClose }: SelectionSheetProps) {
  return (
    <BottomSheet open onClose={onClose ?? (() => {})} title={title}>
      <div className="sw-stack" style={{ gap: '0', maxHeight: '52vh', overflowY: 'auto' }}>
        {options.map((player, idx) => (
          <ListRow
            key={player.name}
            avatar={<Avatar initials={getInitials(player.name)} tone={idx % 2 === 0 ? 'sand' : 'blue'} />}
            title={player.name}
            caption={`${player.hand}-hand`}
            chevron
            onClick={() => onSelect(player.name)}
          />
        ))}
      </div>
    </BottomSheet>
  )
}

export default SelectionSheet
