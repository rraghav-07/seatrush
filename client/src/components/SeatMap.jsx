// The seat grid. It only draws seats and reports which one the user is looking at.
// pages/Seats.jsx holds the data and does the booking work.
import { Fragment, memo } from 'react'
import { money } from '../format.js'
import { LOOK, lookOf } from '../seatLook.js'
import Icon from './Icon.jsx'
import Screen from './Screen.jsx'

// 'B12' -> ['B', 12]
const split = (seatNo) => [seatNo.match(/^[A-Z]+/)[0], Number(seatNo.match(/\d+$/)[0])]

// Where the walking aisles go: 10 -> [5, 5], 12 -> [6, 6], 30 -> [10, 10, 10].
// Rows under 10 seats have no aisle. Longer rows get blocks of up to 10 seats,
// equal if the number divides evenly, otherwise at most one seat apart.
// This is only for display: seat numbers and data stay the same.
function blockSizes(columns) {
  if (columns < 10) return [columns]
  let count = Math.max(2, Math.ceil(columns / 10))
  for (let n = count; n <= columns / 5; n++) {
    if (columns % n === 0) { count = n; break }
  }
  return Array.from({ length: count }, (_, i) => Math.floor(columns / count) + (i < columns % count ? 1 : 0))
}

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
  const blocks = blockSizes(columns)
  // The last seat number before each aisle, e.g. [5] for a row of 10
  const aislesAfter = blocks.slice(0, -1).map((_, i) => blocks.slice(0, i + 1).reduce((a, b) => a + b))
  // The row letter, then the seats, with a narrow empty column for each aisle
  const gridTemplateColumns = `1rem ${blocks.map((size) => `repeat(${size}, minmax(24px, 56px))`).join(' var(--aisle) ')}`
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
    <div className="max-w-full overflow-x-auto p-1">
      <div role="group" aria-label="Seats. Use the arrow keys to move." className="w-fit min-w-full pr-3 [--aisle:10px] sm:min-w-0 sm:[--aisle:20px]"
        onKeyDown={moveFocus}
        onClick={(e) => seatFrom(e) && onSelect(seatFrom(e))}
        onFocus={(e) => seatFrom(e) && onSelect(seatFrom(e))}
        onPointerOver={(e) => e.pointerType === 'mouse' && onHover(seatFrom(e) ?? null)}
        onPointerLeave={() => onHover(null)}>
        {rowNames.map((name, i) => {
          const row = rows.get(name)
          const { category, price } = row[0]
          const newCategory = category !== rows.get(rowNames[i - 1])?.[0].category
          return (
            <div key={name}>
              {newCategory && <p className={`mb-2 ${i > 0 ? 'mt-4' : ''}`}><strong>{category}</strong> {money(price)}</p>}
              <div className="mb-1 grid items-center gap-1 sm:mb-1.5 sm:gap-1.5" style={{ gridTemplateColumns }}>
                <span className="font-display text-muted" aria-hidden="true">{name}</span>
                {row.map((seat, n) => (
                  <Fragment key={seat.id}>
                    {aislesAfter.includes(n) && <span aria-hidden="true" />}
                    <Seat seat={seat} selected={seat.seatNo === selected} tabbable={seat.seatNo === tabStop} />
                  </Fragment>
                ))}
              </div>
            </div>
          )
        })}
        {/* Same columns as the seats, so the screen is always centred on them. -mx-3 makes it a little wider. */}
        <div className="mt-3 grid gap-1 sm:gap-1.5" style={{ gridTemplateColumns }}>
          <div className="-mx-3" style={{ gridColumn: '2 / -1' }}><Screen /></div>
        </div>
      </div>
    </div>
  )
}

export function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-2">
      {Object.values(LOOK).map(({ label, colours, icon }) => (
        <li key={label} className="flex items-center gap-3">
          <span className={`grid size-6 place-items-center rounded font-display text-sm font-bold ${colours}`} aria-hidden="true">
            {icon ? <Icon name={icon} className="size-4" /> : 1}
          </span>
          {label}
        </li>
      ))}
    </ul>
  )
}
