import { config } from './config'

// Load the SDK separately from the workspace shell, without duplicating clients.
async function createClient() {
  const [{ createAuthClient }, { BetterAuthVanillaAdapter }] = await Promise.all([
    import('@neon/auth'),
    import('@neon/auth/vanilla/adapters'),
  ])
  return createAuthClient(config.authURL, {
    adapter: BetterAuthVanillaAdapter({ fetchOptions: { credentials: 'include' } }),
  })
}
let clientPromise: ReturnType<typeof createClient> | undefined
export function getAuthClient() {
  if (!config.ready) throw new Error('Authentication is not configured.')
  clientPromise ??= createClient().catch((error: unknown) => {
    clientPromise = undefined
    throw error
  })
  return clientPromise
}
