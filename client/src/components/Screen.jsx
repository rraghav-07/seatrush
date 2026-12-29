// The curved screen below the last row of seats, with "Screen this way" above it.
// It fills the width it is given: SeatMap.jsx places it under the seat columns.
import Icon from './Icon.jsx'

export default function Screen() {
  return (
    <div data-screen>
      <p className="flex items-center justify-center gap-2 pt-3 text-center text-sm font-semibold sm:text-base">
        <Icon name="down" className="size-4" />
        Screen this way
      </p>
      {/* preserveAspectRatio="none" lets the drawing stretch to any row length at the same height */}
      <svg viewBox="0 36 400 64" preserveAspectRatio="none" className="mt-1 block h-16 w-full sm:h-18" aria-hidden="true">
        <defs>
          <linearGradient id="screen-shadow" x1="0" y1="1" x2="0" y2="0">
            <stop offset="0" stopColor="var(--color-stage)" stopOpacity="0.4" />
            <stop offset="1" stopColor="var(--color-stage)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {/* soft shadow, fading upwards from the screen and ending just below the text */}
        <path d="M34 58 Q200 82 366 58 L374 36 H26 Z" fill="url(#screen-shadow)" />
        {/* the panel: the edge facing the seats is shorter, which gives the perspective */}
        <path d="M34 57 Q200 81 366 57 L396 79 Q200 103 4 79 Z" fill="var(--color-screen)" />
        {/* the thin front edge */}
        <path d="M4 79 Q200 103 396 79 V85 Q200 109 4 85 Z" fill="var(--color-screen-edge)" />
      </svg>
    </div>
  )
}
