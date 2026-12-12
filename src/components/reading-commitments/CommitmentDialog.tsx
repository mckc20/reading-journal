import { useState, type FormEvent, type ReactElement, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export type DialogActions = {
  saving: boolean;
  setSaving: (saving: boolean) => void;
  close: () => void;
  success: () => void;
};

export type ControlledCommitmentDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseAutoFocus?: (event: Event) => void;
};

export type CommitmentDialogLaunch = (ControlledCommitmentDialogProps & { trigger?: never }) | {
  trigger: ReactElement;
  open?: never;
  onOpenChange?: never;
  onCloseAutoFocus?: never;
};

export function CommitmentDialog({ trigger, open, onOpenChange, onCloseAutoFocus, title, description, children }: CommitmentDialogLaunch & {
  title: string;
  description: string;
  children: (actions: DialogActions) => ReactNode;
}) {
  const [internalOpen, setInternalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const setOpen = onOpenChange ?? setInternalOpen;

  return (
    <Dialog open={open ?? internalOpen} onOpenChange={next => {
      if (saving) return;
      setOpen(next);
    }}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-md" closeDisabled={saving} onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">{description}</DialogDescription>
        </DialogHeader>
        {children({ saving, setSaving, close: () => setOpen(false), success: () => setOpen(false) })}
      </DialogContent>
    </Dialog>
  );
}

export function CommitmentForm({ actions, onSave, children, submitLabel, submitDisabled = false, destructive = false }: {
  actions: DialogActions;
  onSave: () => Promise<void>;
  children?: ReactNode;
  submitLabel: string;
  submitDisabled?: boolean;
  destructive?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (actions.saving || submitDisabled) return;
    setError(null);
    actions.setSaving(true);
    try {
      await onSave();
      actions.success();
    } catch (failure) {
      const message = failure && typeof failure === "object" && "message" in failure ? failure.message : null;
      setError(typeof message === "string" && message ? message : "Something went wrong. Try again.");
    } finally {
      actions.setSaving(false);
    }
  }

  return (
    <form className="space-y-5" onSubmit={submit}>
      {children && <fieldset className="min-w-0 space-y-4 [&_[data-slot=input]]:min-h-11" disabled={actions.saving}>{children}</fieldset>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <DialogFooter>
        {!destructive && <Button type="button" variant="outline" disabled={actions.saving} onClick={actions.close}>Cancel</Button>}
        <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={actions.saving || submitDisabled}>
          {actions.saving ? (destructive ? "Removing…" : "Saving…") : submitLabel}
        </Button>
        {destructive && <Button type="button" variant="outline" disabled={actions.saving} onClick={actions.close}>Cancel</Button>}
      </DialogFooter>
    </form>
  );
}
