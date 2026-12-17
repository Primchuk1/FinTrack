export const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })
export const calendar = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' })

export class SessionExpired extends Error {}

export async function api<T>(path: string, method = 'GET', body?: object): Promise<T> {
  const response = await fetch('/api/' + path, {
    method,
    ...(body && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  })
  if (response.status === 401) throw new SessionExpired()
  if (response.status === 204) return undefined as T
  if (response.status >= 500) throw new Error('FinTrack is unavailable. Please try again.')
  const result = await response.json()
  if (!response.ok) throw new Error(result.errors?.[0]?.message ?? result.message)
  return result.data
}

export function today() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
