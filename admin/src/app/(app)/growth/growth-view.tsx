"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { HBars, LineChart, VBars } from "@/components/Charts";
import { fmtClock, fmtDate, fmtWeekday, istDay, istHour, rupee } from "@/lib/format";
import type { Booking } from "@/lib/types";

type Emp = { id: number; hasCredentials: boolean; lunch: string | null; dinner: string | null };

const DAY = 86_400_000;
const RANGES = [7, 30, 90] as const;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WEEKDAY_FULL: Record<string, string> = { Mon: "Monday", Tue: "Tuesday", Wed: "Wednesday", Thu: "Thursday", Fri: "Friday", Sat: "Saturday", Sun: "Sunday" };

const hourLabel = (h: number) => `${h % 12 || 12}${h >= 12 ? "p" : "a"}`;
const hourLong = (h: number) => `${h % 12 || 12} ${h >= 12 ? "PM" : "AM"}`;

function Delta({ now, prev, unit = "%", points = false }: { now: number; prev: number | null; unit?: string; points?: boolean }) {
  if (prev == null) return <div className="stat-sub">No earlier period to compare</div>;
  const diff = points ? now - prev : prev === 0 ? null : ((now - prev) / prev) * 100;
  if (diff == null) return <div className="stat-sub">No earlier period to compare</div>;
  const r = Math.round(diff);
  const tone = r > 0 ? "var(--accent)" : r < 0 ? "var(--bad)" : "var(--muted)";
  return (
    <div className="stat-sub">
      <b style={{ color: tone }}>
        {r > 0 ? "+" : ""}
        {r}
        {points ? " pts" : unit}
      </b>{" "}
      vs previous period
    </div>
  );
}

