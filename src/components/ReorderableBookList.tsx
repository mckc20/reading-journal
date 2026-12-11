import {
  DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors,
} from "@dnd-kit/core";
import {
  SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import type { ReactNode } from "react";
import { BookCover } from "@/components/reading-journal/BookCover";
import { ReorderableListRow } from "@/components/ReorderableListRow";

interface ReorderableBook {
  id: string;
  title: string;
  author: string;
  cover?: string | null;
  thumbnail?: ReactNode;
  kindLabel?: string;
}

export function ReorderableBookList({ books, disabled, onReorder, onRemove, renderDetails, label = "Selected books" }: {
  books: readonly ReorderableBook[];
  disabled?: boolean;
  onReorder: (ids: string[]) => void;
  onRemove: (id: string, byKeyboard: boolean) => void;
  renderDetails?: (index: number) => ReactNode;
  label?: string;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = books.map(book => book.id);

  if (!books.length) return null;

  return <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => {
    if (!over || active.id === over.id) return;
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from >= 0 && to >= 0) onReorder(arrayMove(ids, from, to));
  }}>
    <SortableContext items={ids} strategy={verticalListSortingStrategy}>
      <ul aria-label={label} className="space-y-2">
        {books.map((book, index) => (
          <ReorderableListRow key={book.id} id={book.id} title={book.title} disabled={disabled}
            thumbnail={book.thumbnail ?? <BookCover src={book.cover} title={book.title} className="w-8 shrink-0" decorative />}
            actions={renderDetails?.(index)} onRemove={(byKeyboard) => onRemove(book.id, byKeyboard)}>
            <p className="text-xs text-muted-foreground">{book.kindLabel && `${book.kindLabel} · `}{book.author || "Unknown author"}</p>
          </ReorderableListRow>
        ))}
      </ul>
    </SortableContext>
  </DndContext>;
}
