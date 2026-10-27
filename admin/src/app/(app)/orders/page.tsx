import { Empty } from "@/components/Bits";
import { loadAll } from "@/lib/data";
import { OrdersView } from "./orders-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ s?: string }> }) {
  const { s } = await searchParams;
  const status = ["SUCCESS", "FAILED", "CANCELLED"].includes(s ?? "") ? (s as string) : "ALL";

  try {
    const { bookings } = await loadAll();
    return <OrdersView initial={bookings} initialStatus={status} />;
  } catch (e) {
    return (
      <div className="card">
        <Empty title="Couldn’t load orders">{e instanceof Error ? e.message : "Unknown error"}</Empty>
      </div>
    );
  }
}
