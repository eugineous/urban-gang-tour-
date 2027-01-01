"use client";

// Manage who can sign in to the Control Room via Google, and what they can
// touch. SUPER-ADMIN ONLY: AdminApp.tsx only renders this tab's button when
// the signed-in session's scope is super_admin (client-side UX - the real
// gate is app/api/admin/accounts/route.ts's isSuperAdmin() check on every
// call this component makes). Every add/edit/remove is audit-logged
// server-side with the acting super_admin's email.

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchWithTimeout } from "@/lib/client/fetch-with-timeout";
import {
  card,
  btn,
  btnDark,
  btnMagenta,
  btnSmall,
  inp,
  label,
  h3,
  td,
  th,
  Chip,
  Toast,
  useToast,
  OC,
  SearchBox,
  useSearch,
} from "./ui";

interface Account {
  email: string;
  role: "super_admin" | "crew_admin";
  perms: string[];
  added_at: string;
}

async function api(path: string, opts?: RequestInit) {
  try {
    const r = await fetchWithTimeout(path, {
      cache: "no-store", headers: { "Content-Type": "application/json" }, ...opts,
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  } catch { return { status: 0, data: {} }; }
}

function directory(data: any): { rows: Account[]; moduleKeys: string[] } | null {
  if (data?.ok !== true || !Array.isArray(data.rows) || !Array.isArray(data.moduleKeys) ||
    !data.moduleKeys.length || !data.moduleKeys.every((k: unknown) => typeof k === "string" && k.length > 0)) return null;
  const keys = new Set(data.moduleKeys);
  if (keys.size !== data.moduleKeys.length || !data.rows.every((r: any) => r &&
    typeof r.email === "string" && r.email.includes("@") &&
    (r.role === "super_admin" || r.role === "crew_admin") && Array.isArray(r.perms) &&
    r.perms.every((p: unknown) => typeof p === "string" && keys.has(p)))) return null;
  if (new Set(data.rows.map((r: Account) => r.email.toLowerCase())).size !== data.rows.length) return null;
  return { rows: data.rows, moduleKeys: data.moduleKeys };
}
const sameAccess = (a: Account | undefined, b: Account | undefined) =>
  !!a && !!b && a.email.toLowerCase() === b.email.toLowerCase() &&
  a.role === b.role && [...a.perms].sort().join("\\0") === [...b.perms].sort().join("\\0");

const EMPTY = {
  email: "",
  role: "crew_admin" as "super_admin" | "crew_admin",
  perms: [] as string[],
};

// Presets are a fast, understandable starting point for real operational roles.
// They are not a second authorisation system: selecting one merely populates the
// exact module permissions below, which the super-admin can still review/edit.
const ROLE_PRESETS: { label: string; description: string; perms: string[] }[] =
  [
    {
      label: "Photographer",
      description: "Upload and organise event imagery.",
      perms: ["gallery"],
    },
    {
      label: "Content editor",
      description:
        "Draft stories, manage pitches and gallery assets, then send stories to a super admin for publishing.",
      perms: ["content", "newsroom", "gallery"],
    },
    {
      label: "School liaison",
      description:
        "Manage school leads, bookings, event details and parent/school documents.",
      perms: [
        "bookings",
        "events",
        "ops_school_contacts",
        "documents",
      ],
    },
    {
      label: "Talent & partner coordinator",
      description:
        "Manage talent, partner and media relationships without school contact access.",
      perms: ["ops_talent_partners", "documents"],
    },
    {
      label: "Event lead",
      description:
        "Run event operations, gate scanning, checklists and field documents.",
      perms: [
        "events",
        "gate_scanner",
        "ops_checklists",
        "documents",
      ],
    },
    {
      label: "Finance officer",
      description:
        "Manage budgets, invoices, deposits, expenses and crew payout records.",
      perms: [
        "ops_budgeter",
        "ops_merch",
        "ops_invoices",
        "ops_payments",
        "ops_payouts",
        "ops_expenses",
      ],
    },
    {
      label: "Merch manager",
      description: "Manage products, stock, orders and reviews.",
      perms: ["products", "ops_merch", "orders", "reviews"],
    },
  ];

export default function AdminAccounts() {
  const [rows, setRows] = useState<Account[]>([]);
  const [moduleKeys, setModuleKeys] = useState<string[]>([]);
  const [edit, setEdit] = useState<typeof EMPTY | null>(null);
  const [qy, setQy] = useState("");
  const [busy, setBusy] = useState(false);
  const [loadErr, setLoadErr] = useState("Loading admin directory…");
  const [verified, setVerified] = useState(false);
  const [editOriginal, setEditOriginal] = useState<Account | null>(null);
  const pending = useRef(false);
  const readVersion = useRef(0);
  const [toast, say] = useToast();

  const readDirectory = useCallback(async () => {
    const { status, data } = await api("/api/admin/accounts");
    return status === 200 ? directory(data) : null;
  }, []);
  const reload = useCallback(async () => {
    const version = ++readVersion.current;
    setVerified(false); setLoadErr("Loading admin directory…");
    const result = await readDirectory();
    if (version !== readVersion.current) return null;
    if (!result) {
      setRows([]); setModuleKeys([]); setLoadErr("Admin directory unavailable. No permissions can be changed until it reloads.");
      return null;
    }
    setRows(result.rows); setModuleKeys(result.moduleKeys); setLoadErr(""); setVerified(true);
    return result;
  }, [readDirectory]);
  useEffect(() => { void reload(); return () => { readVersion.current++; }; }, [reload]);

  const togglePerm = (k: string) => {
    if (!edit || !verified || busy || !moduleKeys.includes(k)) return;
    const has = edit.perms.includes(k);
    setEdit({ ...edit, perms: has ? edit.perms.filter((p) => p !== k) : [...edit.perms, k] });
  };
  const save = async () => {
    if (!edit || !verified || pending.current) return;
    const email = edit.email.trim().toLowerCase();
    if (!email || !email.includes("@")) { say("Enter a valid email"); return; }
    if (editOriginal && email !== editOriginal.email.toLowerCase()) { say("Existing account email cannot be changed"); return; }
    const role = edit.role;
    const perms = role === "crew_admin" ? [...edit.perms] : [];
    if (!perms.every(p => moduleKeys.includes(p))) { say("Refresh the directory before changing module access"); return; }
    pending.current = true; setBusy(true);
    try {
      const fresh = await readDirectory();
      const current = fresh?.rows.find(r => r.email.toLowerCase() === email);
      if (!fresh || (editOriginal ? !sameAccess(current, editOriginal) : !!current) || !perms.every(p => fresh.moduleKeys.includes(p))) {
        setVerified(false); setLoadErr("Account access changed or could not be checked. Reload before reviewing the draft."); return;
      }
      const { status, data } = await api("/api/admin/accounts", {
        method: "POST", body: JSON.stringify({ kind: editOriginal ? "update" : "add", data: { email, role, perms } }),
      });
      const result = await reload();
      const actual = result?.rows.find(r => r.email.toLowerCase() === email);
      if (status === 200 && data?.ok === true && sameAccess(actual, { email, role, perms, added_at: "" })) {
        say("Saved and confirmed in the admin directory"); setEdit(null); setEditOriginal(null);
      } else {
        say("Save not confirmed. Check the reloaded directory; do not repeat the change without verifying its outcome.");
        setEdit(null); setEditOriginal(null);
      }
    } finally { pending.current = false; setBusy(false); }
  };

  const remove = async (email: string) => {
    if (!verified || pending.current) return;
    const original = rows.find(r => r.email === email);
    if (!original || !confirm(`Remove admin access for ${email}? They will no longer be able to sign in with Google.`)) return;
    pending.current = true; setBusy(true);
    try {
      const fresh = await readDirectory();
      if (!fresh || !sameAccess(fresh.rows.find(r => r.email === email), original)) {
        setVerified(false); setLoadErr("Account access changed or could not be checked. Reload before reviewing the account."); return;
      }
      const { status, data } = await api("/api/admin/accounts", { method: "POST", body: JSON.stringify({ kind: "remove", data: { email } }) });
      const result = await reload();
      say(status === 200 && data?.ok === true && result && !result.rows.some(r => r.email === email)
        ? "Removed and confirmed in the admin directory"
        : "Removal not confirmed. Check the reloaded directory before another change.");
    } finally { pending.current = false; setBusy(false); }
  };

  const shown = useSearch(rows, qy);

  if (!verified) return <section aria-label="Admin directory" style={{ ...card, fontSize: 13 }}><p role="status">{loadErr}</p><button type="button" style={btn} disabled={busy} onClick={() => { setEdit(null); setEditOriginal(null); void reload(); }}>Reload admin directory</button></section>;

  if (edit) {
    return (
      <div style={card}>
        <Toast msg={toast} />
        <h3 style={h3}>
          {editOriginal !== null
            ? "EDIT ADMIN"
            : "NEW ADMIN"}
        </h3>
        <div style={{ display: "grid", gap: 10, maxWidth: 420 }}>
          <div>
            <span style={label}>Google email *</span>
            <input
              style={inp}
              placeholder="name@example.com"
              disabled={busy || !!editOriginal}
              value={edit.email}
              onChange={(e) => setEdit({ ...edit, email: e.target.value })}
            />
          </div>
          <div>
            <span style={label}>Role</span>
            <select
              style={inp}
              value={edit.role}
              disabled={busy}
              onChange={(e) =>
                setEdit({
                  ...edit,
                  role: e.target.value as "super_admin" | "crew_admin",
                })
              }
            >
              <option value="crew_admin">
                Crew admin (scoped to selected modules)
              </option>
              <option value="super_admin">
                Super admin (full access, incl. managing admins)
              </option>
            </select>
          </div>
        </div>
        {edit.role === "crew_admin" && (
          <div style={{ marginTop: 12 }}>
            <span style={label}>Start from an operational role</span>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit,minmax(min(100%, 190px), 1fr))",
                gap: 8,
                marginTop: 6,
                marginBottom: 14,
              }}
            >
              {ROLE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={busy}
                  onClick={() => setEdit({ ...edit, perms: preset.perms.filter(p => moduleKeys.includes(p)) })}
                  style={{
                    textAlign: "left",
                    padding: "10px",
                    border: "1px solid #ddd",
                    borderRadius: 10,
                    background: "#fff",
                    cursor: "pointer",
                  }}
                >
                  <b
                    style={{ display: "block", color: "#111", marginBottom: 3 }}
                  >
                    {preset.label}
                  </b>
                  <span
                    style={{ fontSize: 11, color: "#666", lineHeight: 1.35 }}
                  >
                    {preset.description}
                  </span>
                </button>
              ))}
            </div>
            <span style={label}>Modules this account can access</span>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 6,
              }}
            >
              {moduleKeys.map((k) => (
                <label
                  key={k}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 700,
                    padding: "6px 10px",
                    border: '1px solid #ddd',
                    borderRadius: 100,
                    background: edit.perms.includes(k) ? OC.magenta : "#fff",
                    color: edit.perms.includes(k) ? "#fff" : "#111",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={edit.perms.includes(k)}
                    onChange={() => togglePerm(k)}
                    style={{ margin: 0 }}
                  />
                  {k}
                </label>
              ))}
            </div>
            {!edit.perms.length && (
              <div style={{ fontSize: 12, color: OC.orange, marginTop: 6 }}>
                No modules selected - this account will be able to sign in but
                see nothing.
              </div>
            )}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button style={btnMagenta} disabled={busy} onClick={save}>
            Save admin
          </button>
          <button style={btnDark} disabled={busy} onClick={() => { setEdit(null); setEditOriginal(null); }}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Toast msg={toast} />
      <div style={{ ...card, fontSize: 13 }}>
        Controls who can sign in to the Control Room with <b>Google Sign-In</b>{" "}
        and what they can touch. This screen and its API are super-admin only.
        The configured owner access method is separate from this directory. Changing access is not proof that previously issued sessions have ended.
      </div>
      <div style={card}>
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            marginBottom: 10,
          }}
        >
          <h3 style={{ ...h3, marginBottom: 0 }}>
            ADMIN ACCOUNTS ({rows.length})
          </h3>
          <div style={{ flex: 1 }} />
          <SearchBox
            value={qy}
            onChange={setQy}
            placeholder="Search admins..."
          />
          <button style={btn} disabled={busy} onClick={() => { setEditOriginal(null); setEdit({ ...EMPTY }); }}>
            + Add admin
          </button>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                {["email", "role", "modules", "added", ""].map((c) => (
                  <th key={c} style={th}>
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.email}>
                  <td style={td}>{r.email}</td>
                  <td style={td}>
                    <Chip
                      text={r.role}
                      bg={r.role === "super_admin" ? "#111" : "#eee"}
                      color={r.role === "super_admin" ? "#fff" : "#333"}
                    />
                  </td>
                  <td style={{ ...td, maxWidth: 320 }}>
                    {r.role === "super_admin" ? (
                      <span style={{ color: "#888" }}>all modules</span>
                    ) : r.perms.length ? (
                      r.perms.join(", ")
                    ) : (
                      <span style={{ color: OC.orange }}>none</span>
                    )}
                  </td>
                  <td style={td}>{String(r.added_at).slice(0, 10)}</td>
                  <td style={td}>
                    <div style={{ display: "flex", gap: 5 }}>
                      <button
                        style={btnSmall}
                        disabled={busy}
                        onClick={() => { setEditOriginal(r); setEdit({ email: r.email, role: r.role, perms: r.perms }); }}
                      >
                        Edit
                      </button>
                      <button
                        style={{
                          ...btnSmall,
                          background: "#111",
                          color: "#fff",
                        }}
                        disabled={busy} onClick={() => remove(r.email)}
                      >
                        Remove
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td style={td} colSpan={5}>
                    {rows.length
                      ? "No admins match your search."
                      : "No accounts yet - only the access code and any ADMIN_GOOGLE_EMAILS env-listed addresses can sign in."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
