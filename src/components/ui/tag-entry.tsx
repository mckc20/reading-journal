import type { ComponentPropsWithRef } from "react";
import { PlusCircle, X } from "lucide-react";
import { Input } from "@/components/ui/input";

export function TagEntryChip({ text, onRemove, disabled }: {
  text: string;
  onRemove: () => void;
  disabled?: boolean;
}) {
  return (
    <span className="inline-flex max-w-full items-center gap-1 rounded-full border bg-muted px-2.5 py-1 text-xs font-medium">
      <span className="min-w-0 wrap-anywhere">{text}</span>
      <button type="button" className="shrink-0" aria-label={`Remove ${text}`} disabled={disabled} onClick={onRemove}>
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </span>
  );
}

export function TagEntryInput({ input, suggestions, onAdd, addLabel, addDisabled }: {
  input: ComponentPropsWithRef<typeof Input> & { id: string };
  suggestions: string[];
  onAdd: () => void;
  addLabel: string;
  addDisabled: boolean;
}) {
  const listId = `${input.id}-options`;
  return (
    <div className="flex items-center gap-1 rounded-full border bg-background px-2 py-1">
      <button type="button" aria-label={addLabel} disabled={addDisabled}
        className="shrink-0 rounded-full p-1 text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
        onClick={onAdd}>
        <PlusCircle className="size-4" aria-hidden="true" />
      </button>
      <Input
        {...input}
        list={suggestions.length ? listId : undefined}
        autoComplete="off"
        className="h-6 w-24 border-0 bg-transparent p-0 text-base shadow-none focus-visible:ring-0 md:text-xs"
      />
      <datalist id={listId}>
        {suggestions.map((text) => <option key={text} value={text} />)}
      </datalist>
    </div>
  );
}
