import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Clock3, Info, LogOut, MessageSquare, Settings, Sparkles, Target, UserRound, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import LoadingIndicator from "@/components/LoadingIndicator";
import { Dialog as DialogPrimitive } from "radix-ui";
import { ProfileActions } from "@/components/profile/ProfileActions";
import { ProfileAvatar } from "@/components/profile/ProfileAvatar";
import { Button } from "@/components/ui/button";
import { DialogOverlay } from "@/components/ui/dialog";
import { useDialogVisualViewport } from "@/hooks/useDialogVisualViewport";
import { useUnreadChatNotifications } from "@/hooks/useUnreadChatNotifications";
import { useSheetSwipeToClose } from "@/hooks/useSheetSwipeToClose";
import { useAuth, useProfile } from "@/context";
import type { SettingsTab } from "@/pages/Settings";

const Profile = lazy(() => import("@/pages/Profile"));
const Changelog = lazy(() => import("@/pages/Changelog"));
const About = lazy(async () => ({ default: (await import("@/pages/Settings")).AboutSettings }));
const ProfileEditor = lazy(async () => ({ default: (await import("@/pages/Settings")).ProfileSettings }));
const SettingsPanel = lazy(async () => ({ default: (await import("@/pages/Settings")).SettingsPanel }));
const SettingsSection = lazy(async () => ({ default: (await import("@/pages/Settings")).SettingsTabContent }));
const Messages = lazy(async () => ({ default: (await import("@/components/groups/GroupsManager")).GroupsManager }));

const ReadingHistory = lazy(() => import("@/pages/ReadingHistory"));
const WrapUps = lazy(() => import("@/pages/WrapUps"));
const GoalsPlans = lazy(() => import("@/pages/GoalsPlans"));

const panelLinks = [
  { view: "Profile", icon: UserRound },
  { view: "Reading History", icon: Clock3 },
  { view: "Goals & Plans", icon: Target },
  { view: "Wrap-Ups", icon: Sparkles },
  { view: "Messages", icon: MessageSquare },
  { view: "Settings", icon: Settings },
  { view: "About", icon: Info },
] as const;
type PanelView = (typeof panelLinks)[number]["view"] | "Account" | "Changelog" | "Edit profile" | "Settings section" | "Message user";

export interface ProfilePanelRequest {
  view: "Edit profile" | "Account preferences";
}

