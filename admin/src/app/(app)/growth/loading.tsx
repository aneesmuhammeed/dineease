import { CardSkel, HeadSkel, StatsSkel } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading growth">
      <HeadSkel action />
      <div className="stack">
        <StatsSkel />
        <CardSkel title={110} h={110} />
        <CardSkel title={130} h={190} />
        <div className="grid-eq">
          <CardSkel title={150} h={170} />
          <CardSkel title={150} h={170} />
        </div>
      </div>
    </div>
  );
}
