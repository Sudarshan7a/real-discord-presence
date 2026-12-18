import { Separator } from 'react-resizable-panels';

export function PaneSeparator({ id }: { id?: string }) {
  return (
    <Separator
      id={id}
      className="group relative w-px shrink-0 bg-border outline-none transition-colors data-[separator=hover]:bg-border-specular data-[separator=active]:bg-primary data-[separator=focus]:bg-primary focus-visible:ring-1 focus-visible:ring-ring"
    />
  );
}
