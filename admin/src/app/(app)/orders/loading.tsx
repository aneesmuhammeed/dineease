import { HeadSkel, TableSkel } from "@/components/Skeleton";

export default function Loading() {
  return (
    <div role="status" aria-label="Loading orders">
      <HeadSkel action />
      <TableSkel />
    </div>
  );
}
