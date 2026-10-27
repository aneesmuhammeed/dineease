import { CardSkel, HeadSkel, StatsSkel } from "@/components/Skeleton";

// Shown while the Overview page fetches. Other tabs have their own loading.tsx.
export default function Loading() {
  return (
    <div role="status" aria-label="Loading overview">
      <HeadSkel />
      <div className="stack">
        <StatsSkel />
        <div className="grid-2">
          <CardSkel title={160} h={170} />
          <CardSkel title={120} h={170} />
        </div>
        <CardSkel title={110} h={150} />
      </div>
    </div>
  );
}
