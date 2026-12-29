// Small line icons. They are decoration: the words beside them carry the meaning.
const PATHS = {
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  cross: 'M6 6l12 12M18 6 6 18',
  tick: 'M5 12.5l4.5 4.5L19 7.5',
  down: 'M12 4v15M6 13l6 6 6-6',
  alert: 'M12 8v5M12 16.5v.5M12 3 2.5 20h19L12 3Z',
}

// Extra props (x, y, width…) let the home page figure place an icon inside its drawing.
export default function Icon({ name, className = 'size-5', ...rest }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor"
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      <path d={PATHS[name]} />
    </svg>
  )
}
