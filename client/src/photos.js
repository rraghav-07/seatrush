// Which photo an event shows. An organiser can upload one. If not, one of our own
// photos is picked. They are free of copyright (CC0): see docs/image-credits.md.

// The words in an event's type decide which photos fit it. If none match, its title does.
const FITTING = [
  [/\b(rock|music|concert|band|sing|festival|dj)/i, ['concert', 'crowd', 'lights']],
  [/\b(comedy|stand.?up|theatre|play|drama|film|movie|cinema)/i, ['theatre']],
  [/\b(talk|tech|conference|lecture|workshop)/i, ['talk']],
]
const ALL = ['concert', 'crowd', 'lights', 'theatre', 'talk']

function fittingPhotos(type, title) {
  const find = (words) => FITTING.find(([pattern]) => pattern.test(words))?.[1]
  const names = find(type) ?? find(title) ?? ALL
  return names.map((name) => `/posters/${name}.webp`)
}

// For a new event without an upload. The choice is saved with the event, so it never changes.
export function randomPhoto(type, title) {
  const photos = fittingPhotos(type, title)
  return photos[Math.floor(Math.random() * photos.length)]
}

// The photo to show. An event saved without one always gets the same fitting photo.
export function photoOf({ photo, type = '', title }) {
  const photos = fittingPhotos(type, title)
  return photo ?? photos[title.length % photos.length]
}

// Makes an uploaded picture small enough to save with the event, as JPEG text.
// Fails if the browser cannot read the file as a picture.
const LONGEST_SIDE = 1200 // pixels
const MAX_LENGTH = 1_000_000 // characters, the same limit as the server
export async function shrinkPhoto(file) {
  const picture = await createImageBitmap(file)
  const scale = Math.min(1, LONGEST_SIDE / Math.max(picture.width, picture.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(picture.width * scale))
  canvas.height = Math.max(1, Math.round(picture.height * scale))
  const pen = canvas.getContext('2d')
  pen.fillStyle = 'white' // behind see-through pictures, because JPEG has no transparency
  pen.fillRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(picture, 0, 0, canvas.width, canvas.height)
  const good = canvas.toDataURL('image/jpeg', 0.8)
  return good.length <= MAX_LENGTH ? good : canvas.toDataURL('image/jpeg', 0.4)
}
