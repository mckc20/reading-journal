import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function NativeSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn("min-h-11 min-w-0 max-w-full overflow-hidden rounded-xl border border-input bg-surface px-3 text-base text-ellipsis text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50", className)}
      {...props}
    />
  );
}
