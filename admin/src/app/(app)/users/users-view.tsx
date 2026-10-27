"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Empty, Pill, StateLabel } from "@/components/Bits";
import { Icon } from "@/components/Icon";
import { ConfirmDialog, Drawer } from "@/components/Overlay";
import { useToast } from "@/components/Toast";
import { ago, fmtClock, parseJid, prettyNumber } from "@/lib/format";
import type { Employee } from "@/lib/types";
import {
  clearEmployeeCredentials,
  deleteEmployee,
  resetEmployeeConversation,
  saveEmployee,
  type EmployeePatch,
} from "./actions";

export type Filter = "all" | "active" | "reminders" | "dupes";

const LABELS: Record<Filter, string> = {
  all: "All",
  active: "Active",
  reminders: "Reminders on",
  dupes: "Duplicate ID",
};

const matches = (e: Employee, f: Filter) =>
  f === "all" ||
  (f === "active" && e.isActive) ||
  (f === "reminders" && !!(e.lunchReminderTime || e.dinnerReminderTime)) ||
  (f === "dupes" && e.dupe);

export function UsersView({
  initial,
  orderCounts,
  initialFilter,
}: {
  initial: Employee[];
  orderCounts: Record<number, number>;
  initialFilter: Filter;
}) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [rows, setRows] = useState(initial);
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => setRows(initial), [initial]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(t.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const counts = useMemo(
    () => Object.fromEntries((Object.keys(LABELS) as Filter[]).map((f) => [f, rows.filter((e) => matches(e, f)).length])) as Record<Filter, number>,
    [rows],
  );

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter(
      (e) =>
        matches(e, filter) &&
        (!needle ||
          e.name.toLowerCase().includes(needle) ||
          e.whatsappNumber.toLowerCase().includes(needle) ||
          (e.dineEaseUsername ?? "").toLowerCase().includes(needle)),
    );
  }, [rows, filter, q]);

  const open = rows.find((e) => e.id === openId) ?? null;
  const patchLocal = (id: number, p: Partial<Employee>) => setRows((rs) => rs.map((e) => (e.id === id ? { ...e, ...p } : e)));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Users</h1>
          <p>Everyone who has messaged the bot. Select a row to edit.</p>
        </div>
        <button className="btn" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
          {refreshing ? <i className="spinner" aria-hidden="true" /> : <Icon name="refresh" size={16} />}
          {refreshing ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input
            ref={searchRef}
            className="input"
            placeholder="Search name, number or DineEase ID"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search users"
          />
          {!q && <span className="kbd">/</span>}
        </div>
        <div className="chips" role="group" aria-label="Filter users">
          {(Object.keys(LABELS) as Filter[])
            .filter((f) => f === "all" || f === filter || counts[f] > 0 || f === "active" || f === "reminders")
            .map((f) => (
              <button key={f} className="chip" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {LABELS[f]} <span className="count">{counts[f]}</span>
              </button>
            ))}
        </div>
      </div>

      <div className="card">
        {visible.length === 0 ? (
          <Empty title="No users match">Try a different search or filter.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>User</th>
                  <th>DineEase ID</th>
                  <th>Lunch</th>
                  <th>Dinner</th>
                  <th>Status</th>
                  <th className="r hide-sm">Orders</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((e) => (
                  <tr
                    key={e.id}
                    className="click"
                    tabIndex={0}
                    onClick={() => setOpenId(e.id)}
                    onKeyDown={(ev) => ev.key === "Enter" && setOpenId(e.id)}
                  >
                    <td>
                      <div className="cell-main">{e.name}</div>
                      <div className="cell-sub num">{prettyNumber(e.whatsappNumber)}</div>
                    </td>
                    <td>
                      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                        <span className={e.dineEaseUsername ? "" : "muted"}>{e.dineEaseUsername ?? "—"}</span>
                        {e.dineEaseUsername && !e.hasCredentials && <Pill tone="warn">No password</Pill>}
                        {e.dupe && <Pill tone="warn">Duplicate</Pill>}
                      </div>
                    </td>
                    <td className={e.lunchReminderTime ? "num" : "muted"}>{fmtClock(e.lunchReminderTime) ?? "Off"}</td>
                    <td className={e.dinnerReminderTime ? "num" : "muted"}>{fmtClock(e.dinnerReminderTime) ?? "Off"}</td>
                    <td>{e.isActive ? <StateLabel state={e.state} /> : <Pill tone="muted">Inactive</Pill>}</td>
                    <td className="r num hide-sm">{orderCounts[e.id] ?? 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="foot-row">
          <span>
            Showing {visible.length} of {rows.length}
          </span>
        </div>
      </div>

      {open && (
        <UserDrawer
          key={open.id}
          row={open}
          orders={orderCounts[open.id] ?? 0}
          onClose={() => setOpenId(null)}
          onPatch={(p) => patchLocal(open.id, p)}
          onDeleted={() => {
            setRows((rs) => rs.filter((e) => e.id !== open.id));
            setOpenId(null);
          }}
        />
      )}
    </>
  );
}

const LUNCH_PRESETS = ["17:30", "20:00", "21:30"];
const DINNER_PRESETS = ["10:00", "12:30", "15:30"];

function Reminder({
  label,
  on,
  time,
  presets,
  onToggle,
  onTime,
}: {
  label: string;
  on: boolean;
  time: string;
  presets: string[];
  onToggle: (v: boolean) => void;
  onTime: (v: string) => void;
}) {
  return (
    <div className="rem">
      <label className="row" style={{ gap: 10, fontWeight: 600 }}>
        <span className="switch">
          <input type="checkbox" checked={on} onChange={(e) => onToggle(e.target.checked)} aria-label={`${label} reminder`} />
          <i />
        </span>
        {label}
      </label>
      <input
        type="time"
        className="input"
        value={time}
        disabled={!on}
        onChange={(e) => e.target.value && onTime(e.target.value)}
        aria-label={`${label} reminder time`}
      />
      {on && (
        <div className="chips">
          {presets.map((p) => (
            <button key={p} type="button" className="chip" aria-pressed={time === p} onClick={() => onTime(p)}>
              {fmtClock(p)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function UserDrawer({
  row,
  orders,
  onClose,
  onPatch,
  onDeleted,
}: {
  row: Employee;
  orders: number;
  onClose: () => void;
  onPatch: (p: Partial<Employee>) => void;
  onDeleted: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(row.name);
  const [isActive, setIsActive] = useState(row.isActive);
  const [lunchOn, setLunchOn] = useState(!!row.lunchReminderTime);
  const [lunch, setLunch] = useState(row.lunchReminderTime ?? "17:30");
  const [dinnerOn, setDinnerOn] = useState(!!row.dinnerReminderTime);
  const [dinner, setDinner] = useState(row.dinnerReminderTime ?? "12:30");
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"creds" | "delete" | null>(null);

  const nextLunch = lunchOn ? lunch : null;
  const nextDinner = dinnerOn ? dinner : null;
  const dirty =
    name.trim() !== row.name || isActive !== row.isActive || nextLunch !== row.lunchReminderTime || nextDinner !== row.dinnerReminderTime;
  const valid = name.trim().length > 0;

  async function save() {
    if (!dirty || !valid || busy) return;
    const patch: EmployeePatch = {};
    if (name.trim() !== row.name) patch.name = name.trim();
    if (isActive !== row.isActive) patch.isActive = isActive;
    if (nextLunch !== row.lunchReminderTime) patch.lunchReminderTime = nextLunch;
    if (nextDinner !== row.dinnerReminderTime) patch.dinnerReminderTime = nextDinner;
    setBusy("save");
    const res = await saveEmployee(row.id, patch);
    setBusy(null);
    if (res.ok) {
      onPatch(patch);
      toast("Saved");
    } else toast(res.error, "bad");
  }

  async function run(key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: () => void, message: string) {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    setConfirm(null);
    if (res.ok) {
      done();
      toast(message);
    } else toast(res.error ?? "Failed", "bad");
  }

  // Ctrl/Cmd+S saves
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { kind } = parseJid(row.whatsappNumber);

  return (
    <>
      <Drawer
        open
        onClose={onClose}
        title={row.name}
        subtitle={
          <>
            {prettyNumber(row.whatsappNumber)} {kind === "lid" && <Pill tone="info">Linked ID</Pill>}
          </>
        }
        footer={
          <>
            <button className="btn" onClick={onClose}>
              Close
            </button>
            <button className="btn btn-primary" onClick={save} disabled={!dirty || !valid || !!busy}>
              {busy === "save" ? "Saving…" : "Save changes"}
            </button>
          </>
        }
      >
        <div className="section">
          <h3>Profile</h3>
          <div className="field">
            <label htmlFor="u-name">Name</label>
            <input id="u-name" className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="row between">
            <div>
              <div style={{ fontWeight: 600 }}>Active</div>
              <div className="cell-sub">Inactive users get no reminders</div>
            </div>
            <span className="switch">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} aria-label="Active" />
              <i />
            </span>
          </div>
          <div className="row between small muted">
            <span>{orders} successful order{orders === 1 ? "" : "s"}</span>
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                navigator.clipboard?.writeText(row.whatsappNumber.split("@")[0]);
                toast("Number copied");
              }}
            >
              <Icon name="copy" size={14} /> Copy number
            </button>
          </div>
        </div>

        <div className="section">
          <h3>Reminders</h3>
          <Reminder label="Lunch" on={lunchOn} time={lunch} presets={LUNCH_PRESETS} onToggle={setLunchOn} onTime={setLunch} />
          <Reminder label="Dinner" on={dinnerOn} time={dinner} presets={DINNER_PRESETS} onToggle={setDinnerOn} onTime={setDinner} />
          <p className="cell-sub">Changing a time lets it fire again today. Times follow the bot server’s clock.</p>
        </div>

        <div className="section">
          <h3>DineEase login</h3>
          <div className="row between">
            <div>
              <div style={{ fontWeight: 600 }}>{row.dineEaseUsername ?? "Not set"}</div>
              <div className="cell-sub">{row.hasCredentials ? "Password saved" : "No password saved"}</div>
            </div>
            {(row.dineEaseUsername || row.hasCredentials) && (
              <button className="btn btn-sm btn-danger" onClick={() => setConfirm("creds")} disabled={!!busy}>
                Clear
              </button>
            )}
          </div>
          {row.dupe && <Pill tone="warn">Another user has this DineEase ID</Pill>}
        </div>

        <div className="section">
          <h3>Conversation</h3>
          <div className="row between">
            <div>
              <StateLabel state={row.state} />
              <div className="cell-sub" style={{ marginTop: 4 }} suppressHydrationWarning>
                {row.state === "IDLE" ? "Not mid-order" : row.state.replace(/_/g, " ").toLowerCase()} · updated {ago(row.stateUpdatedAt)}
              </div>
            </div>
            <button
              className="btn btn-sm"
              disabled={row.state === "IDLE" || !!busy}
              onClick={() =>
                run(
                  "reset",
                  () => resetEmployeeConversation(row.id),
                  () => onPatch({ state: "IDLE", stateUpdatedAt: new Date().toISOString() }),
                  "Conversation reset",
                )
              }
            >
              {busy === "reset" ? "Resetting…" : "Reset"}
            </button>
          </div>
        </div>

        <div className="section">
          <h3>Danger zone</h3>
          <div className="danger-zone">
            <div className="small muted">
              Deletes this user, all their orders and their conversation. Handy for removing duplicates.
            </div>
            <button className="btn btn-danger" onClick={() => setConfirm("delete")} disabled={!!busy}>
              <Icon name="trash" size={16} /> Delete user
            </button>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={confirm === "creds"}
        title="Clear DineEase login?"
        body={`${row.name} will be asked for their Employee ID and password again the next time they message the bot.`}
        confirmLabel="Clear login"
        busy={busy === "creds"}
        onCancel={() => setConfirm(null)}
        onConfirm={() =>
          run(
            "creds",
            () => clearEmployeeCredentials(row.id),
            () => onPatch({ dineEaseUsername: null, hasCredentials: false, dupe: false, state: "IDLE" }),
            "Login cleared",
          )
        }
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title={`Delete ${row.name}?`}
        body="This permanently removes the user, their orders and their conversation. It can’t be undone."
        confirmLabel="Delete user"
        requireText="delete"
        busy={busy === "delete"}
        onCancel={() => setConfirm(null)}
        onConfirm={() => run("delete", () => deleteEmployee(row.id), onDeleted, "User deleted")}
      />
    </>
  );
}