export default function ProfilePanel({ request }: { request?: ProfilePanelRequest } = {}) {
  const { profile } = useProfile();
  const unreadMessages = useUnreadChatNotifications();
  const unreadId = useId();
  const { signOut, user } = useAuth();
  const { key: locationKey } = useLocation();
  const previousLocation = useRef(locationKey);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const [sheetReady, setSheetReady] = useState(false);
  const [open, setOpen] = useState(false);
  const fitViewport = useDialogVisualViewport(open);
  const attachSheet = useCallback((element: HTMLDivElement | null) => {
    sheetRef.current = element;
    setSheetReady(Boolean(element));
    fitViewport(element);
  }, [fitViewport]);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const closePanel = useCallback(() => setOpen(false), []);
  useSheetSwipeToClose({ sheetRef, close: closePanel, enabled: open && sheetReady });
  const [editorBack, setEditorBack] = useState<"Account" | "Profile">("Account");
  const [settingsBack, setSettingsBack] = useState<"Account" | "Profile" | "Settings">("Settings");
  const [settingsSection, setSettingsSection] = useState<{ tab: SettingsTab; label: string }>();
  const [messageUser, setMessageUser] = useState("");
  const [messageQuery, setMessageQuery] = useState("");
  const [view, setView] = useState<PanelView>("Account");
  const [historyHeader, setHistoryHeader] = useState<HTMLDivElement | null>(null);
  const [transition, setTransition] = useState<{ previous: PanelView; direction: "forward" | "back" } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState("");
  const fullName = [profile?.first_name?.trim(), profile?.last_name?.trim()].filter(Boolean).join(" ");
  const name = profile?.display_name?.trim() || fullName || profile?.username || user?.email || "Profile";

  useEffect(() => {
    if (previousLocation.current === locationKey) return;
    previousLocation.current = locationKey;
    setOpen(false);
  }, [locationKey]);

  useEffect(() => {
    if (!request) return;
    if (request.view === "Edit profile") {
      setEditorBack("Account");
      setView("Edit profile");
    } else {
      setSettingsBack("Account");
      setSettingsSection({ tab: "account-preferences", label: "Account preferences" });
      setView("Settings section");
    }
    setTransition(null);
    setOpen(true);
  }, [request]);

  useEffect(() => {
    if (open) titleRef.current?.focus({ preventScroll: true });
  }, [open, view]);

  useEffect(() => {
    if (!transition) return;
    const timeout = window.setTimeout(() => setTransition(null), 365);
    return () => window.clearTimeout(timeout);
  }, [transition]);

  function openView(next: PanelView, direction: "forward" | "back" = "forward") {
    if (next === view) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setTransition(reducedMotion ? null : { previous: view, direction });
    setView(next);
  }

  const TitleIcon = view === "About" ? Info : undefined;

  async function logOut() {
    setError("");
    setSigningOut(true);
    try {
      const { error: signOutError } = await signOut();
      if (signOutError) throw signOutError;
    } catch {
      setError("Could not log out. Please try again.");
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => {
      if (next) {
        setView("Account");
        setMessageQuery("");
        setTransition(null);
        setError("");
      }
      setOpen(next);
    }}>
      <DialogPrimitive.Trigger asChild>
        <Button type="button" variant="ghost" size="icon-lg" className="rj-profile-trigger relative rounded-full" aria-label="Open profile panel" aria-describedby={unreadMessages ? unreadId : undefined}>
          <ProfileAvatar profile={profile} email={user?.email} className="size-8 text-xs" />
          {unreadMessages && (
            <>
              <span aria-hidden="true" className="pointer-events-none absolute top-1 right-1 size-2.5 rounded-full bg-red-500 ring-2 ring-background" />
              <span id={unreadId} className="sr-only">New messages</span>
            </>
          )}
        </Button>
      </DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogOverlay />
        <DialogPrimitive.Content
          ref={attachSheet}
          data-editing-profile={view === "Edit profile" || undefined}
          aria-describedby={undefined}
          className="rj-profile-panel fixed inset-x-0 bottom-0 top-[calc(8px+env(safe-area-inset-top))] z-50 flex flex-col overflow-hidden rounded-t-3xl bg-background px-5 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-foreground outline-none md:inset-y-3 md:right-3 md:left-auto md:w-[28rem] md:rounded-3xl md:shadow-[var(--shadow-popover)]"
        >
          <div className="relative mb-3 flex min-h-11 shrink-0 items-center justify-center px-11 max-md:touch-none">
            <div className="absolute left-0 flex items-center">
              {view === "Account" ? (
                <DialogPrimitive.Close asChild>
                  <Button type="button" variant="ghost" size="icon-lg" aria-label="Close account panel">
                    <X className="size-5" aria-hidden="true" />
                  </Button>
                </DialogPrimitive.Close>
              ) : (
                <Button type="button" variant="ghost" size="icon-lg" aria-label="Back" onClick={() => {
                  if (view === "Changelog") {
                    openView("About", "back");
                  } else if (view === "Edit profile") {
                    openView(editorBack, "back");
                  } else if (view === "Settings section") {
                    openView(settingsBack, "back");
                  } else if (view === "Message user") {
                    openView("Messages", "back");
                  } else {
                    openView("Account", "back");
                  }
                }}>
                  <ChevronLeft className="size-5" aria-hidden="true" />
                </Button>
              )}
            </div>
            <DialogPrimitive.Title ref={titleRef} tabIndex={-1} className="flex items-center justify-center gap-2 text-center font-['DM_Sans_Variable',sans-serif] text-sm font-medium outline-none">
              {TitleIcon && <TitleIcon className="size-4 shrink-0" aria-hidden="true" />}
              {view === "Settings section" ? settingsSection?.label : view === "Message user" ? messageUser : view}
            </DialogPrimitive.Title>
            {view === "Reading History" && <div ref={setHistoryHeader} className="absolute right-0" />}
            {view === "Profile" && (
              <div className="absolute right-0">
                <ProfileActions
                  onEdit={() => {
                    setEditorBack("Profile");
                    openView("Edit profile");
                  }}
                  onPreferences={() => {
                    setSettingsBack("Profile");
                    setSettingsSection({ tab: "account-preferences", label: "Account preferences" });
                    openView("Settings section");
                  }}
                />
              </div>
            )}
          </div>
          <div className="relative -mx-5 grid min-h-0 flex-1 overflow-hidden" data-direction={transition?.direction}>
            {(transition ? [transition.previous, view] : [view]).map((screen) => {
              const outgoing = screen !== view;
              return (
                <div
                  key={screen}
                  className={`relative rj-profile-view col-start-1 row-start-1 min-h-0 min-w-0 bg-background ${screen === "Edit profile" ? "" : "px-5"}`}
                  data-motion={transition ? outgoing ? "outgoing" : "incoming" : undefined}
                  ref={(element) => { if (element) element.inert = outgoing; }}
                  aria-hidden={outgoing || undefined}
                >
                  {screen === "Account" ? (
                    <div className="h-full min-h-0 space-y-4 overflow-y-auto overscroll-contain">
                      <div className="rounded-2xl bg-card p-4">
                        <div className="flex items-center gap-3">
                          <ProfileAvatar profile={profile} email={user?.email} className="size-12 shrink-0" />
                          <p className="min-w-0 flex-1 wrap-anywhere font-['DM_Sans_Variable',sans-serif] text-base font-semibold leading-tight">{name}</p>
                          <Button type="button" variant="ghost" size="icon-lg" className="shrink-0" aria-label="Log out" title="Log out"
                            aria-busy={signingOut} disabled={signingOut} onClick={() => void logOut()}>
                            <LogOut aria-hidden="true" />
                          </Button>
                        </div>
                        {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
                      </div>
                      <nav aria-label="Profile panel" className="flex flex-col gap-1">
                        {panelLinks.map(({ view: destination, icon: Icon }) => (
                          <Button
                            key={destination}
                            type="button"
                            aria-label={destination}
                            aria-describedby={destination === "Messages" && unreadMessages ? `${unreadId}-row` : undefined}
                            variant="ghost"
                            className={`h-12 w-full justify-start gap-3 rounded-xl px-4${destination === "About" ? " mt-12" : ""}`}
                            onClick={() => {
                              if (destination === "Messages") setMessageQuery("");
                              openView(destination);
                            }}
                          >
                            <Icon aria-hidden="true" />
                            {destination}
                            <span className="ml-auto flex items-center gap-2">
                              {destination === "Messages" && unreadMessages && (
                                <>
                                  <span aria-hidden="true" className="size-2.5 rounded-full bg-red-500" />
                                  <span id={`${unreadId}-row`} className="sr-only">New messages</span>
                                </>
                              )}
                              <ChevronRight aria-hidden="true" />
                            </span>
                          </Button>
                        ))}
                      </nav>
                    </div>
                  ) : (
                    <div data-panel-scroll className={screen === "Messages" || screen === "Edit profile" ? "h-full min-h-0 overflow-hidden" : "h-full min-h-0 overflow-y-auto overscroll-contain px-1"}>
                      <Suspense fallback={<LoadingIndicator label={`Loading ${screen.toLowerCase()}…`} />}>
                        {screen === "Profile" && <Profile embedded onOpenDetail={closePanel} />}
                        {screen === "Reading History" && <ReadingHistory embedded headerActionTarget={historyHeader} />}
                        {screen === "Wrap-Ups" && <WrapUps embedded />}
                        {screen === "Goals & Plans" && <GoalsPlans embedded />}
                        {screen === "Messages" && <Messages embedded initialQuery={messageQuery} onOpenUser={(profile, query) => {
                          setMessageUser(profile.username ?? "");
                          setMessageQuery(query);
                          openView("Message user");
                        }} />}
                        {screen === "Edit profile" && <ProfileEditor />}
                        {screen === "Settings" && <SettingsPanel onSelect={(tab, label) => {
                          setSettingsBack("Settings");
                          setSettingsSection({ tab, label });
                          openView("Settings section");
                        }} />}
                        {screen === "Settings section" && settingsSection && <SettingsSection tab={settingsSection.tab} embedded />}
                        {screen === "About" && <About onOpenChangelog={() => openView("Changelog")} />}
                        {screen === "Changelog" && <Changelog onOpenAbout={() => openView("About", "back")} />}
                      </Suspense>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
