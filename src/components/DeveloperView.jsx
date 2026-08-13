/**
 * components/DeveloperView.jsx — the integration control surface.
 *
 * Four tabs, in the order the questions actually get asked: where do I point
 * the thing, what credential does it use, is it configured, and did anything
 * arrive.
 *
 * No secret value is ever rendered here. Configuration shows as a state and a
 * masked hint, because a settings page that displays credentials turns one
 * borrowed admin session into a full credential dump. The one exception is a
 * freshly minted API key, shown once and never retrievable again — which is
 * why that moment gets its own panel rather than a line in a table.
 */

import React, { useState } from "react";
import { useQuery, useMutation, useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { card, IS, lbl, btn } from "../styles.js";
import { toastError, toastSuccess, friendlyError } from "../toast.js";
import { confirmDialog } from "./ui/DialogHost.jsx";

const TABS = [
  { id: "endpoints",  label: "Endpoints" },
  { id: "keys",       label: "API keys" },
  { id: "connections", label: "Connections" },
  { id: "activity",   label: "Activity" },
];

const when = (ts) => (ts ? new Date(ts).toLocaleString() : "never");

function Copy({ value, label = "Copy" }) {
  const [done, setDone] = useState(false);
  if (!value) return null;
  return (
    <button
      style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setDone(true);
          setTimeout(() => setDone(false), 1600);
        } catch { toastError("Could not copy", "Your browser blocked clipboard access. Select the text and copy manually."); }
      }}>
      {done ? "Copied" : label}
    </button>
  );
}

function Mono({ children, dim }) {
  return (
    <code style={{
      fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
      fontSize: 12.5, color: dim ? "var(--textMuted)" : "var(--text)",
      wordBreak: "break-all", lineHeight: 1.6,
    }}>{children}</code>
  );
}

function Dot({ ok }) {
  return (
    <span style={{
      width: 8, height: 8, borderRadius: "50%", flexShrink: 0,
      background: ok ? "var(--success)" : "#F97316",
      display: "inline-block",
    }} />
  );
}

// ── Endpoints ────────────────────────────────────────────────────────────────

function Endpoints({ endpoints }) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {endpoints.map((e) => (
        <div key={e.id} style={{ ...card, padding: "16px 18px" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <span style={{
              fontSize: 10.5, fontWeight: 800, letterSpacing: "0.6px",
              padding: "3px 8px", borderRadius: 6, background: "var(--inputBg)", color: "var(--textMuted)",
            }}>{e.method}</span>
            <Mono>{e.path}</Mono>
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6, marginBottom: 10 }}>{e.purpose}</div>

          {e.url ? (
            <div style={{
              display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
              background: "var(--inputBg)", borderRadius: 10, padding: "10px 13px",
            }}>
              <Mono>{e.url}</Mono>
              <Copy value={e.url} label="Copy URL" />
            </div>
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--textMuted)" }}>
              CONVEX_SITE_URL is not set, so the full URL cannot be shown. The path above is correct.
            </div>
          )}

          <div style={{ fontSize: 12, color: "var(--textMuted)", marginTop: 10, lineHeight: 1.6 }}>
            <strong style={{ color: "var(--text)" }}>Auth:</strong> {e.auth}
            {e.secretVar && <> · set with <Mono dim>npx convex env set {e.secretVar} …</Mono></>}
          </div>
        </div>
      ))}
    </div>
  );
}

// ── API keys ─────────────────────────────────────────────────────────────────

