import type { ReactNode } from "react";
import { Sidebar } from "@/components/Sidebar";
import { requireAdmin } from "@/lib/auth";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  return (
    <div className="shell">
      <Sidebar />
      <main className="main">{children}</main>
    </div>
  );
}
