import { Empty } from "@/components/Bits";
import { loadAll } from "@/lib/data";
import { UsersView, type Filter } from "./users-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Users" };

const FILTERS: Filter[] = ["all", "active", "reminders", "dupes"];

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const { f } = await searchParams;
  const initialFilter = FILTERS.includes(f as Filter) ? (f as Filter) : "all";

  try {
    const { employees, bookings } = await loadAll();
    const orderCounts: Record<number, number> = {};
    for (const b of bookings) if (b.status === "SUCCESS") orderCounts[b.employeeId] = (orderCounts[b.employeeId] ?? 0) + 1;
    return <UsersView initial={employees} orderCounts={orderCounts} initialFilter={initialFilter} />;
  } catch (e) {
    return (
      <div className="card">
        <Empty title="Couldn’t load users">{e instanceof Error ? e.message : "Unknown error"}</Empty>
      </div>
    );
  }
}