function Keys({ keys }) {
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState(["read"]);
  const [expiresInDays, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const [minted, setMinted] = useState(null);

  const createKey = useAction(api.developer.createKey);
  const revokeKey = useMutation(api.developer.revokeKey);

  const toggleScope = (s) =>
    setScopes((p) => (p.includes(s) ? p.filter((x) => x !== s) : [...p, s]));

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await createKey({
        name: name.trim(),
        scopes,
        expiresInDays: expiresInDays ? Number(expiresInDays) : undefined,
      });
      setMinted(res.key);
      setName("");
      toastSuccess("Key created", "Copy it now — it cannot be shown again.");
    } catch (err) { toastError("Could not create the key", friendlyError(err)); }
    setBusy(false);
  }

  async function revoke(k) {
    const ok = await confirmDialog({
      title: `Revoke "${k.name}"?`,
      message: "Any system using this key stops working immediately. The record is kept so its activity stays accounted for.",
      confirmLabel: "Revoke", tone: "danger",
    });
    if (!ok) return;
    try { await revokeKey({ id: k._id }); toastSuccess("Key revoked"); }
    catch (e) { toastError("Could not revoke the key", friendlyError(e)); }
  }

  return (
    <div>
      {/* Shown once. There is no second chance by design, so it gets a panel
          rather than a toast that can be dismissed by a stray click. */}
      {minted && (
        <div style={{ ...card, marginBottom: 14, padding: "16px 18px" }}>
          <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 6 }}>Copy this key now</div>
          <div style={{ fontSize: 12.5, color: "var(--textMuted)", marginBottom: 12, lineHeight: 1.6 }}>
            Only a hash of it is stored, so this is the last time it can be displayed. If you lose it, revoke the key
            and create another.
          </div>
          <div style={{
            display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
            background: "var(--inputBg)", borderRadius: 10, padding: "12px 14px",
          }}>
            <Mono>{minted}</Mono>
            <Copy value={minted} label="Copy key" />
          </div>
          <button style={{ ...btn(false, false, true), marginTop: 12, fontSize: 12.5 }} onClick={() => setMinted(null)}>
            I have copied it
          </button>
        </div>
      )}

      <form onSubmit={create} style={{ ...card, marginBottom: 14 }}>
        <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 14 }}>Create a key</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 14 }}>
          <div>
            <label style={lbl}>Name</label>
            <input style={IS} value={name} onChange={(e) => setName(e.target.value)}
                   placeholder="What will use this key" />
          </div>
          <div>
            <label style={lbl}>Expires in (days)</label>
            <input style={IS} type="number" value={expiresInDays} onChange={(e) => setExpires(e.target.value)}
                   placeholder="Blank = never" />
          </div>
          <div>
            <label style={lbl}>Scopes</label>
            <div style={{ display: "flex", gap: 14, alignItems: "center", paddingTop: 6 }}>
              {["read", "write"].map((s) => (
                <label key={s} style={{ display: "flex", gap: 7, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
                  <input type="checkbox" checked={scopes.includes(s)} onChange={() => toggleScope(s)}
                         style={{ accentColor: "#F97316" }} />
                  {s}
                </label>
              ))}
            </div>
          </div>
        </div>
        <button type="submit" style={{ ...btn(true), marginTop: 16 }} disabled={busy || !name.trim() || !scopes.length}>
          {busy ? "Creating…" : "Create key"}
        </button>
      </form>

      {keys.length === 0 ? (
        <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.65 }}>
          No keys yet. A key lets an outside system read from Vanta or submit ideas into the pipeline, without a
          user account.
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
            <thead>
              <tr>
                {["Name", "Key", "Scopes", "Last used", "Uses", "Status", ""].map((h) => (
                  <th key={h} style={{
                    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
                    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => {
                const expired = k.expiresAt && k.expiresAt < Date.now();
                const dead = k.revokedAt || expired;
                return (
                  <tr key={k._id} style={{ opacity: dead ? 0.5 : 1 }}>
                    <td style={{ padding: "12px 16px", fontSize: 13.5, fontWeight: 700 }}>{k.name}</td>
                    <td style={{ padding: "12px 16px" }}><Mono dim>{k.prefix}…</Mono></td>
                    <td style={{ padding: "12px 16px", fontSize: 12.5, color: "var(--textMuted)" }}>{k.scopes.join(", ")}</td>
                    <td style={{ padding: "12px 16px", fontSize: 12.5, color: "var(--textMuted)", whiteSpace: "nowrap" }}>{when(k.lastUsedAt)}</td>
                    <td style={{ padding: "12px 16px", fontSize: 12.5, color: "var(--textMuted)" }}>{k.useCount ?? 0}</td>
                    <td style={{ padding: "12px 16px", fontSize: 12.5, whiteSpace: "nowrap" }}>
                      {k.revokedAt ? "Revoked" : expired ? "Expired" : "Active"}
                    </td>
                    <td style={{ padding: "12px 16px", textAlign: "right" }}>
                      {!dead && (
                        <button style={{ ...btn(false, false, true), padding: "5px 12px", fontSize: 12 }}
                                onClick={() => revoke(k)}>Revoke</button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── Connections ──────────────────────────────────────────────────────────────

function Connections({ integrations }) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {integrations.map((i) => (
        <div key={i.id} style={{ ...card, padding: "16px 18px" }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 5 }}>
            <Dot ok={i.ready} />
            <div style={{ fontSize: 14.5, fontWeight: 700 }}>{i.name}</div>
            <div style={{ fontSize: 12, color: "var(--textMuted)", marginLeft: "auto" }}>
              {i.ready ? "Configured" : `Needs ${i.missing.join(", ")}`}
            </div>
          </div>
          <div style={{ fontSize: 13, color: "var(--textMuted)", lineHeight: 1.6, marginBottom: 12 }}>{i.purpose}</div>

          <div style={{ display: "grid", gap: 6 }}>
            {i.vars.map((v) => (
              <div key={v.name} style={{
                display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap",
                background: "var(--inputBg)", borderRadius: 8, padding: "8px 12px",
              }}>
                <Mono>{v.name}</Mono>
                {v.required && <span style={{ fontSize: 10.5, color: "var(--textMuted)", fontWeight: 700 }}>REQUIRED</span>}
                <span style={{ marginLeft: "auto", fontSize: 12, color: v.configured ? "var(--textMuted)" : "#F97316", fontWeight: 600 }}>
                  {v.configured ? v.hint : "not set"}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div style={{ ...card, padding: "14px 18px", fontSize: 12.5, color: "var(--textMuted)", lineHeight: 1.65 }}>
        Values are never displayed — only whether a variable is set, and a fragment long enough to tell two
        credentials apart. Change one with{" "}
        <Mono dim>npx convex env set NAME value</Mono>, then reload this page.
      </div>
    </div>
  );
}

// ── Activity ─────────────────────────────────────────────────────────────────

function Activity({ health, deliveries, route, setRoute }) {
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginBottom: 16 }}>
        {health.map((h) => (
          <div key={h.route} style={{ ...card, padding: "15px 17px" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
              <Dot ok={h.total > 0 && h.failures === 0} />
              <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: "1.1px", textTransform: "uppercase", color: "var(--textMuted)" }}>
                {h.route}
              </span>
            </div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{h.total}</div>
            <div style={{ fontSize: 11.5, color: "var(--textMuted)", marginTop: 4, lineHeight: 1.5 }}>
              calls logged · {h.failures} rejected
              <br />last {when(h.lastAt)}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        {[{ id: "", label: "All" }, { id: "monday", label: "Monday" }, { id: "email", label: "Email" }, { id: "api", label: "API" }].map((r) => (
          <button key={r.id || "all"} onClick={() => setRoute(r.id)}
                  style={{
                    ...btn(false, false, route !== r.id), fontSize: 12.5,
                    ...(route === r.id ? { background: "var(--accentBg)", color: "var(--accent)" } : {}),
                  }}>
            {r.label}
          </button>
        ))}
      </div>

      {deliveries.length === 0 ? (
        <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.65 }}>
          Nothing logged yet. Every inbound call to a webhook or the API is recorded here, including rejected ones —
          which is how a probe or a misconfigured sender becomes visible.
        </div>
      ) : (
        <div style={{ ...card, padding: 0, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 720 }}>
            <thead>
              <tr>
                {["When", "Route", "Status", "Outcome", "Detail", "ms"].map((h) => (
                  <th key={h} style={{
                    padding: "13px 16px", textAlign: "left", fontSize: 10, fontWeight: 700,
                    color: "var(--textMuted)", letterSpacing: "1.1px", textTransform: "uppercase", whiteSpace: "nowrap",
                  }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d._id}>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, color: "var(--textMuted)", whiteSpace: "nowrap" }}>{when(d.receivedAt)}</td>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, fontWeight: 600 }}>{d.route}{d.path ? ` ${d.path}` : ""}</td>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, fontWeight: 700, color: d.ok ? "var(--text)" : "#F97316" }}>{d.status}</td>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, color: "var(--textMuted)" }}>{d.outcome ?? "—"}</td>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, color: "var(--textMuted)", maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {d.detail ?? (d.keyPrefix ? `${d.keyPrefix}…` : "—")}
                  </td>
                  <td style={{ padding: "11px 16px", fontSize: 12.5, color: "var(--textMuted)" }}>{d.durationMs ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

// ── View ─────────────────────────────────────────────────────────────────────

export default function DeveloperView({ isSuperAdmin = false }) {
  const [tab, setTab] = useState("endpoints");
  const [route, setRoute] = useState("");

  // Guarded on the server too — this is a convenience, not the control.
  const endpoints    = useQuery(api.developer.endpoints,    isSuperAdmin ? {} : "skip") ?? [];
  const keys         = useQuery(api.developer.listKeys,     isSuperAdmin ? {} : "skip") ?? [];
  const integrations = useQuery(api.developer.integrations, isSuperAdmin ? {} : "skip") ?? [];
  const health       = useQuery(api.developer.health,       isSuperAdmin ? {} : "skip") ?? [];
  const deliveries   = useQuery(api.developer.deliveries,
    isSuperAdmin ? { route: route || undefined, limit: 100 } : "skip") ?? [];

  if (!isSuperAdmin) {
    return (
      <div style={{ ...card, color: "var(--textMuted)", fontSize: 14, lineHeight: 1.7 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: "var(--text)", marginBottom: 6 }}>Restricted</div>
        The developer surface lists every integration endpoint and credential state in Vanta, so it is limited to
        super-admins.
      </div>
    );
  }

  return (
    <div>
      <div style={{ fontSize: 26, fontWeight: 700, marginBottom: 4 }}>Developer</div>
      <div style={{ fontSize: 14, color: "var(--textMuted)", marginBottom: 18 }}>
        Endpoints, keys, connection status and a log of everything that has called in.
      </div>

      <div style={{ display: "flex", gap: 8, marginBottom: 18, flexWrap: "wrap" }}>
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
                  style={{
                    ...btn(false, false, tab !== t.id), fontSize: 13,
                    ...(tab === t.id ? { background: "var(--accentBg)", color: "var(--accent)" } : {}),
                  }}>
            {t.label}
          </button>
        ))}
      </div>

      {tab === "endpoints"   && <Endpoints endpoints={endpoints} />}
      {tab === "keys"        && <Keys keys={keys} />}
      {tab === "connections" && <Connections integrations={integrations} />}
      {tab === "activity"    && <Activity health={health} deliveries={deliveries} route={route} setRoute={setRoute} />}
    </div>
  );
}
