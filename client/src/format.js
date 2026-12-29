// Turns raw values into text for people.
const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })
const dateTime = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })

export const money = (amount) => rupees.format(amount)
export const when = (isoDate) => dateTime.format(new Date(isoDate))
