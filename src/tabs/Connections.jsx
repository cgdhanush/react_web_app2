import { useState } from 'react'

export default function Connections({ state, run }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState('')

  const go = async (key, op, body) => {
    setBusy(key)
    const res = await run(op, body)
    setBusy('')
    return res
  }

  const saveToken = async () => {
    if (await go('save', 'set_notion_token', { token })) setToken('')
  }

  return (
    <>
      <section className="card">
        <h3>MongoDB</h3>
        <p>
          Cluster
          <span className={`pill ${state.mongo_error ? 'bad' : 'good'}`}>
            {state.mongo_error ? 'error' : `${Object.keys(state.sources).length} databases`}
          </span>
        </p>
        {state.mongo_error && <p className="error-text">{state.mongo_error}</p>}
        <p className="muted small">
          The connection string lives in the Lambda's MONGO_URI setting. Bot settings are kept in the{' '}
          <code>{state.config_db}</code> database.
        </p>
        <button onClick={() => go('mongo', 'test_mongo')} disabled={!!busy}>
          {busy === 'mongo' ? 'Testing…' : 'Test connection'}
        </button>
      </section>

      <section className="card">
        <h3>Notion</h3>
        <p>
          Integration token
          <span className={`pill ${state.notion_token_set ? 'good' : 'bad'}`}>
            {state.notion_token_set ? 'saved (encrypted)' : 'not set'}
          </span>
        </p>
        <input
          type="password"
          autoComplete="off"
          placeholder={state.notion_token_set ? 'Paste a new token to replace it' : 'ntn_… or secret_…'}
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <div className="row">
          <button onClick={saveToken} disabled={!token.trim() || !!busy}>
            {busy === 'save' ? 'Checking…' : 'Save token'}
          </button>
          <button
            className="secondary"
            onClick={() => go('notion', 'test_notion')}
            disabled={!state.notion_token_set || !!busy}
          >
            {busy === 'notion' ? 'Testing…' : 'Test'}
          </button>
        </div>
        <p className="muted small">The token is checked with Notion, then stored encrypted in _sync_config.</p>
      </section>
    </>
  )
}
