// The curved screen at the front of the seat map, with "Screen this way" under it.
// It fills the width it is given: SeatMap.jsx places it over the seat columns.
import Icon from './Icon.jsx'

export default function Screen() {
  return (
    <div className="relative" data-screen>
      {/* preserveAspectRatio="none" lets the drawing stretch to any row length at the same height */}
      <svg viewBox="0 0 400 100" preserveAspectRatio="none" className="block h-24 w-full sm:h-28" aria-hidden="true">
        <defs>
          <linearGradient id="screen-glow" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--color-control)" stopOpacity="0.55" />
            <stop offset="1" stopColor="var(--color-control)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* light falling from the screen's lower edge towards row A */}
        <path d="M4 42 Q200 18 396 42 L372 100 H28 Z" fill="url(#screen-glow)" />
        {/* the panel: its far (top) edge is shorter, which gives the perspective */}
        <path d="M34 16 Q200 -8 366 16 L396 40 Q200 16 4 40 Z" fill="var(--color-stage)" />
        {/* the thin front edge */}
        <path d="M4 40 Q200 16 396 40 V45 Q200 21 4 45 Z" fill="var(--color-control)" />
      </svg>
      <p className="absolute inset-x-0 bottom-3 flex items-center justify-center gap-2 text-center text-sm font-semibold sm:bottom-4 sm:text-base">
        <Icon name="up" className="size-4" />
        Screen this way
      </p>
    </div>
  )
}
