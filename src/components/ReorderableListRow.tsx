import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ReorderableListRow({ id, title, thumbnail, children, actions, disabled, onRemove }: {
  id: string;
  title: string;
  thumbnail: ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  disabled?: boolean;
  onRemove: (byKeyboard: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled });

  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("flex flex-wrap items-center gap-1 rounded-lg border bg-card p-2 shadow-sm transition-shadow",
        isDragging && "relative z-10 shadow-lg")}>
      <button ref={setActivatorNodeRef} type="button" aria-label={`Reorder ${title}`} disabled={disabled}
        className="flex size-9 shrink-0 touch-none cursor-grab items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
        {...attributes} {...listeners}>
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      {thumbnail}
      <div className="min-w-0 flex-1 px-1 [overflow-wrap:anywhere]">
        <p className="text-sm font-medium">{title}</p>
        {children}
      </div>
      {actions}
      <button type="button" aria-label={`Remove ${title}`} disabled={disabled}
        className="flex size-9 shrink-0 items-center justify-center rounded-md text-destructive hover:bg-destructive/10"
        onClick={(event) => onRemove(event.detail === 0)}>
        <Trash2 className="size-4" aria-hidden="true" />
      </button>
    </li>
  );
}
