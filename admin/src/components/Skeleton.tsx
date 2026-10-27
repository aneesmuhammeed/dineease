import type { CSSProperties } from "react";

export function Skel({ w, h = 14, r, style }: { w?: number | string; h?: number; r?: number; style?: CSSProperties }) {
  return <div className="skel" style={{ width: w ?? "100%", height: h, borderRadius: r, ...style }} aria-hidden="true" />;
}

export function HeadSkel({ action }: { action?: boolean }) {
  return (
    <div className="page-head">
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <Skel w={150} h={26} />
        <Skel w={260} h={14} />
      </div>
      {action && <Skel w={110} h={36} r={9} />}
    </div>
  );
}

export function StatsSkel() {
  return (
    <div className="grid-4">
      {[0, 1, 2, 3].map((i) => (
        <div className="card stat" key={i} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <Skel w={80} h={13} />
          <Skel w={64} h={30} />
          <Skel w={110} h={12} />
        </div>
      ))}
    </div>
  );
}

export function CardSkel({ title = 140, h = 190 }: { title?: number; h?: number }) {
  return (
    <div className="card card-pad" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <Skel w={title} h={14} />
      <Skel h={h} r={10} />
    </div>
  );
}

export function TableSkel({ rows = 8, withToolbar = true }: { rows?: number; withToolbar?: boolean }) {
  return (
    <>
      {withToolbar && (
        <div className="toolbar">
          <Skel w={300} h={38} r={9} style={{ maxWidth: "100%" }} />
          <Skel w={90} h={32} r={999} />
          <Skel w={90} h={32} r={999} />
          <Skel w={110} h={32} r={999} />
        </div>
      )}
      <div className="card" style={{ padding: "6px 16px" }}>
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} style={{ display: "flex", gap: 24, alignItems: "center", padding: "14px 0", borderBottom: i === rows - 1 ? 0 : "1px solid var(--border)" }}>
            <div style={{ flex: "2 1 0", display: "flex", flexDirection: "column", gap: 7 }}>
              <Skel w="60%" h={14} />
              <Skel w="40%" h={11} />
            </div>
            <Skel w="14%" h={14} style={{ flex: "1 1 0" }} />
            <Skel w="12%" h={14} style={{ flex: "1 1 0" }} />
            <Skel w="12%" h={14} style={{ flex: "1 1 0" }} />
            <Skel w={56} h={22} r={999} />
          </div>
        ))}
      </div>
    </>
  );
}
