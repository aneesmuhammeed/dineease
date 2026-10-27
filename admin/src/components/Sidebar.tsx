"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";
import { ThemeToggle } from "./ThemeToggle";
import { logout } from "@/app/login/actions";

const items = [
  { href: "/", label: "Overview", icon: "grid" },
  { href: "/growth", label: "Growth", icon: "trend" },
  { href: "/users", label: "Users", icon: "users" },
  { href: "/orders", label: "Orders", icon: "receipt" },
];

export function Sidebar() {
  const path = usePathname();
  return (
    <aside className="side">
      <div className="brand">
        <div className="brand-mark">
          <Icon name="chat" size={16} />
        </div>
        <span>DineEase Admin</span>
      </div>
      <nav className="nav" aria-label="Main">
        {items.map((i) => {
          const active = i.href === "/" ? path === "/" : path.startsWith(i.href);
          return (
            <Link key={i.href} href={i.href} aria-current={active ? "page" : undefined}>
              <Icon name={i.icon} />
              <span>{i.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="side-foot">
        <ThemeToggle />
        <form action={logout}>
          <button type="submit">
            <Icon name="logout" />
            <span>Sign out</span>
          </button>
        </form>
      </div>
    </aside>
  );
}
