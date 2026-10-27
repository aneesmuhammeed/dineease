import { Empty } from "@/components/Bits";
import { loadAll } from "@/lib/data";
import { GrowthView } from "./growth-view";

export const dynamic = "force-dynamic";
export const metadata = { title: "Growth" };

export default async function GrowthPage() {
  try {
    const { employees, bookings } = await loadAll();
    const slim = employees.map((e) => ({
      id: e.id,
      hasCredentials: e.hasCredentials,
      lunch: e.lunchReminderTime,
      dinner: e.dinnerReminderTime,
    }));
    return <GrowthView employees={slim} bookings={bookings} />;
  } catch (e) {
    return (
      <div className="card">
        <Empty title="Couldn’t load data">{e instanceof Error ? e.message : "Unknown error"}</Empty>
      </div>
    );
  }
}
