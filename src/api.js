// Calls the Lambda Function URL. Every request carries Telegram's signed
// initData, which the Lambda verifies (signature + your user ID).
const API_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '')

export const tg = window.Telegram?.WebApp

export function insideTelegram() {
  return Boolean(tg && tg.initData)
}

export async function call(op, body = {}) {
  if (!API_URL) throw new Error('VITE_API_URL is not set for this build.')
  const res = await fetch(`${API_URL}/api/${op}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Init-Data': tg?.initData || '' },
    body: JSON.stringify(body),
  })
  let data = {}
  try {
    data = await res.json()
  } catch {
    /* non-JSON error page */
  }
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`)
  return data
}
