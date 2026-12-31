import { createContext, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { getAuthClient } from '../../lib/auth'
import { refetchHealthyQuery } from '../../lib/queryPolicy'
import { config } from '../../lib/config'
import { ApiError, configureTokenGetter } from '../../api/client'
import type { SessionUser } from '../../types'

interface AuthContextValue {
  user: SessionUser | null
  loading: boolean
  error: unknown
  expired: boolean
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}
const AuthContext = createContext<AuthContextValue | null>(null)
let authVersion = 0
function clearTokens() {
  authVersion++
  tokenCache = null
  tokenRequest = null
}
let tokenCache: { token: string; until: number } | null = null
let tokenRequest: Promise<string> | null = null
configureTokenGetter(async (refresh) => {
  if (refresh) tokenCache = null
  if (tokenCache && tokenCache.until > Date.now()) return tokenCache.token
  if (tokenRequest) return tokenRequest
  const version = authVersion
  const task = (async () => {
    const authClient = await getAuthClient()
    const { data, error } = await authClient.getSession()
    if (error) throw new Error(error.message || 'Unable to check your session.')
    if (!data?.user) {
      window.dispatchEvent(new Event('stash:session-expired'))
      throw new ApiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    }
    const response = await authClient.token()
    if (response.error) {
      window.dispatchEvent(new Event('stash:session-expired'))
      throw new ApiError(401, 'unauthorized', response.error.message || 'Please sign in again.')
    }
    const token = response.data?.token
    if (!token) {
      window.dispatchEvent(new Event('stash:session-expired'))
      throw new ApiError(401, 'unauthorized', 'Please sign in again to continue.')
    }
    if (version !== authVersion)
      throw new ApiError(401, 'session_changed', 'Your session changed. Please try again.')
    tokenCache = { token, until: Date.now() + 20000 }
    return token
  })()
    .catch((error: unknown) => {
      const status =
        typeof error === 'object' && error !== null && 'status' in error ? error.status : undefined
      const changed = error instanceof ApiError && error.code === 'session_changed'
      if (status === 401 && !changed) {
        window.dispatchEvent(new Event('stash:session-expired'))
        throw new ApiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
      }
      throw error
    })
    .finally(() => {
      if (tokenRequest === task) tokenRequest = null
    })
  tokenRequest = task
  return task
})
export function AuthProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [expired, setExpired] = useState(false)
  const session = useQuery({
    queryKey: ['session'],
    queryFn: async () => {
      const authClient = await getAuthClient()
      const result = await authClient.getSession()
      if (result.error) throw new Error(result.error.message || 'Unable to check your session.')
      return result.data
    },
    enabled: config.ready && !expired,
    staleTime: 60000,
    retry: false,
    refetchOnWindowFocus: refetchHealthyQuery,
    refetchOnReconnect: refetchHealthyQuery,
  })
  useEffect(() => {
    const expire = () => {
      clearTokens()
      setExpired(true)
      client.clear()
    }
    window.addEventListener('stash:session-expired', expire)
    return () => window.removeEventListener('stash:session-expired', expire)
  }, [client])
  const refresh = async () => {
    clearTokens()
    setExpired(false)
    await client.invalidateQueries({ queryKey: ['session'] })
  }
  const signOut = async () => {
    const authClient = await getAuthClient()
    const result = await authClient.signOut()
    if (result.error) throw new Error(result.error.message || 'Sign out failed. Please try again.')
    clearTokens()
    client.clear()
    setExpired(true)
  }
  const user =
    !expired && session.data?.user
      ? { id: session.data.user.id, name: session.data.user.name, email: session.data.user.email }
      : null
  return (
    <AuthContext.Provider
      value={{
        user,
        loading: config.ready && !expired && session.isPending,
        error: session.error,
        expired,
        refresh,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('AuthProvider is missing')
  return value
}
