"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Empty, Pill, statusLabel, statusTone } from "@/components/Bits";
import { Icon } from "@/components/Icon";
import { useToast } from "@/components/Toast";
import { csvCell, fmtDate, fmtDateTime, istDay, rupee, todayIst } from "@/lib/format";
import type { Booking } from "@/lib/types";

const RANGES = [
  { key: "today", label: "Today", days: 1 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "all", label: "All", days: 0 },
] as const;

const STATUSES = ["ALL", "SUCCESS", "FAILED", "CANCELLED"] as const;
const PAGE = 50;

export function OrdersView({ initial, initialStatus }: { initial: Booking[]; initialStatus: string }) {
  const router = useRouter();
  const toast = useToast();
  const [refreshing, startRefresh] = useTransition();
  const [status, setStatus] = useState(initialStatus);
  const [meal, setMeal] = useState("ALL");
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>(initialStatus === "FAILED" ? "all" : "30d");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const searchRef = useRef<HTMLInputElement>(null);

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

  useEffect(() => setLimit(PAGE), [status, meal, range, q]);

  const meals = useMemo(() => Array.from(new Set(initial.map((b) => b.meal))).sort(), [initial]);

  const filtered = useMemo(() => {
    const days = RANGES.find((r) => r.key === range)!.days;
    const from = days === 0 ? "" : days === 1 ? todayIst() : istDay(Date.now() - (days - 1) * 86_400_000);
    const needle = q.trim().toLowerCase();
    return initial.filter(
      (b) =>
        (status === "ALL" || b.status === status) &&
        (meal === "ALL" || b.meal === meal) &&
        (!from || istDay(b.createdAt) >= from) &&
        (!needle ||
          b.employeeName.toLowerCase().includes(needle) ||
          (b.dineEaseId ?? "").toLowerCase().includes(needle) ||
          b.food.toLowerCase().includes(needle) ||
          (b.referenceId ?? "").toLowerCase().includes(needle)),
    );
  }, [initial, status, meal, range, q]);

  const total = filtered.reduce((n, b) => (b.status === "SUCCESS" ? n + b.total : n), 0);
  const shown = filtered.slice(0, limit);

  function exportCsv() {
    const head = ["Placed", "User", "DineEase ID", "Meal", "Food", "Pickup", "Reference", "Status", "Total"];
    const lines = filtered.map((b) =>
      [b.createdAt, b.employeeName, b.dineEaseId, b.meal, b.food, b.date.slice(0, 10), b.referenceId, b.status, b.total].map(csvCell).join(","),
    );
    const blob = new Blob(["﻿" + [head.map(csvCell).join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dineease-orders-${todayIst()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast(`Exported ${filtered.length} orders`);
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Orders</h1>
          <p>Every booking the bot has tried to place.</p>
        </div>
        <div className="row">
          <button className="btn" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())}>
            {refreshing ? <i className="spinner" aria-hidden="true" /> : <Icon name="refresh" size={16} />}
            {refreshing ? "Refreshing…" : "Refresh"}
          </button>
          <button className="btn" onClick={exportCsv} disabled={filtered.length === 0}>
            <Icon name="download" size={16} /> Export CSV
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="search">
          <Icon name="search" size={16} />
          <input
            ref={searchRef}
            className="input"
            placeholder="Search user, DineEase ID, food or reference"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search orders"
          />
          {!q && <span className="kbd">/</span>}
        </div>
        <div className="chips" role="group" aria-label="Status">
          {STATUSES.map((s) => (
            <button key={s} className="chip" aria-pressed={status === s} onClick={() => setStatus(s)}>
              {s === "ALL" ? "All" : statusLabel(s)}
            </button>
          ))}
        </div>
        <div className="chips" role="group" aria-label="Date range">
          {RANGES.map((r) => (
            <button key={r.key} className="chip" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
        {meals.length > 1 && (
          <select className="select" style={{ width: 150 }} value={meal} onChange={(e) => setMeal(e.target.value)} aria-label="Meal">
            <option value="ALL">All meals</option>
            {meals.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        )}
      </div>

      <div className="card">
        {filtered.length === 0 ? (
          <Empty title="No orders match">Try widening the date range or clearing filters.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="t">
              <thead>
                <tr>
                  <th>Placed</th>
                  <th>User</th>
                  <th>DineEase ID</th>
                  <th>Order</th>
                  <th className="hide-sm">Pickup</th>
                  <th className="hide-sm">Reference</th>
                  <th>Status</th>
                  <th className="r">Total</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => (
                  <tr key={b.id}>
                    <td className="num" style={{ whiteSpace: "nowrap" }}>{fmtDateTime(b.createdAt)}</td>
                    <td className="cell-main" style={{ whiteSpace: "nowrap" }}>{b.employeeName}</td>
                    <td className={b.dineEaseId ? "mono" : "muted"}>{b.dineEaseId ?? "—"}</td>
                    <td>
                      <div>{b.food}</div>
                      <div className="cell-sub">{b.meal}</div>
                    </td>
                    <td className="hide-sm num">{fmtDate(b.date)}</td>
                    <td className="hide-sm mono">{b.referenceId ?? "—"}</td>
                    <td>
                      <Pill tone={statusTone(b.status)}>{statusLabel(b.status)}</Pill>
                    </td>
                    <td className="r num">{rupee(b.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="foot-row">
          <span className="num">
            {filtered.length} order{filtered.length === 1 ? "" : "s"} · {rupee(total)} successful
          </span>
          {shown.length < filtered.length && (
            <button className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>
              Show {Math.min(PAGE, filtered.length - shown.length)} more
            </button>
          )}
        </div>
      </div>
      {initial.length >= 1000 && <p className="cell-sub" style={{ marginTop: 10 }}>Showing the latest 1,000 orders.</p>}
    </>
  );
}
