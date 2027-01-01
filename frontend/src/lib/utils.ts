export function domain(raw: string) {
  try {
    return new URL(raw).hostname.replace(/^www\./, '')
  } catch {
    return 'Saved link'
  }
}
export function safeURL(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined
  try {
    const u = new URL(raw)
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password
      ? u.href
      : undefined
  } catch {
    return undefined
  }
}
export function pastel(raw: string) {
  return ['#B8A38C', '#A3C5C8', '#A6BDD7', '#D1ADC5', '#B2C6A9'][
    Array.from(raw).reduce((n, ch) => n + ch.charCodeAt(0), 0) % 5
  ]
}
export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}
export function relativeDate(raw: string) {
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) return ''
  const days = Math.max(0, Math.floor((Date.now() - date.getTime()) / 86400000))
  if (!days) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date)
}
