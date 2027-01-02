// A small message on every page while a request is slow. "May be", because a slow
// connection looks the same. api.js counts the slow requests.
import { useSyncExternalStore } from 'react'
import * as api from '../api.js'

// h-0: it takes no space, so the page never moves. It starts below the top bar and sticks to the
// top while scrolling. Not at the bottom: on a phone, the Hold and Pay buttons of the seat map are there.
// belowBar: the landing page's bar sticks to the top too, so the message stays below it.
export default function WakingNotice({ belowBar }) {
  const slow = useSyncExternalStore(api.onSlowChange, api.isSlow)
  return (
    // role="status" is always there, even when empty. Only then is new text read out by screen readers.
    <div role="status" className={`pointer-events-none sticky z-10 h-0 ${belowBar ? 'top-18' : 'top-2'}`}>
      {slow && <p className="card mx-auto w-fit max-w-[calc(100%-1.5rem)] px-5 py-2.5 text-center">The free server may be waking up. This can take about a minute.</p>}
    </div>
  )
}
