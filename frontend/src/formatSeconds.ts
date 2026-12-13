export function formatSeconds(value: number | null) {
  return value === null ? '—' : `${value.toFixed(1)}s`
}
