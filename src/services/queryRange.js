const DAY_MS = 24 * 60 * 60 * 1000
export const LONG_QUERY_DAYS = 31

export function inclusiveDayCount(startDate, endDate) {
  const parse = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN
    const time = Date.parse(`${value}T00:00:00Z`)
    return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN
  }
  const start = parse(startDate)
  const end = parse(endDate)
  return Number.isFinite(start) && Number.isFinite(end) && end >= start
    ? (end - start) / DAY_MS + 1
    : null
}

export function confirmLongQuery(days, confirm) {
  return days <= LONG_QUERY_DAYS || confirm(
    `La consulta abarca ${days.toLocaleString('es-MX')} días. Puede tardar mucho y consumir bastante memoria en el navegador. ¿Deseas continuar?`,
  )
}

export function numericExtremes(values) {
  if (!values.length) return { minimum: null, maximum: null }
  let minimum = Infinity
  let maximum = -Infinity
  for (const value of values) {
    if (value < minimum) minimum = value
    if (value > maximum) maximum = value
  }
  return { minimum, maximum }
}
