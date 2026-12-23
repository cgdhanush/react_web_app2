import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const API_URL = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

const tg = window.Telegram?.WebApp;

if (tg) {
  tg.ready();
  tg.expand();

  try {
    tg.setHeaderColor("#101827");
    tg.setBackgroundColor("#101827");
  } catch (_) {}
}

function getTelegramInitData() {
  return tg?.initData || "";
}

async function api(path, options = {}) {
  if (!API_URL) {
    throw new Error("VITE_API_URL is not configured.");
  }

  const initData = getTelegramInitData();

  const headers = {
    "Content-Type": "application/json",
    ...(initData ? { "X-Telegram-Init-Data": initData } : {}),
    ...options.headers
  };

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers
  });

  const text = await response.text();

  let data = {};

  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }

  if (!response.ok) {
    throw new Error(
      data.detail ||
      data.error ||
      data.message ||
      `Request failed (${response.status})`
    );
  }

  // The API wraps results as { ok, data }.
  return data.data ?? data;
}

function getArray(data, ...keys) {
  if (Array.isArray(data)) return data;

  for (const key of keys) {
    if (Array.isArray(data?.[key])) return data[key];
  }

  return [];
}

function getId(item) {
  return item?.id || item?.connection_id || item?.destination_id || "";
}

function App() {
  const [activeTab, setActiveTab] = useState("overview");

  const [dashboard, setDashboard] = useState({});
  const [connections, setConnections] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [jobs, setJobs] = useState([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const [showConnectionForm, setShowConnectionForm] = useState(false);
  const [showDestinationForm, setShowDestinationForm] = useState(false);
  const [showMappingForm, setShowMappingForm] = useState(false);

  const [connectionForm, setConnectionForm] = useState({
    name: "",
    database_url: ""
  });

  const [destinationForm, setDestinationForm] = useState({
    name: "",
    notion_token: "",
    database_id: ""
  });

  const [mappingForm, setMappingForm] = useState({
    name: "",
    connection_id: "",
    destination_id: "",
    source_schema: "public",
    source_object: "",
    primary_key: "id",
    external_id_property: "Neon Record ID",
    field_mapping: "{}"
  });

  const [objects, setObjects] = useState([]);
  const [columns, setColumns] = useState([]);
  const [discoveringObjects, setDiscoveringObjects] = useState(false);
  const [discoveringColumns, setDiscoveringColumns] = useState(false);

  const [selectedJob, setSelectedJob] = useState(null);

  // null means this user is not an admin, so the Users tab stays hidden.
  const [users, setUsers] = useState(null);
  const [userForm, setUserForm] = useState({ telegram_id: "", role: "viewer" });

  const user = tg?.initDataUnsafe?.user;

  const displayName = useMemo(() => {
    if (!user) return "Telegram user";
    return [user.first_name, user.last_name].filter(Boolean).join(" ");
  }, [user]);

  const loadData = useCallback(async () => {
    setError("");

    api("/api/users")
      .then((data) => setUsers(data.users))
      .catch(() => setUsers(null));

    try {
      const results = await Promise.allSettled([
        api("/api/dashboard"),
        api("/api/connections"),
        api("/api/destinations"),
        api("/api/mappings"),
        api("/api/jobs")
      ]);

      const [dash, conn, dest, maps, jobList] = results;

      if (dash.status === "fulfilled") {
        setDashboard(dash.value || {});
      }

      if (conn.status === "fulfilled") {
        setConnections(getArray(conn.value, "connections", "items"));
      }

      if (dest.status === "fulfilled") {
        setDestinations(getArray(dest.value, "destinations", "items"));
      }

      if (maps.status === "fulfilled") {
        setMappings(getArray(maps.value, "mappings", "items"));
      }

      if (jobList.status === "fulfilled") {
        setJobs(getArray(jobList.value, "jobs", "items"));
      }

      const failed = results.find((result) => result.status === "rejected");

      if (failed) {
        throw failed.reason;
      }
    } catch (err) {
      setError(err.message || "Unable to load application data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const timer = setInterval(() => {
      api("/api/jobs")
        .then((data) => setJobs(getArray(data, "jobs", "items")))
        .catch(() => {});
    }, 10000);

    return () => clearInterval(timer);
  }, []);

  function notify(message) {
    setNotice(message);

    if (tg?.HapticFeedback) {
      tg.HapticFeedback.notificationOccurred("success");
    }

    setTimeout(() => setNotice(""), 3500);
  }

  function handleError(err) {
    setError(err.message || "Something went wrong.");

    if (tg?.HapticFeedback) {
      tg.HapticFeedback.notificationOccurred("error");
    }
  }

  async function submitConnection(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api("/api/connections", {
        method: "POST",
        body: JSON.stringify(connectionForm)
      });

      setConnectionForm({ name: "", database_url: "" });
      setShowConnectionForm(false);

      await loadData();
      notify("Neon connection added.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function submitDestination(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      await api("/api/destinations", {
        method: "POST",
        body: JSON.stringify({
          name: destinationForm.name,
          token: destinationForm.notion_token,
          database_id: destinationForm.database_id
        })
      });

      setDestinationForm({
        name: "",
        notion_token: "",
        database_id: ""
      });

      setShowDestinationForm(false);

      await loadData();
      notify("Notion destination added.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function discoverObjects() {
    if (!mappingForm.connection_id) {
      setError("Select a Neon connection first.");
      return;
    }

    setDiscoveringObjects(true);
    setError("");

    try {
      const data = await api(
        `/api/connections/${encodeURIComponent(mappingForm.connection_id)}/objects`
      );

      const list = getArray(data, "objects", "tables", "items");

      setObjects(list);
      setColumns([]);
      notify(`Found ${list.length} database objects.`);
    } catch (err) {
      handleError(err);
    } finally {
      setDiscoveringObjects(false);
    }
  }

  async function discoverColumns(objectName, schema = mappingForm.source_schema) {
    if (!mappingForm.connection_id || !objectName) return;

    setDiscoveringColumns(true);
    setError("");

    try {
      const params = new URLSearchParams({
        schema,
        object: objectName
      });

      const data = await api(
        `/api/connections/${encodeURIComponent(mappingForm.connection_id)}/columns?${params}`
      );

      const list = getArray(data, "columns", "items");

      setColumns(list);

      if (list.length && !list.some((column) => {
        const name = typeof column === "string" ? column : column.column_name;
        return name === mappingForm.primary_key;
      })) {
        const first = typeof list[0] === "string" ? list[0] : list[0].column_name;

        setMappingForm((old) => ({
          ...old,
          primary_key: first || old.primary_key
        }));
      }
    } catch (err) {
      handleError(err);
    } finally {
      setDiscoveringColumns(false);
    }
  }

  async function submitMapping(event) {
    event.preventDefault();
    setBusy(true);
    setError("");

    try {
      let fieldMapping;

      try {
        fieldMapping = JSON.parse(mappingForm.field_mapping || "{}");
      } catch {
        throw new Error("Field mapping must contain valid JSON.");
      }

      const payload = {
        name: mappingForm.name,
        connection_id: mappingForm.connection_id,
        destination_id: mappingForm.destination_id,
        source_schema: mappingForm.source_schema,
        source_object: mappingForm.source_object,
        primary_key_column: mappingForm.primary_key,
        notion_external_id_property: mappingForm.external_id_property,
        property_mapping: fieldMapping
      };

      await api("/api/mappings", {
        method: "POST",
        body: JSON.stringify(payload)
      });

      setShowMappingForm(false);

      setMappingForm({
        name: "",
        connection_id: "",
        destination_id: "",
        source_schema: "public",
        source_object: "",
        primary_key: "id",
        external_id_property: "Neon Record ID",
        field_mapping: "{}"
      });

      setObjects([]);
      setColumns([]);

      await loadData();
      notify("Mapping created.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  async function run(path, options, message) {
    setBusy(true);
    setError("");

    try {
      await api(path, options);
      await loadData();
      notify(message);
      return true;
    } catch (err) {
      handleError(err);
      return false;
    } finally {
      setBusy(false);
    }
  }

  function remove(kind, id, label) {
    const text = `Remove ${label}?` +
      (["connections", "destinations"].includes(kind)
        ? " Mappings that use it will be removed too."
        : "");

    const done = (ok) => {
      if (!ok) return;

      // Drop any form selection that may point at the removed item.
      setMappingForm((old) => ({
        ...old, connection_id: "", destination_id: "", source_object: ""
      }));
      setObjects([]);
      setColumns([]);
      run(`/api/${kind}/${encodeURIComponent(id)}`, { method: "DELETE" }, "Removed.");
    };

    if (tg?.isVersionAtLeast?.("6.2")) tg.showConfirm(text, done);
    else done(window.confirm(text));
  }

  async function submitUser(event) {
    event.preventDefault();

    const ok = await run("/api/users", {
      method: "POST",
      body: JSON.stringify(userForm)
    }, "User saved.");

    if (ok) setUserForm({ telegram_id: "", role: "viewer" });
  }

  async function startSync(mappingId) {
    setBusy(true);
    setError("");

    try {
      await api(`/api/mappings/${encodeURIComponent(mappingId)}/sync`, {
        method: "POST",
        body: JSON.stringify({})
      });

      await loadData();
      notify("Sync job submitted.");
    } catch (err) {
      handleError(err);
    } finally {
      setBusy(false);
    }
  }

  const count = {
    connections: connections.length,
    destinations: destinations.length,
    mappings: mappings.length,
    jobs: jobs.length
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-icon">N</div>
          <div>
            <div className="brand-title">Neon <span>→</span> Notion</div>
            <div className="brand-subtitle">DATABASE SYNC MANAGER</div>
          </div>
        </div>

        <button className="icon-button" onClick={loadData} title="Refresh">
          ↻
        </button>
      </header>

      <main className="main-content">
        <section className="welcome">
          <div>
            <div className="eyebrow">CONTROL CENTER</div>
            <h1>Hello, {displayName.split(" ")[0] || "there"}.</h1>
            <p>Manage your database connections and sync workflows.</p>
          </div>
          <div className="status-orb"><span /></div>
        </section>

        {!getTelegramInitData() && (
          <div className="warning-banner">
            <strong>Telegram authentication unavailable.</strong>
            <p>Open this page from your Telegram bot's Mini App button to authenticate.</p>
          </div>
        )}

        {error && (
          <div className="error-banner">
            <span>{error}</span>
            <button onClick={() => setError("")}>×</button>
          </div>
        )}

        {notice && <div className="notice-banner">✓ {notice}</div>}

        <section className="stats-grid">
          <StatCard label="Neon connections" value={count.connections} icon="◈" />
          <StatCard label="Notion destinations" value={count.destinations} icon="▤" />
          <StatCard label="Active mappings" value={count.mappings} icon="⇄" />
          <StatCard label="Sync jobs" value={count.jobs} icon="↻" />
        </section>

        <nav className="tabs">
          {[
            ["overview", "Overview"],
            ["connections", "Neon"],
            ["destinations", "Notion"],
            ["mappings", "Mappings"],
            ["jobs", "Jobs"],
            ...(users ? [["users", "Users"]] : [])
          ].map(([id, label]) => (
            <button
              key={id}
              className={activeTab === id ? "tab active" : "tab"}
              onClick={() => setActiveTab(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        {loading ? (
          <div className="loading-state">
            <div className="spinner" />
            <p>Loading your workspace...</p>
          </div>
        ) : (
          <>
            {activeTab === "overview" && (
              <Overview
                connections={connections}
                destinations={destinations}
                mappings={mappings}
                jobs={jobs}
                onNavigate={setActiveTab}
                onSync={startSync}
                busy={busy}
              />
            )}

            {activeTab === "connections" && (
              <section>
                <SectionHeader
                  title="Neon connections"
                  description="Connect your Neon PostgreSQL databases."
                  buttonLabel="+ Add connection"
                  onClick={() => setShowConnectionForm(!showConnectionForm)}
                />

                {showConnectionForm && (
                  <form className="panel form-panel" onSubmit={submitConnection}>
                    <h3>New Neon connection</h3>

                    <Field label="Connection name">
                      <input
                        required
                        placeholder="Production database"
                        value={connectionForm.name}
                        onChange={(e) => setConnectionForm({
                          ...connectionForm,
                          name: e.target.value
                        })}
                      />
                    </Field>

                    <Field label="Neon connection string">
                      <input
                        required
                        type="text"
                        placeholder="postgresql://user:password@host.neon.tech/dbname"
                        value={connectionForm.database_url}
                        onChange={(e) => setConnectionForm({
                          ...connectionForm,
                          database_url: e.target.value
                        })}
                      />
                    </Field>

                    <p className="field-hint">
                      Your connection string is sent to your Lambda API and should be
                      encrypted before it is stored in your management database.
                    </p>

                    <FormActions
                      onCancel={() => setShowConnectionForm(false)}
                      busy={busy}
                    />
                  </form>
                )}

                <div className="card-list">
                  {connections.length ? connections.map((item) => (
                    <div className="panel connection-card" key={getId(item)}>
                      <div className="item-icon neon-icon">N</div>
                      <div className="item-content">
                        <h3>{item.name || "Neon database"}</h3>
                        <p>{item.host || item.database || "PostgreSQL connection"}</p>
                        <small className="id-text">{getId(item)}</small>
                      </div>
                      <span className="status-pill">Connected</span>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => remove("connections", getId(item), item.name || "this connection")}
                      >
                        Remove
                      </button>
                    </div>
                  )) : <EmptyState text="No Neon connections added yet." />}
                </div>
              </section>
            )}

            {activeTab === "destinations" && (
              <section>
                <SectionHeader
                  title="Notion destinations"
                  description="Connect the Notion databases where records will be synced."
                  buttonLabel="+ Add destination"
                  onClick={() => setShowDestinationForm(!showDestinationForm)}
                />

                {showDestinationForm && (
                  <form className="panel form-panel" onSubmit={submitDestination}>
                    <h3>New Notion destination</h3>

                    <Field label="Destination name">
                      <input
                        required
                        placeholder="My Notion workspace"
                        value={destinationForm.name}
                        onChange={(e) => setDestinationForm({
                          ...destinationForm,
                          name: e.target.value
                        })}
                      />
                    </Field>

                    <Field label="Notion integration token">
                      <input
                        required
                        type="password"
                        placeholder="ntn_..."
                        value={destinationForm.notion_token}
                        onChange={(e) => setDestinationForm({
                          ...destinationForm,
                          notion_token: e.target.value
                        })}
                      />
                    </Field>

                    <Field label="Notion database ID">
                      <input
                        required
                        placeholder="Notion database ID"
                        value={destinationForm.database_id}
                        onChange={(e) => setDestinationForm({
                          ...destinationForm,
                          database_id: e.target.value
                        })}
                      />
                    </Field>

                    <p className="field-hint">
                      Share the target Notion database with your integration before syncing.
                    </p>

                    <FormActions
                      onCancel={() => setShowDestinationForm(false)}
                      busy={busy}
                    />
                  </form>
                )}

                <div className="card-list">
                  {destinations.length ? destinations.map((item) => (
                    <div className="panel connection-card" key={getId(item)}>
                      <div className="item-icon notion-icon">N</div>
                      <div className="item-content">
                        <h3>{item.name || "Notion destination"}</h3>
                        <p>{item.database_id || "Notion database"}</p>
                        <small className="id-text">{getId(item)}</small>
                      </div>
                      <span className="status-pill">Saved</span>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => remove("destinations", getId(item), item.name || "this destination")}
                      >
                        Remove
                      </button>
                    </div>
                  )) : <EmptyState text="No Notion destinations added yet." />}
                </div>
              </section>
            )}

            {activeTab === "mappings" && (
              <section>
                <SectionHeader
                  title="Sync mappings"
                  description="Choose a Neon object and map its columns to Notion properties."
                  buttonLabel="+ Create mapping"
                  onClick={() => setShowMappingForm(!showMappingForm)}
                />

                {showMappingForm && (
                  <form className="panel form-panel" onSubmit={submitMapping}>
                    <h3>Create a sync mapping</h3>

                    <Field label="Mapping name">
                      <input
                        required
                        placeholder="Orders to Notion"
                        value={mappingForm.name}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          name: e.target.value
                        })}
                      />
                    </Field>

                    <Field label="Neon connection">
                      <select
                        required
                        value={mappingForm.connection_id}
                        onChange={(e) => {
                          setMappingForm({
                            ...mappingForm,
                            connection_id: e.target.value,
                            source_object: ""
                          });
                          setObjects([]);
                          setColumns([]);
                        }}
                      >
                        <option value="">Select a connection</option>
                        {connections.map((item) => (
                          <option key={getId(item)} value={getId(item)}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <button
                      type="button"
                      className="button secondary full-button"
                      onClick={discoverObjects}
                      disabled={!mappingForm.connection_id || discoveringObjects}
                    >
                      {discoveringObjects ? "Discovering..." : "Discover tables and views"}
                    </button>

                    <Field label="Source schema">
                      <input
                        required
                        value={mappingForm.source_schema}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          source_schema: e.target.value,
                          source_object: ""
                        })}
                      />
                    </Field>

                    <Field label="Source table / view / materialized view">
                      <select
                        required
                        value={mappingForm.source_object
                          ? JSON.stringify([mappingForm.source_schema, mappingForm.source_object])
                          : ""}
                        onChange={(e) => {
                          const [schema, name] = e.target.value
                            ? JSON.parse(e.target.value)
                            : [mappingForm.source_schema, ""];

                          setMappingForm({
                            ...mappingForm,
                            source_schema: schema,
                            source_object: name
                          });
                          setColumns([]);
                          discoverColumns(name, schema);
                        }}
                      >
                        <option value="">Select an object</option>
                        {objects.map((item) => {
                          const value = JSON.stringify([item.schema_name, item.object_name]);

                          return (
                            <option key={value} value={value}>
                              {item.schema_name}.{item.object_name} ({item.object_type})
                            </option>
                          );
                        })}
                      </select>
                    </Field>

                    <Field label="Primary key / unique key">
                      <select
                        value={mappingForm.primary_key}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          primary_key: e.target.value
                        })}
                      >
                        {columns.length ? columns.map((column, index) => {
                          const name = typeof column === "string" ? column : column.column_name;

                          return (
                            <option key={`${name}-${index}`} value={name}>
                              {name}
                            </option>
                          );
                        }) : (
                          <option value={mappingForm.primary_key}>
                            {mappingForm.primary_key}
                          </option>
                        )}
                      </select>
                    </Field>

                    <div className="field-row">
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => discoverColumns(mappingForm.source_object)}
                        disabled={!mappingForm.source_object || discoveringColumns}
                      >
                        {discoveringColumns ? "Loading..." : "Refresh columns"}
                      </button>
                    </div>

                    <Field label="Notion destination">
                      <select
                        required
                        value={mappingForm.destination_id}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          destination_id: e.target.value
                        })}
                      >
                        <option value="">Select a Notion database</option>
                        {destinations.map((item) => (
                          <option key={getId(item)} value={getId(item)}>
                            {item.name}
                          </option>
                        ))}
                      </select>
                    </Field>

                    <Field label="Notion external ID property">
                      <input
                        required
                        value={mappingForm.external_id_property}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          external_id_property: e.target.value
                        })}
                      />
                    </Field>

                    <Field label="Field mapping (JSON)">
                      <textarea
                        rows="6"
                        spellCheck="false"
                        value={mappingForm.field_mapping}
                        onChange={(e) => setMappingForm({
                          ...mappingForm,
                          field_mapping: e.target.value
                        })}
                      />
                    </Field>

                    <div className="mapping-help">
                      <strong>Example field mapping</strong>
                      <pre>{`{
  "Name": "name",
  "Email": "email",
  "Status": "status",
  "Amount": "amount"
}`}</pre>
                      <p>
                        Left side: Notion property name. Right side: Neon column name.
                        Property types are read from your Notion database.
                      </p>
                    </div>

                    <FormActions
                      onCancel={() => setShowMappingForm(false)}
                      busy={busy}
                    />
                  </form>
                )}

                <div className="card-list">
                  {mappings.length ? mappings.map((item) => (
                    <div className="panel mapping-card" key={getId(item)}>
                      <div className="mapping-heading">
                        <div>
                          <h3>{item.name || "Database mapping"}</h3>
                          <p>
                            {(item.source_schema || "public")}.{item.source_object || item.source_table || "Source"}
                          </p>
                        </div>
                        <span className="status-pill">Configured</span>
                      </div>

                      <div className="mapping-arrow">
                        <span>Neon PostgreSQL</span>
                        <span>→</span>
                        <span>Notion</span>
                      </div>

                      <div className="mapping-footer">
                        <small className="id-text">{getId(item)}</small>
                        <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => remove("mappings", getId(item), item.name || "this mapping")}
                      >
                        Remove
                      </button>
                        <button
                          className="button primary"
                          onClick={() => startSync(getId(item))}
                          disabled={busy}
                        >
                          ↻ Sync now
                        </button>
                      </div>
                    </div>
                  )) : <EmptyState text="No mappings created yet." />}
                </div>
              </section>
            )}

            {activeTab === "users" && users && (
              <section>
                <SectionHeader title="Users" description="Control who can use this app." />

                <form className="panel form-panel" onSubmit={submitUser}>
                  <Field label="Telegram user ID">
                    <input
                      required
                      inputMode="numeric"
                      pattern="[0-9]+"
                      value={userForm.telegram_id}
                      onChange={(e) => setUserForm({ ...userForm, telegram_id: e.target.value })}
                    />
                  </Field>

                  <Field label="Role">
                    <select
                      value={userForm.role}
                      onChange={(e) => setUserForm({ ...userForm, role: e.target.value })}
                    >
                      <option value="viewer">Viewer</option>
                      <option value="operator">Operator</option>
                      <option value="admin">Admin</option>
                    </select>
                  </Field>

                  <button type="submit" className="button primary" disabled={busy}>
                    Add or update user
                  </button>
                </form>

                <div className="card-list">
                  {users.map((item) => (
                    <div className="panel connection-card" key={item.telegram_id}>
                      <div className="item-content">
                        <h3>{item.username || item.telegram_id}</h3>
                        <p>{item.role}</p>
                      </div>
                      {item.telegram_id !== user?.id && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => remove("users", item.telegram_id, item.username || "this user")}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}

            {activeTab === "jobs" && (
              <section>
                <SectionHeader
                  title="Sync jobs"
                  description="Monitor your synchronization activity."
                  buttonLabel="Refresh"
                  onClick={loadData}
                />

                <div className="card-list">
                  {jobs.length ? jobs.map((job) => (
                    <div className="panel job-card" key={getId(job)}>
                      <div className="job-main">
                        <div className="job-icon">↻</div>
                        <div className="item-content">
                          <h3>{job.mapping_name || job.name || "Sync job"}</h3>
                          <p>{job.status || "Unknown status"}</p>
                          <small>
                            {job.created_at
                              ? new Date(job.created_at).toLocaleString()
                              : getId(job)}
                          </small>
                        </div>
                      </div>

                      <div className="job-right">
                        <span className={`job-status ${String(job.status || "").toLowerCase()}`}>
                          {job.status || "Unknown"}
                        </span>
                        <button
                          className="text-button"
                          onClick={() => setSelectedJob(job)}
                        >
                          Details
                        </button>
                      </div>
                    </div>
                  )) : <EmptyState text="No sync jobs yet." />}
                </div>
              </section>
            )}
          </>
        )}

        <footer className="footer">
          <div className="footer-brand">NEON <span>→</span> NOTION</div>
          <p>Database synchronization control center</p>
        </footer>
      </main>

      {selectedJob && (
        <div className="modal-backdrop" onClick={() => setSelectedJob(null)}>
          <div className="modal panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-heading">
              <h3>Job details</h3>
              <button className="icon-button" onClick={() => setSelectedJob(null)}>×</button>
            </div>

            <Detail label="Job ID" value={getId(selectedJob)} />
            <Detail label="Status" value={selectedJob.status} />
            <Detail label="Mapping" value={selectedJob.mapping_name || selectedJob.mapping_id} />
            <Detail label="Created" value={selectedJob.created_at} />
            <Detail label="Started" value={selectedJob.started_at} />
            <Detail label="Finished" value={selectedJob.finished_at} />
            <Detail label="Processed" value={selectedJob.rows_processed} />
            <Detail label="Error" value={selectedJob.error_message || selectedJob.error} />
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value, icon }) {
  return (
    <div className="panel stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <span className="stat-icon">{icon}</span>
      </div>
      <div className="stat-value">{value}</div>
    </div>
  );
}

function Overview({ connections, destinations, mappings, jobs, onNavigate, onSync, busy }) {
  const recentJobs = [...jobs].slice(0, 4);

  return (
    <>
      <section className="quick-actions">
        <div>
          <div className="eyebrow">GET STARTED</div>
          <h2>Your sync workspace</h2>
          <p>Connect your databases, create mappings, and start syncing.</p>
        </div>

        <div className="quick-action-buttons">
          <button className="button secondary" onClick={() => onNavigate("connections")}>
            + Neon connection
          </button>
          <button className="button primary" onClick={() => onNavigate("mappings")}>
            Create mapping
          </button>
        </div>
      </section>

      <section className="content-section">
        <SectionHeader
          title="Your integrations"
          description="Your connected data sources and destinations."
        />

        <div className="integration-grid">
          <div className="panel integration-card">
            <div className="integration-logo neon-icon">N</div>
            <h3>Neon PostgreSQL</h3>
            <div className="integration-number">{connections.length}</div>
            <p>Database connections</p>
            <button className="text-button" onClick={() => onNavigate("connections")}>
              Manage connections →
            </button>
          </div>

          <div className="panel integration-card">
            <div className="integration-logo notion-icon">N</div>
            <h3>Notion</h3>
            <div className="integration-number">{destinations.length}</div>
            <p>Connected destinations</p>
            <button className="text-button" onClick={() => onNavigate("destinations")}>
              Manage destinations →
            </button>
          </div>
        </div>
      </section>

      <section className="content-section">
        <SectionHeader
          title="Configured mappings"
          description="Run a sync whenever you need to update Notion."
          buttonLabel="View all"
          onClick={() => onNavigate("mappings")}
        />

        <div className="card-list">
          {mappings.length ? mappings.slice(0, 4).map((item) => (
            <div className="panel mapping-card" key={getId(item)}>
              <div className="mapping-heading">
                <div>
                  <h3>{item.name || "Database mapping"}</h3>
                  <p>{item.source_schema || "public"}.{item.source_object || "Source object"}</p>
                </div>
                <span className="status-pill">Ready</span>
              </div>

              <div className="mapping-footer">
                <small className="id-text">{getId(item)}</small>
                <button
                  className="button primary"
                  onClick={() => onSync(getId(item))}
                  disabled={busy}
                >
                  ↻ Sync now
                </button>
              </div>
            </div>
          )) : <EmptyState text="Create your first mapping to get started." />}
        </div>
      </section>

      <section className="content-section">
        <SectionHeader
          title="Recent sync activity"
          description="Latest synchronization jobs."
          buttonLabel="View jobs"
          onClick={() => onNavigate("jobs")}
        />

        <div className="card-list">
          {recentJobs.length ? recentJobs.map((job) => (
            <div className="panel job-card" key={getId(job)}>
              <div className="job-main">
                <div className="job-icon">↻</div>
                <div className="item-content">
                  <h3>{job.mapping_name || "Sync job"}</h3>
                  <p>{job.created_at ? new Date(job.created_at).toLocaleString() : "Recent job"}</p>
                </div>
              </div>
              <span className={`job-status ${String(job.status || "").toLowerCase()}`}>
                {job.status || "Unknown"}
              </span>
            </div>
          )) : <EmptyState text="No sync activity yet." />}
        </div>
      </section>
    </>
  );
}

function SectionHeader({ title, description, buttonLabel, onClick }) {
  return (
    <div className="section-header">
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>

      {buttonLabel && (
        <button className="button secondary" onClick={onClick}>
          {buttonLabel}
        </button>
      )}
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}

function FormActions({ onCancel, busy }) {
  return (
    <div className="form-actions">
      <button
        type="button"
        className="button secondary"
        onClick={onCancel}
        disabled={busy}
      >
        Cancel
      </button>

      <button type="submit" className="button primary" disabled={busy}>
        {busy ? "Saving..." : "Save"}
      </button>
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="panel empty-state">
      <div className="empty-icon">◇</div>
      <p>{text}</p>
    </div>
  );
}

function Detail({ label, value }) {
  if (value === undefined || value === null || value === "") return null;

  return (
    <div className="detail-row">
      <span>{label}</span>
      <strong>{String(value)}</strong>
    </div>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);