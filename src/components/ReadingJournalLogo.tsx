import logo from "@/assets/rj-logo-simple-transparent.png";
import { cn } from "@/lib/utils";

export default function ReadingJournalLogo({ className }: { className?: string }) {
  // The PNG's alpha channel supplies the shape. The theme supplies the color.
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block shrink-0 bg-primary [[data-color-theme=current]_&]:bg-[var(--rj-rose,var(--primary))]",
        className,
      )}
      style={{ mask: `url("${logo}") center / contain no-repeat` }}
    />
  );
}
