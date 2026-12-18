import { useState } from "react";
import { getAuthorInitials } from "@/lib/authorShelf";

export function AuthorPhoto({ name, photoUrl, className, loading }: {
  name: string;
  photoUrl?: string | null;
  className: string;
  loading?: "eager" | "lazy";
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  return (
    <div className={className} aria-hidden="true">
      {photoUrl && photoUrl !== failedUrl ? (
        <img src={photoUrl} alt="" loading={loading} className="size-full object-cover" onError={() => setFailedUrl(photoUrl)} />
      ) : getAuthorInitials(name)}
    </div>
  );
}
