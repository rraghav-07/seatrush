// The photo on top of a ticket, with the event's date, type and title on it.
import { photoOf } from '../photos.js'
import DateTile from './DateTile.jsx'
import EventType from './EventType.jsx'

// as: the tag of the title, for example "h2" where it is a real heading
export default function Poster({ event, as: Title = 'span', className = 'aspect-4/3', titleClass = 'text-4xl' }) {
  return (
    <span className={`relative isolate flex flex-col justify-between bg-stage text-paper ${className}`}>
      {/* No alt text: the photo is decoration, and the title is written on it */}
      <img src={photoOf(event)} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
      <span className="flex items-start justify-between gap-3 p-5">
        {event.startsAt && <DateTile date={event.startsAt} />}
        <EventType type={event.type} />
      </span>
      <Title className={`poster-title px-6 pt-20 pb-5 font-display leading-tight font-bold wrap-break-word ${titleClass}`}>{event.title}</Title>
    </span>
  )
}
