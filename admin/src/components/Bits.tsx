import type { ReactNode } from "react";

type Tone = "ok" | "warn" | "bad" | "info" | "muted";

export function Pill({ tone = "muted", dot, children }: { tone?: Tone; dot?: boolean; children: ReactNode }) {
  return (
    <span className={`pill ${tone === "muted" ? "" : `pill-${tone}`}`}>
      {dot && <i className="dot" />}
      {children}
    </span>
  );
}

export function statusTone(status: string): Tone {
  return status === "SUCCESS" ? "ok" : status === "FAILED" ? "bad" : "warn";
}

export const statusLabel = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function StateLabel({ state }: { state: string }) {
  if (state === "IDLE") return <Pill>Idle</Pill>;
  return (
    <Pill tone="info" dot>
      In chat
    </Pill>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}
