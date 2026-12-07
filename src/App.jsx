import { useCallback, useEffect, useState } from 'react'
import { call, insideTelegram, tg } from './api.js'
import Connections from './tabs/Connections.jsx'
import Tables from './tabs/Tables.jsx'
import Sync from './tabs/Sync.jsx'

const TABS = [
  { id: 'connections', label: 'Connections' },
  { id: 'tables', label: 'Tables' },
  { id: 'sync', label: 'Sync' },
]

export default function App() {
  const [tab, setTab] = useState('connections')
  const [state, setState] = useState(null)
  const [error, setError] = useState('')
  const [toast, setToast] = useState(null)

  const refresh = useCallback(async () => {
    try {
      setState(await call('state'))
      setError('')
    } catch (e) {
      setError(e.message)
    }
  }, [])

  // Shared runner for buttons: shows the result as a toast and refreshes state.
  const run = useCallback(
    async (op, body) => {
      try {
        const res = await call(op, body)
        if (res.message) setToast({ ok: true, text: res.message })
        tg?.HapticFeedback?.notificationOccurred('success')
        await refresh()
        return res
      } catch (e) {
        setToast({ ok: false, text: e.message })
        tg?.HapticFeedback?.notificationOccurred('error')
        return null
      }
    },
    [refresh],
  )

  useEffect(() => {
    tg?.ready()
    tg?.expand()
    if (insideTelegram()) refresh()
  }, [refresh])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 5000)
    return () => clearTimeout(t)
  }, [toast])

  if (!insideTelegram()) {
    return (
      <div className="page center">
        <h2>Trading Sync</h2>
        <p className="muted">Open this page from your Telegram bot's Settings button.</p>
      </div>
    )
  }

  return (
    <div className="page">
      <nav className="tabs">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>

      {error && <div className="banner error">{error}</div>}
      {!state && !error && <p className="muted center">Loading…</p>}

      {state && tab === 'connections' && <Connections state={state} run={run} />}
      {state && tab === 'tables' && <Tables state={state} run={run} />}
      {state && tab === 'sync' && <Sync state={state} run={run} refresh={refresh} />}

      {toast && <div className={`toast ${toast.ok ? 'ok' : 'error'}`}>{toast.text}</div>}
    </div>
  )
}
