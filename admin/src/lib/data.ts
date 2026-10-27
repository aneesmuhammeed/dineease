import "server-only";
import { db, isDemo } from "./db";
import { demoData } from "./demo";
import type { Booking, BotStatus, Employee } from "./types";

// Never select "dineEasePassword": the panel only needs to know whether one exists.
const EMPLOYEE_COLUMNS = "id,name,whatsappNumber,dineEaseUsername,isActive,lunchReminderTime,dinnerReminderTime";

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return (res.data ?? []) as T;
}

export async function loadAll(): Promise<{ employees: Employee[]; bookings: Booking[] }> {
  if (isDemo()) {
    // Optional: DEMO_DELAY_MS=1500 slows demo data down so loading states can be previewed.
    const delay = Number(process.env.DEMO_DELAY_MS ?? 0);
    if (delay > 0) await new Promise((r) => setTimeout(r, delay));
    return demoData();
  }

  const [emps, creds, states, books] = await Promise.all([
    db().from("Employee").select(EMPLOYEE_COLUMNS).order("id"),
    db().from("Employee").select("id").not("dineEasePassword", "is", null),
    db().from("ConversationState").select("employeeId,state,lastUpdatedAt"),
    db().from("Booking").select("*").order("createdAt", { ascending: false }).limit(1000),
  ]);

  const empRows = must<any[]>(emps, "Employees");
  const withCreds = new Set(must<{ id: number }[]>(creds, "Credentials").map((r) => r.id));
  const stateByEmp = new Map(must<any[]>(states, "Conversations").map((s) => [s.employeeId as number, s]));
  const bookingRows = must<any[]>(books, "Bookings");

  const userCounts = new Map<string, number>();
  for (const e of empRows) {
    const u = (e.dineEaseUsername ?? "").trim().toLowerCase();
    if (u) userCounts.set(u, (userCounts.get(u) ?? 0) + 1);
  }

  const now = Date.now();
  const employees: Employee[] = empRows.map((e) => {
    const s = stateByEmp.get(e.id);
    const state: string = s?.state ?? "IDLE";
    const updated: string | null = s?.lastUpdatedAt ?? null;
    const u = (e.dineEaseUsername ?? "").trim().toLowerCase();
    return {
      id: e.id,
      name: e.name,
      whatsappNumber: e.whatsappNumber,
      dineEaseUsername: e.dineEaseUsername,
      hasCredentials: withCreds.has(e.id),
      isActive: e.isActive,
      lunchReminderTime: e.lunchReminderTime,
      dinnerReminderTime: e.dinnerReminderTime,
      state,
      stateUpdatedAt: updated,
      dupe: !!u && (userCounts.get(u) ?? 0) > 1,
    };
  });

  const names = new Map(employees.map((e) => [e.id, e.name]));
  const dineIds = new Map(employees.map((e) => [e.id, e.dineEaseUsername]));
  const bookings: Booking[] = bookingRows.map((b) => ({
    id: b.id,
    employeeId: b.employeeId,
    employeeName: names.get(b.employeeId) ?? `User #${b.employeeId}`,
    dineEaseId: dineIds.get(b.employeeId) ?? null,
    date: b.date,
    meal: b.meal,
    food: b.food,
    quantity: b.quantity,
    total: b.total,
    referenceId: b.referenceId,
    status: b.status,
    createdAt: b.createdAt,
  }));

  return { employees, bookings };
}

/** Live WhatsApp status from the bot's own /status endpoint (optional). */
export async function getBotStatus(): Promise<BotStatus> {
  if (isDemo()) return { connected: true, uptime: 86_400 };
  const url = process.env.BOT_URL;
  if (!url) return null;
  try {
    const res = await fetch(url.replace(/\/$/, "") + "/status", {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    const j = await res.json();
    return { connected: !!j.connected, hasQR: !!j.hasQR, uptime: j.uptime };
  } catch {
    return { connected: false, unreachable: true };
  }
}
