// A dark panel with large round corners, a soft light from above and quiet
// curves, like rows of seats around a stage. Used by login, the home page and Page.
export default function StagePanel({ className = '', children, ...rest }) {
  return (
    <section className={`on-stage house-light relative isolate overflow-hidden rounded-4xl md:rounded-[3rem] ${className}`} {...rest}>
      <svg viewBox="0 0 400 400" preserveAspectRatio="xMidYMin slice" className="absolute inset-0 -z-10 size-full" fill="none" stroke="var(--color-paper)" opacity="0.09" aria-hidden="true">
        {[90, 140, 190, 240, 290, 340, 390].map((r) => <circle key={r} cx="200" cy="-10" r={r} vectorEffect="non-scaling-stroke" />)}
      </svg>
      {children}
    </section>
  )
}
