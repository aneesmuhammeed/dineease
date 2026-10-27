import Link from "next/link";
import { Pill, statusLabel, statusTone, Empty } from "@/components/Bits";
import { Icon } from "@/components/Icon";
import { getBotStatus, loadAll } from "@/lib/data";
import { fmtDateTime, fmtWeekday, istDay, rupee, todayIst } from "@/lib/format";
import type { BotStatus } from "@/lib/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Overview" };

function BotPill({ bot }: { bot: BotStatus }) {
  if (!bot) return null;
  if (bot.connected) return <Pill tone="ok" dot>WhatsApp connected</Pill>;
  if (bot.unreachable) return <Pill tone="warn" dot>Bot unreachable (asleep?)</Pill>;
  if (bot.hasQR) return <Pill tone="warn" dot>Needs QR scan</Pill>;
  return <Pill tone="bad" dot>WhatsApp disconnected</Pill>;
}

export default async function OverviewPage() {
  let data;
  try {
    data = await loadAll();
  } catch (e) {
    return (
      <>
        <div className="page-head">
          <div>
            <h1>Overview</h1>
          </div>
        </div>
        <div className="card">
          <Empty title="Couldn’t load data">{e instanceof Error ? e.message : "Unknown error"}</Empty>
        </div>
      </>
    );
  }

  const bot = await getBotStatus();
  const { employees, bookings } = data;
  const today = todayIst();

  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86_400_000);
    return { key: istDay(d), label: fmtWeekday(d), ok: 0, bad: 0 };
  });
  const byKey = new Map(days.map((d) => [d.key, d]));
  let weekRevenue = 0;
  let todayOk = 0;
  let todayBad = 0;
  for (const b of bookings) {
    const k = istDay(b.createdAt);
    const slot = byKey.get(k);
    if (slot) {
      if (b.status === "SUCCESS") {
        slot.ok++;
        weekRevenue += b.total;
      } else if (b.status === "FAILED") slot.bad++;
    }
    if (k === today) {
      if (b.status === "SUCCESS") todayOk++;
      else if (b.status === "FAILED") todayBad++;
    }
  }
  const weekOk = days.reduce((n, d) => n + d.ok, 0);
  const max = Math.max(1, ...days.map((d) => d.ok + d.bad));

  const active = employees.filter((e) => e.isActive).length;
  const lunchOn = employees.filter((e) => e.lunchReminderTime).length;
  const dinnerOn = employees.filter((e) => e.dinnerReminderTime).length;
  const dupes = employees.filter((e) => e.dupe).length;

  const attention = [
    todayBad && { href: "/orders?s=FAILED", tone: "bad" as const, title: `${todayBad} failed order${todayBad > 1 ? "s" : ""} today`, sub: "The portal rejected or timed out" },
    dupes && { href: "/users?f=dupes", tone: "warn" as const, title: `${dupes} users share a DineEase ID`, sub: "Likely the same person under two WhatsApp IDs" },
  ].filter(Boolean) as { href: string; tone: "warn" | "bad" | "info"; title: string; sub: string }[];

  const recent = bookings.slice(0, 6);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Overview</h1>
          <p>How the bot is doing right now.</p>
        </div>
        <BotPill bot={bot} />
      </div>

      <div className="stack">
        <div className="grid-4">
          <div className="card stat">
            <div className="stat-label">Users</div>
            <div className="stat-value num">{employees.length}</div>
            <div className="stat-sub">{active} active</div>
          </div>
          <div className="card stat">
            <div className="stat-label">Reminders on</div>
            <div className="stat-value num">{employees.filter((e) => e.lunchReminderTime || e.dinnerReminderTime).length}</div>
            <div className="stat-sub">
              {lunchOn} lunch · {dinnerOn} dinner
            </div>
          </div>
          <div className="card stat">
            <div className="stat-label">Orders today</div>
            <div className="stat-value num">{todayOk}</div>
            <div className="stat-sub">{todayBad ? `${todayBad} failed` : "none failed"}</div>
          </div>
          <div className="card stat">
            <div className="stat-label">Last 7 days</div>
            <div className="stat-value num">{weekOk}</div>
            <div className="stat-sub">{rupee(weekRevenue)} ordered</div>
          </div>
        </div>

        <div className="grid-2">
          <section className="card card-pad" aria-label="Orders in the last 7 days">
            <h2>Orders, last 7 days</h2>
            <div className="bars">
              {days.map((d) => (
                <div className="bar-col" key={d.key} title={`${d.ok} successful, ${d.bad} failed`}>
                  <span className="bar-n num">{d.ok + d.bad || ""}</span>
                  <div className="bar-stack">
                    <div style={{ flex: max - d.ok - d.bad }} />
                    {d.bad > 0 && <div className="bar-bad" style={{ flex: d.bad }} />}
                    {d.ok > 0 && <div className="bar-ok" style={{ flex: d.ok }} />}
                  </div>
                  <span className="bar-l">{d.label}</span>
                </div>
              ))}
            </div>
            <div className="row small muted" style={{ marginTop: 12, gap: 16 }}>
              <span className="row" style={{ gap: 6 }}><i className="dot" style={{ color: "var(--accent)" }} /> Successful</span>
              <span className="row" style={{ gap: 6 }}><i className="dot" style={{ color: "var(--bad)" }} /> Failed</span>
            </div>
          </section>

          <section className="card card-pad" aria-label="Needs attention">
            <h2>Needs attention</h2>
            {attention.length === 0 ? (
              <div className="ok-line">
                <span style={{ color: "var(--accent)" }}><Icon name="check" /></span>
                Nothing needs you right now.
              </div>
            ) : (
              <div className="attn">
                {attention.map((a) => (
                  <Link key={a.href} href={a.href}>
                    <span style={{ color: a.tone === "bad" ? "var(--bad)" : a.tone === "warn" ? "var(--warn)" : "var(--info)" }}>
                      <Icon name="alert" />
                    </span>
                    <span className="grow">
                      <div className="cell-main">{a.title}</div>
                      <div className="cell-sub">{a.sub}</div>
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="card card-pad" aria-label="Recent orders">
          <div className="row between" style={{ marginBottom: 6 }}>
            <h2 style={{ margin: 0 }}>Recent orders</h2>
            <Link href="/orders" className="small muted">View all →</Link>
          </div>
          {recent.length === 0 ? (
            <Empty title="No orders yet">Orders placed through the bot will show up here.</Empty>
          ) : (
            <div className="recent">
              {recent.map((b) => (
                <div key={b.id}>
                  <div>
                    <div className="cell-main">{b.food}</div>
                    <div className="cell-sub">{b.employeeName} · {fmtDateTime(b.createdAt)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <Pill tone={statusTone(b.status)}>{statusLabel(b.status)}</Pill>
                    <div className="cell-sub num">{rupee(b.total)}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  );
}
