import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { DerivedSeriesStatus } from "@/lib/seriesDetails";
import type { BookStatus as BookStatusType } from "@/types";

type ReadingStatus = BookStatusType | DerivedSeriesStatus;

const statusStyles: Record<ReadingStatus, { variant: "default" | "secondary" | "outline" | "destructive"; className?: string }> = {
  Wishlist: { variant: "outline" },
  "To Read": { variant: "outline" },
  "Up Next": { variant: "secondary", className: "border-primary/15 bg-primary/8 text-primary" },
  Reading: { variant: "default" },
  Paused: { variant: "secondary" },
  Finished: { variant: "outline", className: "border-primary/20 text-primary" },
  DNF: { variant: "destructive" },
  "Not Started": { variant: "outline" },
  Ongoing: { variant: "default" },
  Completed: { variant: "outline", className: "border-primary/20 text-primary" },
};

interface BookStatusProps {
  status: ReadingStatus;
  className?: string;
}

/** A semantic status badge; pages should not choose status colors themselves. */
export function BookStatus({ status, className }: BookStatusProps) {
  const style = statusStyles[status];
  return <Badge variant={style.variant} className={cn(style.className, className)}>{status}</Badge>;
}

export type { BookStatusProps };
