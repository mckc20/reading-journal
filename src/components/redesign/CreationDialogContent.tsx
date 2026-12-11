import type { ComponentProps } from "react";
import type { LucideIcon } from "lucide-react";
import { DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useDialogVisualViewport } from "@/hooks/useDialogVisualViewport";
import { cn } from "@/lib/utils";
import "./book-form-dialog.css";

interface CreationDialogContentProps extends Pick<ComponentProps<typeof DialogContent>, "children" | "className" | "onOpenAutoFocus" | "onCloseAutoFocus"> {
  title: string;
  description: string;
  showDescriptionInfo?: boolean;
  icon: LucideIcon;
  fitVisualViewport?: boolean;
  closeDisabled?: boolean;
}

export function CreationDialogContent({ title, description, showDescriptionInfo, icon: Icon, className, children, onOpenAutoFocus, onCloseAutoFocus, fitVisualViewport = false, closeDisabled }: CreationDialogContentProps) {
  const dialog = useDialogVisualViewport(fitVisualViewport);
  return (
    <DialogContent ref={dialog} data-fit-visual-viewport={fitVisualViewport || undefined}
      className={cn("rj-book-form-dialog rj-creation-dialog", className)} closeDisabled={closeDisabled}
      onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus}>
      <header className="rj-book-form-heading">
        <span className="rj-book-form-icon" aria-hidden="true"><Icon size={24} /></span>
        <div>
          <DialogTitle info={showDescriptionInfo ? description : undefined}>{title}</DialogTitle>
          {!showDescriptionInfo && <DialogDescription className="sr-only">{description}</DialogDescription>}
        </div>
      </header>
      {children}
    </DialogContent>
  );
}
