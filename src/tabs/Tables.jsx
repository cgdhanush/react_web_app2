import { useState } from 'react'
import { call } from '../api.js'

const EMPTY = { database: '', collection: '', notion_db: '', title_field: '_id', exclude: '' }

export default function Tables({ state, run }) {
  const [form, setForm] = useState(EMPTY)
  const [dbs, setDbs] = useState(null) // Notion databases shared with the integration
  const [suggestions, setSuggestions] = useState(null)
  const [busy, setBusy] = useState('')
  const [detectError, setDetectError] = useState('')

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  // Changing the database clears the collection, since it belongs to the old one.
  const setDatabase = (e) => setForm({ ...form, database: e.target.value, collection: '' })
  const collections = state.sources[form.database] || []
  const formKey = form.database && form.collection ? `${form.database}.${form.collection}` : ''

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
      database: t.database,
      collection: t.collection,
      notion_db: t.notion_db,
      title_field: t.title_field,
      exclude: (t.exclude || []).join(', '),
    })

  const unlink = (key) => {
    if (window.confirm(`Unlink ${key}? Notion pages stay where they are.`)) run('delete_table', { key })
  }

  const reset = (key) => {
    if (window.confirm(`Forget sync state for ${key}? The next sync rewrites every record (no duplicates).`))
      run('reset_table', { key })
  }

  // Use live links, so a suggestion disappears as soon as it is linked.
  const linkedKeys = new Set(state.tables.map((t) => t.key))
  const unlinked = suggestions?.filter((s) => !linkedKeys.has(s.key)) || []

  return (
    <>
      <section className="card">
        <h3>Linked tables</h3>
        {state.tables.length === 0 && <p className="muted">Nothing linked yet. Use Auto-detect or the form below.</p>}
        {state.tables.map((t) => (
          <div className="item" key={t.key}>
            <div>
              <b>{t.collection}</b> <span className="muted small">in {t.database}</span>
              <div className="muted small mono">→ {t.notion_db}</div>
              <div className="muted small">
                title: {t.title_field}
                {t.exclude?.length ? ` · skip: ${t.exclude.join(', ')}` : ''}
              </div>
            </div>
            <div className="actions">
              <button className="link" onClick={() => edit(t)}>Edit</button>
              <button className="link" onClick={() => reset(t.key)}>Reset</button>
              <button className="link danger" onClick={() => unlink(t.key)}>Unlink</button>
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
          <div className="item" key={s.key}>
            <div>
              <b>{s.collection}</b> <span className="muted small">in {s.database}</span>
              <div className="muted small">{s.notion_title ? `→ ${s.notion_title}` : 'no matching Notion database'}</div>
            </div>
            <div className="actions">
              {s.notion_db && (
                <button
                  disabled={!!busy}
                  onClick={() =>
                    save({ database: s.database, collection: s.collection, notion_db: s.notion_db, title_field: '_id' })
                  }
                >
                  Link
                </button>
              )}
              <button
                className="link"
                onClick={() =>
                  setForm({ ...EMPTY, database: s.database, collection: s.collection, notion_db: s.notion_db || '' })
                }
              >
                Customise
              </button>
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <h3>{state.tables.some((t) => t.key === formKey) ? 'Edit link' : 'Add link'}</h3>
        <label>Mongo database</label>
        <select value={form.database} onChange={setDatabase}>
          <option value="">Choose…</option>
          {Object.keys(state.sources).map((d) => (
            <option key={d} value={d}>{d}</option>
          ))}
        </select>

        <label>Collection</label>
        <select value={form.collection} onChange={set('collection')} disabled={!form.database}>
          <option value="">{form.database ? 'Choose…' : 'Pick a database first'}</option>
          {collections.map((c) => (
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
          <button disabled={!form.database || !form.collection || !form.notion_db || !!busy} onClick={() => save(form)}>
            {busy === 'save' ? 'Saving…' : 'Save link'}
          </button>
          <button className="secondary" onClick={() => setForm(EMPTY)}>Clear</button>
        </div>
      </section>
    </>
  )
}
