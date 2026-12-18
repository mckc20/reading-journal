import { useState, type ReactElement } from "react";
import { useForm } from "react-hook-form";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/lib/supabase";

interface SetPasswordFormValues {
  password: string;
  confirmPassword: string;
}

interface SetPasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trigger?: ReactElement;
}

export function SetPasswordForm() {
  const [success, setSuccess] = useState(false);
  const { register, handleSubmit, formState, setError, getValues } =
    useForm<SetPasswordFormValues>();

  const onSubmit = async (values: SetPasswordFormValues) => {
    const { error } = await supabase.auth.updateUser({ password: values.password });
    if (error) {
      setError("root", { message: error.message });
    } else {
      setSuccess(true);
    }
  };

  return (
    <>
    {success ? (
      <div className="py-4">
        <p className="text-sm text-muted-foreground">
          Password updated successfully. You can now sign in with your new password.
        </p>
      </div>
    ) : (
      <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-password">New password</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            {...register("password", {
              required: "Password is required",
              minLength: { value: 8, message: "Password must be at least 8 characters" },
            })}
          />
          {formState.errors.password && (
            <p className="text-sm text-destructive">{formState.errors.password.message}</p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-password">Confirm password</Label>
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            {...register("confirmPassword", {
              required: "Please confirm your password",
              validate: (value) =>
                value === getValues("password") || "Passwords do not match",
            })}
          />
          {formState.errors.confirmPassword && (
            <p className="text-sm text-destructive">
              {formState.errors.confirmPassword.message}
            </p>
          )}
        </div>
        {formState.errors.root && (
          <p className="text-sm text-destructive">{formState.errors.root.message}</p>
        )}
        <div className="flex justify-end">
          <Button type="submit" disabled={formState.isSubmitting} className="w-full">
            {formState.isSubmitting ? "Updating…" : "Set password"}
          </Button>
        </div>
      </form>
    )}
    </>
  );
}

export default function SetPasswordDialog({ open, onOpenChange, trigger }: SetPasswordDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
        </DialogHeader>
        {open && <SetPasswordForm />}
      </DialogContent>
    </Dialog>
  );
}