export function GrowthView({ employees, bookings }: { employees: Emp[]; bookings: Booking[] }) {
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);

  const m = useMemo(() => {
    const n = range;
    const days = Array.from({ length: n }, (_, i) => {
      const d = new Date(Date.now() - (n - 1 - i) * DAY);
      return { key: istDay(d), label: fmtDate(d) };
    });
    const idx = new Map(days.map((d, i) => [d.key, i]));
    const firstKey = days[0].key;
    const prevFirst = istDay(Date.now() - (2 * n - 1) * DAY);

    const oldestKey = bookings.length ? istDay(bookings[bookings.length - 1].createdAt) : firstKey;
    const truncated = bookings.length >= 1000;
    const priorCovered = !truncated || oldestKey <= prevFirst;

    const ok = new Array(n).fill(0);
    const bad = new Array(n).fill(0);
    const revenue = new Array(n).fill(0);
    const active: Set<number>[] = Array.from({ length: n }, () => new Set());
    const meals = new Map<string, number>();
    const dishes = new Map<string, number>();
    const weekday = new Map<string, number>(WEEKDAYS.map((w) => [w, 0]));
    const hours = new Array(24).fill(0);
    const weekly = Math.min(12, Math.ceil(n / 7));
    const wOk = new Array(weekly).fill(0);
    const wBad = new Array(weekly).fill(0);

    const prev = { orders: 0, users: new Set<number>(), ok: 0, bad: 0, revenue: 0 };
    const firstOrder = new Map<number, string>();
    const orderedAll = new Set<number>();

    for (const b of bookings) {
      const key = istDay(b.createdAt);
      const success = b.status === "SUCCESS";
      if (success) {
        orderedAll.add(b.employeeId);
        const f = firstOrder.get(b.employeeId);
        if (!f || key < f) firstOrder.set(b.employeeId, key);
      }

      const i = idx.get(key);
      if (i === undefined) {
        if (key >= prevFirst && key < firstKey) {
          if (success) {
            prev.orders++;
            prev.users.add(b.employeeId);
            prev.ok++;
            prev.revenue += b.total;
          } else if (b.status === "FAILED") prev.bad++;
        }
        continue;
      }

      const w = Math.floor((n - 1 - i) / 7);
      if (success) {
        ok[i]++;
        revenue[i] += b.total;
        active[i].add(b.employeeId);
        meals.set(b.meal, (meals.get(b.meal) ?? 0) + 1);
        dishes.set(b.food, (dishes.get(b.food) ?? 0) + 1);
        const wd = fmtWeekday(b.createdAt);
        weekday.set(wd, (weekday.get(wd) ?? 0) + 1);
        hours[istHour(b.createdAt)]++;
        if (w < weekly) wOk[w]++;
      } else if (b.status === "FAILED") {
        bad[i]++;
        if (w < weekly) wBad[w]++;
      }
    }

    const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
    const users = new Set<number>();
    active.forEach((s) => s.forEach((u) => users.add(u)));

    // cumulative people who have placed at least one successful order
    const firsts = Array.from(firstOrder.values());
    let running = firsts.filter((k) => k < firstKey).length;
    const cumulative = days.map((d) => {
      running += firsts.filter((k) => k === d.key).length;
      return running;
    });
    const newOrderers = firsts.filter((k) => k >= firstKey).length;

    const rate = (o: number, bd: number) => (o + bd === 0 ? null : (o / (o + bd)) * 100);
    const weeklyLabels: string[] = [];
    const weeklyRate: (number | null)[] = [];
    for (let w = weekly - 1; w >= 0; w--) {
      const startIdx = Math.max(0, n - 1 - (w * 7 + 6));
      weeklyLabels.push(days[startIdx].label);
      weeklyRate.push(rate(wOk[w], wBad[w]));
    }

    const ordersN = sum(ok);
    const failedN = sum(bad);

    return {
      days,
      ok,
      bad,
      revenue,
      activeCounts: active.map((s) => s.size),
      cumulative,
      weeklyLabels,
      weeklyRate,
      meals: Array.from(meals.entries()).sort((a, b) => b[1] - a[1]),
      dishes: Array.from(dishes.entries()).sort((a, b) => b[1] - a[1]).slice(0, 6),
      weekday: WEEKDAYS.map((w) => ({ label: w, value: weekday.get(w) ?? 0 })),
      hours,
      ordersN,
      failedN,
      usersN: users.size,
      revenueN: sum(revenue),
      rateN: rate(ordersN, failedN),
      newOrderers,
      activeSet: users,
      orderedAllCount: orderedAll.size,
      prev: priorCovered
        ? {
            orders: prev.orders,
            users: prev.users.size,
            rate: rate(prev.ok, prev.bad),
            revenue: prev.revenue,
          }
        : null,
      truncated,
      oldestKey,
    };
  }, [bookings, range]);

  const dormant = employees.filter((e) => (e.lunch || e.dinner) && !m.activeSet.has(e.id)).length;

  const observations: string[] = [];
  const topDay = [...m.weekday].sort((a, b) => b.value - a.value)[0];
  if (topDay && topDay.value > 0) {
    observations.push(`${WEEKDAY_FULL[topDay.label]} is the busiest day, with ${topDay.value} order${topDay.value > 1 ? "s" : ""} (${Math.round((topDay.value / m.ordersN) * 100)}%).`);
  }
  const peakH = m.hours.reduce((best, v, h) => (v > m.hours[best] ? h : best), 0);
  if (m.hours[peakH] > 0) observations.push(`Most orders are placed around ${hourLong(peakH)} India time.`);
  if (m.dishes[0]) observations.push(`${m.dishes[0][0]} is the most ordered dish (${m.dishes[0][1]}).`);
  if (m.ordersN + m.failedN > 0) {
    observations.push(
      m.failedN === 0
        ? "No orders failed in this period."
        : `${m.failedN} order${m.failedN > 1 ? "s" : ""} failed (${Math.round((m.failedN / (m.ordersN + m.failedN)) * 100)}% of attempts).`,
    );
  }
  if (m.newOrderers > 0) observations.push(`${m.newOrderers} ${m.newOrderers > 1 ? "people" : "person"} placed their first order in this period.`);

  const registered = employees.length;
  const funnel = [
    { label: "Registered", value: registered },
    { label: "Saved DineEase login", value: employees.filter((e) => e.hasCredentials).length },
    { label: "Reminders on", value: employees.filter((e) => e.lunch || e.dinner).length },
    { label: "Ordered at least once", value: m.orderedAllCount },
  ].map((f) => ({ ...f, note: registered ? `${Math.round((f.value / registered) * 100)}%` : "" }));

  const timeCounts = (pick: (e: Emp) => string | null) => {
    const c = new Map<string, number>();
    for (const e of employees) {
      const t = pick(e);
      if (t) c.set(t, (c.get(t) ?? 0) + 1);
    }
    return Array.from(c.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([t, v]) => ({ label: fmtClock(t) ?? t, value: v }));
  };

  const labels = m.days.map((d) => d.label);
  const noOrders = m.ordersN + m.failedN === 0;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Growth</h1>
          <p>Trends and observations. Dates and hours are India time.</p>
        </div>
        <div className="chips" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button key={r} className="chip" aria-pressed={range === r} onClick={() => setRange(r)}>
              {r} days
            </button>
          ))}
        </div>
      </div>

      <div className="stack">
        {m.truncated && (
          <div className="notice">
            Based on the latest 1,000 orders (back to {fmtDate(m.oldestKey)}). Older orders aren’t included, so longer periods may look smaller than they were.
          </div>
        )}

        <div className="grid-4">
          <div className="card stat">
            <div className="stat-label">Orders</div>
            <div className="stat-value num">{m.ordersN}</div>
            <Delta now={m.ordersN} prev={m.prev ? m.prev.orders : null} />
          </div>
          <div className="card stat">
            <div className="stat-label">People ordering</div>
            <div className="stat-value num">{m.usersN}</div>
            <Delta now={m.usersN} prev={m.prev ? m.prev.users : null} />
          </div>
          <div className="card stat">
            <div className="stat-label">Success rate</div>
            <div className="stat-value num">{m.rateN == null ? "—" : `${Math.round(m.rateN)}%`}</div>
            {m.rateN != null && m.prev?.rate != null ? <Delta now={m.rateN} prev={m.prev.rate} points /> : <div className="stat-sub">{m.failedN} failed</div>}
          </div>
          <div className="card stat">
            <div className="stat-label">Ordered value</div>
            <div className="stat-value num">{rupee(m.revenueN)}</div>
            <Delta now={m.revenueN} prev={m.prev ? m.prev.revenue : null} />
          </div>
        </div>

        <section className="card card-pad" aria-label="Observations">
          <h2>Observations</h2>
          {observations.length === 0 ? (
            <div className="muted small">Not enough orders in this period to spot patterns.</div>
          ) : (
            <ul className="obs">
              {observations.map((o) => (
                <li key={o}>{o}</li>
              ))}
              {dormant > 0 && (
                <li>
                  {dormant} user{dormant > 1 ? "s" : ""} with reminders on didn’t order in this period.{" "}
                  <Link href="/users?f=reminders" className="link">
                    See users →
                  </Link>
                </li>
              )}
            </ul>
          )}
        </section>

        <section className="card card-pad" aria-label="Orders per day">
          <h2>Orders per day</h2>
          <LineChart
            label="Orders per day"
            labels={labels}
            series={[
              { name: "Successful", color: "var(--accent)", values: m.ok },
              { name: "Failed", color: "var(--bad)", values: m.bad },
            ]}
          />
        </section>

        <div className="grid-eq">
          <section className="card card-pad" aria-label="People ordering per day">
            <h2>People ordering per day</h2>
            <LineChart label="People ordering per day" labels={labels} series={[{ name: "People", color: "var(--info)", values: m.activeCounts }]} />
          </section>
          <section className="card card-pad" aria-label="Cumulative people who have ordered">
            <h2>People who have ordered (running total)</h2>
            <LineChart label="Running total of people who have ordered" labels={labels} series={[{ name: "People", color: "var(--accent)", values: m.cumulative }]} />
          </section>
        </div>

        <div className="grid-eq">
          <section className="card card-pad" aria-label="Ordered value per day">
            <h2>Ordered value per day</h2>
            <LineChart label="Ordered value per day" labels={labels} fmt={(v) => rupee(v)} series={[{ name: "Value", color: "var(--warn)", values: m.revenue }]} />
          </section>
          <section className="card card-pad" aria-label="Success rate by week">
            <h2>Success rate by week</h2>
            <LineChart
              label="Success rate by week"
              labels={m.weeklyLabels}
              max={100}
              area={false}
              fmt={(v) => `${Math.round(v)}%`}
              series={[{ name: "Success rate", color: "var(--accent)", values: m.weeklyRate }]}
            />
          </section>
        </div>

        <div className="grid-eq">
          <section className="card card-pad" aria-label="When orders are placed">
            <h2>When orders are placed (hour of day)</h2>
            {noOrders ? (
              <div className="muted small">No orders in this period.</div>
            ) : (
              <VBars
                items={m.hours.map((v, h) => ({ label: hourLabel(h), value: v, tip: `${hourLong(h)}: ${v} order${v === 1 ? "" : "s"}` }))}
                labelEvery={3}
              />
            )}
          </section>
          <section className="card card-pad" aria-label="Orders by weekday">
            <h2>Orders by weekday</h2>
            {noOrders ? <div className="muted small">No orders in this period.</div> : <VBars items={m.weekday} />}
          </section>
        </div>

        <div className="grid-eq">
          <section className="card card-pad" aria-label="Meal mix">
            <h2>Meal mix</h2>
            <HBars items={m.meals.map(([label, value]) => ({ label, value, note: `${Math.round((value / m.ordersN) * 100)}%` }))} empty="No orders in this period." />
          </section>
          <section className="card card-pad" aria-label="Top dishes">
            <h2>Top dishes</h2>
            <HBars items={m.dishes.map(([label, value]) => ({ label, value }))} empty="No orders in this period." />
          </section>
        </div>

        <div className="grid-eq">
          <section className="card card-pad" aria-label="Adoption funnel">
            <h2>Adoption (all time)</h2>
            <HBars items={funnel} total={Math.max(1, registered)} />
            <p className="cell-sub" style={{ marginTop: 10 }}>
              “Ordered at least once” only counts orders within the loaded history.
            </p>
          </section>
          <section className="card card-pad" aria-label="Reminder times in use">
            <h2>Reminder times in use</h2>
            <div className="stack" style={{ gap: 16 }}>
              <div>
                <div className="label" style={{ marginBottom: 6 }}>Lunch</div>
                <HBars items={timeCounts((e) => e.lunch)} empty="None set" />
              </div>
              <div>
                <div className="label" style={{ marginBottom: 6 }}>Dinner</div>
                <HBars items={timeCounts((e) => e.dinner)} empty="None set" />
              </div>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
