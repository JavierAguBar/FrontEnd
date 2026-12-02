const COLOR_STOPS = [
  [41, 16, 74],
  [29, 61, 143],
  [40, 104, 196],
  [66, 183, 232],
  [131, 213, 194],
  [127, 196, 90],
  [232, 230, 74],
  [247, 165, 56],
  [163, 19, 53],
]

export const TEMPERATURE_BAND_COUNT = 17
export const TEMPERATURE_RASTER_SIZE = 300

export const TEMPERATURE_COLORS = Array.from({ length: TEMPERATURE_BAND_COUNT }, (_, index) => {
  const position = index * (COLOR_STOPS.length - 1) / (TEMPERATURE_BAND_COUNT - 1)
  const lower = Math.floor(position)
  const upper = Math.min(lower + 1, COLOR_STOPS.length - 1)
  const fraction = position - lower
  return COLOR_STOPS[lower].map((channel, i) =>
    Math.round(channel + (COLOR_STOPS[upper][i] - channel) * fraction),
  )
})

export function temperatureColor(value) {
  const index = Math.min(TEMPERATURE_COLORS.length - 1, Math.max(0, Math.floor(value * TEMPERATURE_COLORS.length)))
  return TEMPERATURE_COLORS[index]
}

export const TEMPERATURE_LEGEND = `linear-gradient(90deg, ${TEMPERATURE_COLORS.map((color, index) =>
  `rgb(${color.join(', ')}) ${index * 100 / TEMPERATURE_BAND_COUNT}% ${(index + 1) * 100 / TEMPERATURE_BAND_COUNT}%`,
).join(', ')})`
