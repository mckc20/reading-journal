import { PageHeader } from "@/components/design/PageHeader";
import LoadingIndicator from "@/components/LoadingIndicator";
import { useState } from "react";
import { LogOut } from "lucide-react";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ProfileActions } from "@/components/profile/ProfileActions";
import { ProfileFavoriteStatsSection } from "@/components/profile/FavoriteStats";
import type { ProfilePanelRequest } from "@/components/profile/ProfilePanel";
import { useAuth, useProfile } from "@/context";

function getDisplayName(
  profile: ReturnType<typeof useProfile>["profile"],
  email?: string | null,
): string {
  if (profile?.display_name?.trim()) return profile.display_name.trim();

  const name = [profile?.first_name, profile?.last_name]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");

  return name || email || "Profile";
}

export default function Profile({ embedded = false, onOpenDetail }: { embedded?: boolean; onOpenDetail?: () => void } = {}) {
  const [panelRequest, setPanelRequest] = useState<ProfilePanelRequest>();
  const { signOut, user } = useAuth();
  const { profile, loading, error } = useProfile();
  const displayName = getDisplayName(profile, user?.email);
  const details = [
    profile?.username ? { label: "Username", value: `@${profile.username}` } : null,
    profile?.bio ? { label: "Bio", value: profile.bio } : null,
    profile?.timezone ? { label: "Timezone", value: profile.timezone } : null,
    profile?.language ? { label: "Language", value: profile.language } : null,
  ].filter((item): item is { label: string; value: string } => Boolean(item));

  return (
    <div className="space-y-4">
      {!embedded && (
        <PageHeader title="Profile" profilePanelRequest={panelRequest} action={
          <ProfileActions
            onPreferences={() => setPanelRequest({ view: "Account preferences" })}
            onEdit={() => setPanelRequest({ view: "Edit profile" })}
          />
        } />
      )}
      {loading && <LoadingIndicator variant="inline" label="Loading profile..." />}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Card data-flat-panel-card>
        <CardHeader>
          <div className="flex items-center gap-4">
            <ProfileAvatar profile={profile} email={user?.email} className="h-16 w-16 text-lg" />
            <div className="min-w-0">
              <CardTitle className="truncate text-xl italic">{displayName}</CardTitle>
              {user?.email && <p className="truncate text-sm text-muted-foreground">{user.email}</p>}
            </div>
          </div>
        </CardHeader>

        {details.length > 0 && (
          <CardContent>
            <dl className="space-y-4">
              {details.map((item) => (
                <div key={item.label} className="grid gap-1 sm:grid-cols-[8rem_minmax(0,1fr)]">
                  <dt className="text-sm font-medium text-muted-foreground">{item.label}</dt>
                  <dd className="text-sm whitespace-pre-wrap">{item.value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        )}
      </Card>

      <ProfileFavoriteStatsSection favorites={profile ?? {}} onOpenDetail={onOpenDetail} />

      {!embedded && <div className="flex justify-end">
        <Button type="button" variant="destructive" onClick={() => void signOut()}>
          <LogOut className="mr-2 h-4 w-4" />
          Log out
        </Button>
      </div>}
    </div>
  );
}
