import { useEffect, useState } from 'react'

function fmtTime(iso) {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: false })
}

export default function Sync({ state, run, refresh }) {
  const [busy, setBusy] = useState('')

  // While a sync runs, poll every 5s so counts and the last run update.
  useEffect(() => {
    if (!state.running) return
    const t = setInterval(refresh, 5000)
    return () => clearInterval(t)
  }, [state.running, refresh])

  const sync = async (collections) => {
    setBusy(collections ? collections[0] : 'all')
    await run('sync', collections ? { links: collections } : {})
    setBusy('')
  }

  const last = state.last_run
  const disabled = state.running || !!busy || state.tables.length === 0

  return (
    <>
      <section className="card">
        <div className="row spread">
          <h3>Sync</h3>
          {state.running && <span className="pill warn">running…</span>}
        </div>
        <button className="big" onClick={() => sync(null)} disabled={disabled}>
          {busy === 'all' ? 'Starting…' : 'Sync all'}
        </button>
        <p className="muted small">Notion allows ~3 writes/second. Unchanged records are skipped, so repeat syncs are quick.</p>
      </section>

      <section className="card">
        <h3>Status</h3>
        {state.status.length === 0 && <p className="muted">No tables linked.</p>}
        {state.status.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Collection</th>
                <th>Mongo</th>
                <th>Notion</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {state.status.map((r) => (
                <tr key={r.key}>
                  <td>
                    {r.collection}
                    <div className="muted small">{r.database}</div>
                  </td>
                  <td>{r.mongo}</td>
                  <td className={r.synced < r.mongo ? 'warn-text' : ''}>{r.synced}</td>
                  <td>
                    <button className="link" disabled={disabled} onClick={() => sync([r.key])}>
                      {busy === r.key ? '…' : 'Sync'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <button className="secondary" onClick={refresh}>Refresh</button>
      </section>

      <section className="card">
        <h3>Last run</h3>
        {!last && <p className="muted">No sync has run yet.</p>}
        {last && (
          <>
            <p className="small">
              {fmtTime(last.finished)} IST · {last.elapsed_s}s · {last.rounds} round{last.rounds > 1 ? 's' : ''} ·{' '}
              {last.source}
            </p>
            {last.fatal && <p className="error-text">{last.fatal}</p>}
            {Object.entries(last.tables || {}).map(([link, st]) => (
              <div className="item" key={link}>
                <div>
                  <b>{link}</b>
                  <div className="small">
                    {st.created || 0} created · {st.updated || 0} updated · {st.unchanged || 0} unchanged
                    {st.failed ? ` · ${st.failed} failed` : ''}
                    {st.columns_added ? ` · ${st.columns_added} new columns` : ''}
                  </div>
                  {st.error && <div className="error-text small">{st.error}</div>}
                  {(st.errors || []).map((e, i) => (
                    <div className="error-text small" key={i}>{e}</div>
                  ))}
                </div>
              </div>
            ))}
          </>
        )}
      </section>
    </>
  )
}
