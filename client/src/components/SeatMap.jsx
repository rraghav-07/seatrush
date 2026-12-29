// The seat grid. It only draws seats and reports which one the user is looking at.
// pages/Seats.jsx holds the data and does the booking work.
import { memo } from 'react'
import { money } from '../format.js'
import { LOOK, lookOf } from '../seatLook.js'
import Icon from './Icon.jsx'

// 'B12' -> ['B', 12]
const split = (seatNo) => [seatNo.match(/^[A-Z]+/)[0], Number(seatNo.match(/\d+$/)[0])]

// memo: when one seat changes, React redraws that seat and skips the others.
const Seat = memo(function Seat({ seat, selected, tabbable }) {
  const look = lookOf(seat)
  return (
    <button type="button" data-seat={seat.seatNo} tabIndex={tabbable ? 0 : -1} aria-pressed={selected}
      aria-label={`${seat.seatNo}, ${seat.category}, ${money(seat.price)}, ${look.label}`}
      className={`grid aspect-square place-items-center rounded font-display text-sm font-bold transition-colors duration-200 sm:text-base
        ${look.colours} ${selected && !seat.mine ? 'outline-2 outline-offset-1 outline-ink' : ''}`}>
      {look.icon ? <Icon name={look.icon} className="size-4 sm:size-5" /> : split(seat.seatNo)[1]}
    </button>
  )
})

// selected: seat number of the chosen seat. onSelect(seatNo) on click, tap or focus.
// onHover(seatNo or null) when the mouse moves over seats.
export default function SeatMap({ seats, selected, onSelect, onHover }) {
  // Group the seats by row letter, keeping the order the server sent
  const rows = Map.groupBy(seats, (seat) => split(seat.seatNo)[0])
  const rowNames = [...rows.keys()]
  const columns = Math.max(...[...rows.values()].map((row) => row.length))
  const tabStop = selected ?? seats[0].seatNo // Tab reaches one seat, arrow keys reach the rest

  // One set of handlers for the whole grid instead of one per seat
  const seatFrom = (e) => e.target.closest('[data-seat]')?.dataset.seat

  function moveFocus(e) {
    const [row, number] = split(tabStop)
    const target = {
      ArrowLeft: `${row}${number - 1}`,
      ArrowRight: `${row}${number + 1}`,
      ArrowUp: `${rowNames[rowNames.indexOf(row) - 1]}${number}`,
      ArrowDown: `${rowNames[rowNames.indexOf(row) + 1]}${number}`,
    }[e.key]
    if (!target) return
    e.preventDefault() // don't scroll the page
    e.currentTarget.querySelector(`[data-seat="${target}"]`)?.focus()
  }

  return (
    <div className="overflow-x-auto p-1">
      <div role="group" aria-label="Seats. Use the arrow keys to move." className="mx-auto w-fit min-w-full sm:min-w-0"
        onKeyDown={moveFocus}
        onClick={(e) => seatFrom(e) && onSelect(seatFrom(e))}
        onFocus={(e) => seatFrom(e) && onSelect(seatFrom(e))}
        onPointerOver={(e) => e.pointerType === 'mouse' && onHover(seatFrom(e) ?? null)}
        onPointerLeave={() => onHover(null)}>
        <p className="mb-4 rounded bg-ink py-1 text-center text-sm text-paper">Stage</p>
        {rowNames.map((name, i) => {
          const row = rows.get(name)
          const { category, price } = row[0]
          const newCategory = category !== rows.get(rowNames[i - 1])?.[0].category
          return (
            <div key={name}>
              {newCategory && <p className="mt-4 mb-2"><strong>{category}</strong> {money(price)}</p>}
              <div className="mb-1.5 grid items-center gap-1.5" style={{ gridTemplateColumns: `1rem repeat(${columns}, minmax(26px, 44px))` }}>
                <span className="font-display text-muted" aria-hidden="true">{name}</span>
                {row.map((seat) => <Seat key={seat.id} seat={seat} selected={seat.seatNo === selected} tabbable={seat.seatNo === tabStop} />)}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2">
      {Object.values(LOOK).map(({ label, colours, icon }) => (
        <li key={label} className="flex items-center gap-2">
          <span className={`grid size-6 place-items-center rounded font-display text-sm font-bold ${colours}`} aria-hidden="true">
            {icon ? <Icon name={icon} className="size-4" /> : 1}
          </span>
          {label}
        </li>
      ))}
    </ul>
  )
}
