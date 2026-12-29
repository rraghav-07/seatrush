// The split layout shared by Login and Register: the form on the left, the
// interactive seat figure on the right. On a phone the form comes first.
import VenueFigure from './VenueFigure.jsx'

export default function AuthLayout({ title, intro, children }) {
  return (
    <div className="grid md:min-h-[calc(100svh-4rem)] md:grid-cols-2">
      <title>{`${title} | SeatRush`}</title>
      <div className="mx-auto w-full max-w-md px-4 py-10 md:py-14">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        {intro && <p className="mt-3 text-lg text-muted">{intro}</p>}
        <div className="mt-8">{children}</div>
      </div>
      <section aria-label="Try it: pick a seat" className="on-stage grid place-items-center px-4 py-10">
        <div className="w-full max-w-72 md:max-w-xl"><VenueFigure /></div>
      </section>
    </div>
  )
}
