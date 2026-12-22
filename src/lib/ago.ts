const plural = (n: number, one: string, many: string) => `hace ${n} ${n === 1 ? one : many}`

/** Cuánto pasó desde `at`: «recién», «hace 5 minutos», «hace 3 días»; más de un mes, la fecha */
export function ago(at: number, now = Date.now()): string {
  const minutes = Math.floor((now - at) / 60_000)
  if (minutes < 1) return 'recién'
  if (minutes < 60) return plural(minutes, 'minuto', 'minutos')
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return plural(hours, 'hora', 'horas')
  const days = Math.floor(hours / 24)
  if (days <= 30) return plural(days, 'día', 'días')
  return `el ${new Date(at).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', year: 'numeric' })}`
}
