import { useState } from 'react'
import { call } from '../api.js'

const EMPTY = { collection: '', notion_db: '', title_field: '_id', exclude: '' }

export default function Tables({ state, run }) {
  const [form, setForm] = useState(EMPTY)
  const [dbs, setDbs] = useState(null) // Notion databases shared with the integration
  const [suggestions, setSuggestions] = useState(null)
  const [busy, setBusy] = useState('')
  const [detectError, setDetectError] = useState('')

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  const autodetect = async () => {
    setBusy('detect')
    setDetectError('')
    try {
      const res = await call('autodetect')
      setDbs(res.databases)
      setSuggestions(res.suggestions)
    } catch (e) {
      setDetectError(e.message)
    }
    setBusy('')
  }

  const save = async (data) => {
    setBusy('save')
    const res = await run('save_table', data)
    setBusy('')
    if (res) setForm(EMPTY)
  }

  const edit = (t) =>
    setForm({
      collection: t.collection,
      notion_db: t.notion_db,
      title_field: t.title_field,
      exclude: (t.exclude || []).join(', '),
    })

  const unlink = (c) => {
    if (window.confirm(`Unlink ${c}? Notion pages stay where they are.`)) run('delete_table', { collection: c })
  }

  const reset = (c) => {
    if (window.confirm(`Forget sync state for ${c}? The next sync rewrites every record (no duplicates).`))
      run('reset_table', { collection: c })
  }

  const unlinked = suggestions?.filter((s) => !s.linked) || []

  return (
    <>
      <section className="card">
        <h3>Linked tables</h3>
        {state.tables.length === 0 && <p className="muted">Nothing linked yet. Use Auto-detect or the form below.</p>}
        {state.tables.map((t) => (
          <div className="item" key={t.collection}>
            <div>
              <b>{t.collection}</b>
              <div className="muted small mono">→ {t.notion_db}</div>
              <div className="muted small">
                title: {t.title_field}
                {t.exclude?.length ? ` · skip: ${t.exclude.join(', ')}` : ''}
              </div>
            </div>
            <div className="actions">
              <button className="link" onClick={() => edit(t)}>Edit</button>
              <button className="link" onClick={() => reset(t.collection)}>Reset</button>
              <button className="link danger" onClick={() => unlink(t.collection)}>Unlink</button>
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <div className="row spread">
          <h3>Auto-detect</h3>
          <button onClick={autodetect} disabled={!state.notion_token_set || !!busy}>
            {busy === 'detect' ? 'Searching…' : 'Auto-detect'}
          </button>
        </div>
        {!state.notion_token_set && <p className="muted small">Save your Notion token first (Connections tab).</p>}
        {detectError && <p className="error-text">{detectError}</p>}
        {suggestions && unlinked.length === 0 && <p className="muted">Every collection is already linked.</p>}
        {unlinked.map((s) => (
          <div className="item" key={s.collection}>
            <div>
              <b>{s.collection}</b>
              <div className="muted small">{s.notion_title ? `→ ${s.notion_title}` : 'no matching Notion database'}</div>
            </div>
            <div className="actions">
              {s.notion_db && (
                <button
                  disabled={!!busy}
                  onClick={() => save({ collection: s.collection, notion_db: s.notion_db, title_field: '_id' })}
                >
                  Link
                </button>
              )}
              <button
                className="link"
                onClick={() => setForm({ ...EMPTY, collection: s.collection, notion_db: s.notion_db || '' })}
              >
                Customise
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>{state.tables.some((t) => t.collection === form.collection) ? 'Edit link' : 'Add link'}</h3>
        <label>Mongo collection</label>
        <select value={form.collection} onChange={set('collection')}>
          <option value="">Choose…</option>
          {state.collections.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>

        <label>Notion database</label>
        {dbs ? (
          <select value={form.notion_db} onChange={set('notion_db')}>
            <option value="">Choose…</option>
            {dbs.map((d) => (
              <option key={d.id} value={d.id}>{d.title}</option>
            ))}
          </select>
        ) : (
          <input placeholder="Database ID or link" value={form.notion_db} onChange={set('notion_db')} />
        )}

        <label>Title field</label>
        <input placeholder="_id" value={form.title_field} onChange={set('title_field')} />
        <p className="muted small">Mongo field shown as the page title. Dot paths work, e.g. entry.orderid.</p>

        <label>Skip fields (optional)</label>
        <input placeholder="e.g. why.parameters, detail" value={form.exclude} onChange={set('exclude')} />

        <div className="row">
          <button disabled={!form.collection || !form.notion_db || !!busy} onClick={() => save(form)}>
            {busy === 'save' ? 'Saving…' : 'Save link'}
          </button>
          <button className="secondary" onClick={() => setForm(EMPTY)}>Clear</button>
        </div>
      </section>
    </>
  )
}
