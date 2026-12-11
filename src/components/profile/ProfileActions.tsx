import { Pencil, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ProfileActions({ onPreferences, onEdit }: {
  onPreferences: () => void;
  onEdit: () => void;
}) {
  return (
    <div className="flex items-center">
      <Button type="button" variant="ghost" size="icon" aria-label="Account preferences" title="Account preferences" onClick={onPreferences}>
        <Settings aria-hidden="true" />
      </Button>
      <Button type="button" variant="ghost" size="icon" aria-label="Edit profile" title="Edit profile" onClick={onEdit}>
        <Pencil aria-hidden="true" />
      </Button>
    </div>
  );
}
