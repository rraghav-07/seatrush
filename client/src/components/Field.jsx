// A labelled text input with its error message. Extra props go to the <input>.
import Icon from './Icon.jsx'

export default function Field({ id, label, error, hint, ...inputProps }) {
  return (
    <div>
      <label htmlFor={id} className="font-semibold">{label}</label>
      {hint && <p id={`${id}-hint`} className="text-sm text-muted">{hint}</p>}
      <input id={id} name={id} aria-invalid={Boolean(error)}
        aria-describedby={`${hint ? `${id}-hint` : ''} ${error ? `${id}-error` : ''}`.trim() || undefined}
        className={`mt-1 block min-h-12 w-full rounded-lg border bg-card px-3 ${error ? 'border-2 border-error' : 'border-control'}`}
        {...inputProps} />
      {error && <p id={`${id}-error`} className="mt-1 flex items-center gap-1 text-error"><Icon name="alert" className="size-4" />{error}</p>}
    </div>
  )
}
