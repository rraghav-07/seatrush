// The frame for every page except the home page: tab title, heading and width.
// wide: the soft style for list pages. The heading sits in a dark panel, and the
// page uses the full width of the screen. action: a button inside that panel.
import StagePanel from './StagePanel.jsx'

export default function Page({ title, intro, narrow, wide, action, children }) {
  const heading = (
    <div>
      <title>{`${title} | SeatRush`}</title>
      <h1 className={wide ? 'text-5xl sm:text-7xl' : 'text-4xl sm:text-5xl'}>{title}</h1>
      {intro && <p className={`mt-3 max-w-2xl text-lg ${wide ? '' : 'text-muted'}`}>{intro}</p>}
    </div>
  )
  if (wide) {
    return (
      <div className="soft wrap pt-2 pb-12">
        <StagePanel className="flex flex-wrap items-end justify-between gap-6 px-6 py-10 sm:px-12 sm:py-14">{heading}{action}</StagePanel>
        <div className="mt-6 sm:mt-8">{children}</div>
      </div>
    )
  }
  return (
    <div className={`mx-auto w-full px-4 py-8 sm:py-12 ${narrow ? 'max-w-lg' : 'max-w-5xl'}`}>
      {heading}
      <div className="mt-8">{children}</div>
    </div>
  )
}
