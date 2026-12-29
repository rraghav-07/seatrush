// The frame for every page except the home page: tab title, heading and width.
// The heading sits in a dark panel. action: a button or link inside that panel.
// small: a lower panel, for pages where people are in a hurry.
import StagePanel from './StagePanel.jsx'

export default function Page({ title, intro, small, action, children }) {
  return (
    <div className="wrap pt-2 pb-12">
      <title>{`${title} | SeatRush`}</title>
      <StagePanel className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-5 px-6 sm:px-12 ${small ? 'py-6 sm:py-8' : 'py-10 sm:py-14'}`}>
        <div className="min-w-0">
          <h1 className={small ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-7xl'}>{title}</h1>
          {intro && <p className="mt-3 max-w-2xl text-lg">{intro}</p>}
        </div>
        {action}
      </StagePanel>
      <div className={`mt-5 ${small ? '' : 'sm:mt-8'}`}>{children}</div>
    </div>
  )
}
