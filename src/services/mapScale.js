export function parseScaleBounds({ minimum: minInput, maximum: maxInput }, layer) {
  const minimum = minInput === '' ? NaN : Number(minInput)
  const maximum = maxInput === '' ? NaN : Number(maxInput)
  if (!Number.isFinite(minimum) || !Number.isFinite(maximum)) {
    return { error: 'Introduce valores numéricos para el mínimo y el máximo.' }
  }
  if (layer === 'wind' && minimum < 0) {
    return { error: 'La velocidad mínima del viento no puede ser negativa.' }
  }
  if (minimum >= maximum) {
    return { error: 'El mínimo debe ser menor que el máximo.' }
  }
  if (!Number.isFinite(maximum - minimum)) {
    return { error: 'La diferencia entre el mínimo y el máximo es demasiado grande.' }
  }
  return { minimum, maximum }
}
