// The frame for every page except the home page: tab title, heading and width.
export default function Page({ title, intro, narrow, children }) {
  return (
    <div className={`mx-auto w-full px-4 py-8 sm:py-12 ${narrow ? 'max-w-lg' : 'max-w-5xl'}`}>
      <title>{`${title} | SeatRush`}</title>
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      {intro && <p className="mt-3 max-w-2xl text-lg text-muted">{intro}</p>}
      <div className="mt-8">{children}</div>
    </div>
  )
}
