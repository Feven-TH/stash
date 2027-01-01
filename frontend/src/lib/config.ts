interface PublicEnvironment {
  VITE_API_URL?: string
  VITE_AUTH_URL?: string
}
function validURL(raw: string | undefined): boolean {
  if (!raw || raw.includes('YOUR_')) return false
  try {
    const u = new URL(raw)
    return (
      ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password && !u.search && !u.hash
    )
  } catch {
    return false
  }
}
export function resolveConfig(environment: PublicEnvironment) {
  const apiURL = environment.VITE_API_URL?.trim().replace(/\/+$/, '') ?? ''
  const authURL = environment.VITE_AUTH_URL?.trim().replace(/\/+$/, '') ?? ''
  let error: string | null = null
  if (!validURL(apiURL))
    error = 'Set VITE_API_URL to the full public Go API URL, including /api/v1.'
  else if (new URL(apiURL).pathname !== '/api/v1')
    error = 'VITE_API_URL must end with /api/v1. The Go API is registered under that prefix.'
  else if (!validURL(authURL))
    error = 'Set VITE_AUTH_URL to the Neon Auth URL for the same branch used by the Go backend.'
  return { apiURL, authURL, ready: error === null, error }
}
export const config = resolveConfig({
  VITE_API_URL: import.meta.env.VITE_API_URL,
  VITE_AUTH_URL: import.meta.env.VITE_AUTH_URL,
})
