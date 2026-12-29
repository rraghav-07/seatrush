// The frame for every page except the home page: tab title, heading and width.
// The heading sits in a dark panel. action: a button or link inside that panel.
// small: a lower panel, for pages where people are in a hurry.
// event: puts this event's photo and type in the panel (null while it is loading).
import { photoOf } from '../photos.js'
import EventType from './EventType.jsx'
import StagePanel from './StagePanel.jsx'

export default function Page({ title, intro, small, action, event, children }) {
  return (
    <div className="wrap pt-2 pb-12">
      <title>{`${title} | SeatRush`}</title>
      <StagePanel className={`flex flex-wrap items-end justify-between gap-x-6 gap-y-5 px-6 sm:px-12 ${small ? 'py-6 sm:py-8' : 'py-10 sm:py-14'}`}>
        {event && <img src={photoOf(event)} alt="" className="absolute inset-0 -z-10 size-full object-cover" />}
        <div className={`min-w-0 ${event ? 'on-photo' : ''}`}>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <h1 className={`min-w-0 ${small ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-7xl'}`}>{title}</h1>
            <EventType type={event?.type} />
          </div>
          {intro && <p className="mt-3 max-w-2xl text-lg">{intro}</p>}
        </div>
        {action}
      </StagePanel>
      <div className={`mt-5 ${small ? '' : 'sm:mt-8'}`}>{children}</div>
    </div>
  )
}
