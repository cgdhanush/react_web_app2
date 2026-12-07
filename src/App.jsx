import { useCallback, useEffect, useState } from 'react'
import { call, insideTelegram, tg } from './api.js'
import Connections from './tabs/Connections.jsx'
import Tables from './tabs/Tables.jsx'
import Sync from './tabs/Sync.jsx'
import ErrorBoundary from './ErrorBoundary.jsx'

// Fill in anything the API left out, so an older or partial response can't crash a tab.
const normalize = (s) => ({
  ...s,
  sources: s.sources || {},
  tables: s.tables || [],
  status: s.status || [],
})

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
      setState(normalize(await call('state')))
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
    if (!toast || !toast.ok) return // errors stay until tapped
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

      {state && (
        <ErrorBoundary key={tab}>
          {tab === 'connections' && <Connections state={state} run={run} />}
          {tab === 'tables' && <Tables state={state} run={run} />}
          {tab === 'sync' && <Sync state={state} run={run} refresh={refresh} />}
        </ErrorBoundary>
      )}

      {toast && (
        <div className={`toast ${toast.ok ? 'ok' : 'error'}`} onClick={() => setToast(null)}>
          {toast.text}
          {!toast.ok && <div className="small">Tap to dismiss</div>}
        </div>
      )}
    </div>
  )
}
