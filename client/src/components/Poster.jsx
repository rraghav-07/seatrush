// The picture on top of a ticket, with the date and the event's title on it.
// The photos are free of copyright (CC0): see docs/image-credits.md.
import DateTile from './DateTile.jsx'

// The first words that match an event's title decide its picture.
const PICTURES = [
  [/rock|music|concert|band|sing/i, 'concert'],
  [/comedy|theatre|play|drama|film|movie/i, 'theatre'],
  [/talk|tech|conference|lecture|workshop/i, 'talk'],
]

// Any other title gets one of two general pictures, always the same one.
function pictureFor(title) {
  const match = PICTURES.find(([words]) => words.test(title))
  return match ? match[1] : ['crowd', 'lights'][title.length % 2]
}

// as: the tag of the title, for example "h2" where it is a real heading
export default function Poster({ title, date, as: Title = 'span', className = 'aspect-4/3', titleClass = 'text-4xl' }) {
  return (
    <span className={`relative isolate flex flex-col justify-between bg-stage text-paper ${className}`}>
      {/* No alt text: the picture is decoration, and the title is written on it */}
      <img src={`/posters/${pictureFor(title)}.webp`} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
      <span className="p-5">{date && <DateTile date={date} />}</span>
      <Title className={`poster-title px-6 pt-20 pb-5 font-display leading-tight font-bold wrap-break-word ${titleClass}`}>{title}</Title>
    </span>
  )
}
