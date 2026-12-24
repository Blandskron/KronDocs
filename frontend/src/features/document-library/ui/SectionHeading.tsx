import { Badge } from "@/shared/ui/kds/Badge.tsx";

/** Título de una lista de la biblioteca con lo que hay cargado. */
export function SectionHeading({
  title,
  count,
}: {
  title?: string;
  count: string;
}) {
  return (
    <div className="library-heading">
      <h2>{title}</h2>
      <Badge>{count}</Badge>
    </div>
  );
}
