import type { ReactNode } from "react";
import { AppHeading } from "@/components/design/Typography";
import ProfilePanel, { type ProfilePanelRequest } from "@/components/profile/ProfilePanel";
import { cn } from "@/lib/utils";

export function PageHeader({ title, info, id, action, className, headingClassName, showProfile = true, profilePanelRequest }: {
  title: ReactNode;
  info?: ReactNode;
  id?: string;
  action?: ReactNode;
  className?: string;
  headingClassName?: string;
  showProfile?: boolean;
  profilePanelRequest?: ProfilePanelRequest;
}) {
  return (
    <header className={cn("flex min-h-[98px] items-center justify-between gap-3 pt-[calc(26px+env(safe-area-inset-top))] pb-[22px]", className)} data-page-header>
      <div className="min-w-0">
        <AppHeading level={1} id={id} info={info} className={cn("wrap-anywhere text-[2.125rem] leading-[1.15]", headingClassName)}>
          {title}
        </AppHeading>
      </div>
      {(action || showProfile) && (
        <div className="flex shrink-0 items-center gap-1">
          {action}
          {showProfile && <ProfilePanel request={profilePanelRequest} />}
        </div>
      )}
    </header>
  );
}
