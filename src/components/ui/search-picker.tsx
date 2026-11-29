import type { ComponentPropsWithoutRef, Ref } from "react";
import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export const searchPickerResultsClassName = "max-h-[min(12rem,45dvh)] min-w-0 overflow-y-auto rounded-lg border bg-popover p-1 shadow-sm";
export const searchPickerRowClassName = "flex min-w-0 cursor-pointer items-center gap-3 rounded-md px-2 py-2 hover:bg-muted";

export function SearchPickerInput({ inputRef, className, ...props }: Omit<ComponentPropsWithoutRef<typeof Input>, "type" | "onKeyDown"> & {
  inputRef?: Ref<HTMLInputElement>;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input {...props} ref={inputRef} type="search" className={cn("min-w-0 pl-9", className)}
        onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }} />
    </div>
  );
}
