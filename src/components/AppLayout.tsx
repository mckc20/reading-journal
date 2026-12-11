import LoadingDialog from "@/components/LoadingDialog";
import LoadingIndicator from "@/components/LoadingIndicator";
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Link, matchPath, UNSAFE_LocationContext, useLocation, useNavigate, useNavigationType, useOutlet } from "react-router-dom";
import {
  BarChart3,
  Home,
  Library,
  Feather,
  type LucideIcon,
} from "lucide-react";
import readingJournalLogo from "@/assets/rj-logo-transparent.png";
import { addMenuOptions, CreateLauncher, type CreateDestination } from "@/components/redesign/HomeShell";
import "@/components/redesign/redesign.css";
import "@/components/redesign/app-theme.css";
import ProfilePanel from "@/components/profile/ProfilePanel";
import { SlidingIndicator } from "@/components/ui/sliding-indicator";
import { AuthorsProvider } from "@/context/AuthorsContext";
import { BooksProvider } from "@/context/BooksContext";
import { GenresProvider } from "@/context/GenresContext";
import { ProfileProvider } from "@/context/ProfileContext";
import { RecommendationsProvider } from "@/context/RecommendationsContext";
import { useAuth } from "@/context";
import { wishlistCollectionPath } from "@/lib/libraryCollections";
import { getLibraryTab } from "@/lib/libraryTabs";
import { cn } from "@/lib/utils";
import type { BookTitleSearchResult } from "@/lib/bookLookup";
import ReleaseNotesDialog from "./ReleaseNotesDialog";
import ReadingCelebration from "./ReadingCelebration";
import type { Book } from "@/types";
import type { RecommendationItem } from "@/types/recommendations";

const AddBookDialog = lazy(() => import("./AddBookDialog"));
const AddCollectionDialog = lazy(() => import("./AddCollectionDialog"));
const AddSeriesDialog = lazy(() => import("./AddSeriesDialog"));
const AddJournalEntryDialog = lazy(() => import("./AddJournalEntryDialog"));

export interface AppLayoutOutletContext {
  onAddBookClick: () => void;
  openAddBook: (options?: AddBookDialogLaunchOptions, trigger?: HTMLElement) => void;
  openAddJournalEntry: (options?: AddJournalEntryLaunchOptions, trigger?: HTMLElement) => void;
}

export interface AddBookDialogLaunchOptions {
  initialSeriesId?: string;
  initialVolumeNumber?: number;
  initialRecommendation?: RecommendationItem;
  initialCatalogBook?: BookTitleSearchResult;
  initiallyAddToWishlist?: boolean;
  collectionStatus?: Book["status"];
  initiallyFavorite?: boolean;
  editBook?: Book;
  duplicateBooks?: Book[];
  onCopiesSaved?: (books: Book[]) => void;
  onCancel?: () => void;
  onSaved?: (book: Book) => void;
  onWishlistSaved?: () => void;
  onCreated?: (book: Book, coverWarning?: string) => void;
}

type AddJournalEntryLaunchOptions = Pick<ComponentProps<typeof AddJournalEntryDialog>, "entity" | "initialBookId" | "initialTags" | "focusContent" | "onSaved">;

const phoneLayout = "(max-width: 767px)";
const reducedMotion = "(prefers-reduced-motion: reduce)";

type AppPage = {
  location: ReturnType<typeof useLocation>;
  navigationType: ReturnType<typeof useNavigationType>;
  outlet: ReturnType<typeof useOutlet>;
  detailLabel?: string;
};

type DetailPage = AppPage & {
  historyIndex: number;
  mountIndex: number;
};

const detailRoutes = [
  ["/books/:bookId", "Book details"],
  ["/books/recommendation/:candidateKey", "Book details"],
  ["/authors/:authorId", "Author details"],
  ["/series/:seriesId", "Series details"],
  ["/genres/:genreId", "Genre details"],
] as const;

function getDetailLabel(pathname: string) {
  if (matchPath("/authors/explore", pathname)) return;
  return detailRoutes.find(([path]) => matchPath(path, pathname))?.[1];
}

function transitionsBetweenPages(from: string, to: string) {
  return from !== to && !(getLibraryTab(from) && getLibraryTab(to)) && !getDetailLabel(from) && !getDetailLabel(to);
}

function supportsPageTransition() {
  return typeof document.startViewTransition === "function" && CSS.supports("selector(:active-view-transition)");
}

type NavLink = {
  to: string;
  label: string;
  icon: LucideIcon;
};

const primaryNavLinks: NavLink[] = [
  { to: "/", label: "Home", icon: Home },
  { to: "/library", label: "Library", icon: Library },
  { to: "/library/journal", label: "Journal", icon: Feather },
  { to: "/statistics", label: "Insights", icon: BarChart3 },
];

function hasPageHeader(pathname: string) {
  return pathname === "/" || /^\/(?:library\/journal|statistics|reading-history|wrap-ups|goals-plans|profile|settings|help|changelog)(?:\/|$)/.test(pathname);
}

function getPrimaryRoute(pathname: string) {
  if (matchPath("/books/recommendation/:candidateKey", pathname)) return "/";
  if (pathname === "/" || pathname === "/statistics") return pathname;
  if (pathname === "/library/journal" || pathname.startsWith("/journal/")) return "/library/journal";
  if (/^\/(library|books|series|authors|genres)(?:\/|$)/.test(pathname)) return "/library";
}

function AppLayoutContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const detailLabel = getDetailLabel(location.pathname);
  const [isPhone, setIsPhone] = useState(() => window.matchMedia(phoneLayout).matches);
  const useNativePageTransition = !isPhone && supportsPageTransition();
  const detailOverlayOpen = Boolean(detailLabel) && isPhone;
  const detailPages = useRef<DetailPage[]>([]);
  const lastPage = useRef<AppPage | null>(null);
  const underlayRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef<{ key: string; y: number; focus: HTMLElement | null } | null>(null);
  const previousScrollPath = useRef(location.pathname);
  const previousTransitionPath = useRef(location.pathname);
  const mainRef = useRef<HTMLElement>(null);
  const [addBookOpen, setAddBookOpen] = useState(false);
  const [addBookOptions, setAddBookOptions] = useState<AddBookDialogLaunchOptions | undefined>();
  const [journalEntryOptions, setJournalEntryOptions] = useState<AddJournalEntryLaunchOptions | undefined>();
  const [activeAddAction, setActiveAddAction] = useState<Exclude<CreateDestination, "book"> | null>(null);
  const addDialogStillOpen = useRef(false);
  const dialogReturnFocus = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    addDialogStillOpen.current = addBookOpen || activeAddAction !== null;
  }, [addBookOpen, activeAddAction]);

  const rememberDialogOpener = useCallback((trigger?: HTMLElement) => {
    if (trigger) {
      dialogReturnFocus.current = trigger;
      return;
    }
    const active = document.activeElement;
    // When one add form launches another, keep the opener outside the closing dialog.
    if (active instanceof HTMLElement && active.closest('[role="dialog"]') && dialogReturnFocus.current?.isConnected) return;
    dialogReturnFocus.current = active instanceof HTMLElement ? active : null;
  }, []);

  const openAddJournalEntry = useCallback((options?: AddJournalEntryLaunchOptions, trigger?: HTMLElement) => {
    rememberDialogOpener(trigger);
    setJournalEntryOptions(options);
    setActiveAddAction("entry");
  }, [rememberDialogOpener]);

  function restoreAddDialogFocus(event: Event) {
    // The loaded form must return to the original opener, not the removed loading shell.
    event.preventDefault();
    if (addDialogStillOpen.current) return;
    const trigger = dialogReturnFocus.current;
    if (trigger?.isConnected) trigger.focus();
    else mainRef.current?.focus();
  }

  const outlet = useOutlet({
    onAddBookClick: () => openAddBook(),
    openAddBook,
    openAddJournalEntry,
  } satisfies AppLayoutOutletContext);
  const page = { location, navigationType, outlet, detailLabel };
  // Keep the previous route's outlet and location together so its scroll and local state survive the sheet.
  const underlay = detailOverlayOpen && lastPage.current && !lastPage.current.detailLabel ? lastPage.current : null;
  const mainPage = detailOverlayOpen ? underlay : page;
  const historyIndex = window.history.state?.idx ?? 0;
  // Keep earlier detail sheets under the active one. Search and hash changes share a sheet.
  const previousDetails = detailPages.current.filter((detail) => detail.historyIndex < historyIndex);
  const lastDetail = detailPages.current[detailPages.current.length - 1];
  const currentDetail = [...detailPages.current].reverse().find((detail) =>
    detail.location.pathname === location.pathname && (
      detail === lastDetail ||
      (navigationType === "POP" && detail.mountIndex <= historyIndex && historyIndex <= detail.historyIndex)
    )
  );
  const overlays = detailOverlayOpen ? [
    ...previousDetails.filter((detail) => detail.mountIndex !== currentDetail?.mountIndex),
    { ...page, historyIndex, mountIndex: currentDetail?.mountIndex ?? historyIndex },
  ] : [];
  const mainIsMessages = mainPage?.location.pathname === "/messages";
  const mainIsLibrary = Boolean(mainPage && getLibraryTab(mainPage.location.pathname));

  useLayoutEffect(() => {
    const media = window.matchMedia(phoneLayout);
    const update = () => setIsPhone(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useLayoutEffect(() => {
    detailPages.current = overlays;
    if (!detailOverlayOpen) lastPage.current = page;
  });

  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return;

    const previousScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    return () => {
      window.history.scrollRestoration = previousScrollRestoration;
    };
  }, []);

  useLayoutEffect(() => {
    const previousPath = previousScrollPath.current;
    previousScrollPath.current = location.pathname;
    const background = underlayRef.current;
    if (detailOverlayOpen) {
      if (underlay && !savedScroll.current) {
        const active = document.activeElement;
        savedScroll.current = {
          key: underlay.location.key,
          y: window.scrollY,
          focus: active instanceof HTMLElement && background?.contains(active) ? active : null,
        };
      }
      if (background) background.inert = true;
      return;
    }

    if (background) background.inert = false;
    const previous = savedScroll.current;
    savedScroll.current = null;
    if (previous?.key === location.key) {
      window.scrollTo(0, previous.y);
      previous.focus?.focus({ preventScroll: true });
      return;
    }
    const previousTab = getLibraryTab(previousPath);
    const currentTab = getLibraryTab(location.pathname);
    if (previousTab && currentTab && previousTab !== currentTab) return;
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [detailOverlayOpen, location.pathname, underlay]);

  // Animate only the incoming content on phones so the fixed navigation stays live.
  useLayoutEffect(() => {
    const previousPath = previousTransitionPath.current;
    previousTransitionPath.current = location.pathname;
    if (useNativePageTransition || window.matchMedia(reducedMotion).matches ||
        !transitionsBetweenPages(previousPath, location.pathname)) return;
    const motion = mainRef.current?.animate([{ opacity: .55 }, { opacity: 1 }], {
      duration: 250,
      easing: "cubic-bezier(.22, .61, .36, 1)",
    });
    return () => motion?.cancel();
  }, [location.pathname, useNativePageTransition]);

  useLayoutEffect(() => {
    // Portalled dialogs and menus inherit the same colors as the signed-in UI.
    const root = document.documentElement;
    root.classList.add("rj-app-theme");
    return () => root.classList.remove("rj-app-theme");
  }, []);

  function openAddBook(options?: AddBookDialogLaunchOptions, trigger?: HTMLElement) {
    rememberDialogOpener(trigger);
    setAddBookOptions(options);
    setAddBookOpen(true);
  }

  function closeAddBook(open: boolean) {
    setAddBookOpen(open);
    if (!open) setAddBookOptions(undefined);
  }

  function handleAddedBook(book: Book) {
    const launchOptions = addBookOptions;
    launchOptions?.onSaved?.(book);
    if (!launchOptions?.onSaved) {
      if (book.status === "Wishlist") navigate(wishlistCollectionPath);
      else if (!launchOptions?.editBook) navigate(`/books/${book.id}`);
    }
  }

  function openAddDialog(action: CreateDestination, trigger: HTMLButtonElement) {
    dialogReturnFocus.current = trigger;
    if (action === "book") {
      setAddBookOptions(undefined);
      setAddBookOpen(true);
    } else if (action === "entry") {
      openAddJournalEntry(undefined, trigger);
    } else {
      setActiveAddAction(action);
    }
  }

  const addDialogTitle = addBookOpen ? (addBookOptions?.editBook ? "Edit book" : "Add book")
    : activeAddAction === "entry" ? "Add journal entry"
      : activeAddAction === "collection" ? "Add collection" : "Add book series";
  const addLauncher = <CreateLauncher options={addMenuOptions} onCreate={openAddDialog} opensDialog />;

  return (
    <>
      <div className={cn("rj-app min-h-svh bg-background text-foreground", mainIsLibrary && "rj-app--library", mainPage && hasPageHeader(mainPage.location.pathname) && "rj-app--page-heading", detailOverlayOpen && !underlay && "rj-app--detail")}>
        <div ref={underlayRef}>
          {mainPage && (
            <UNSAFE_LocationContext.Provider value={{ location: mainPage.location, navigationType: mainPage.navigationType }}>
              <a className="rj-skip-link" href="#app-content">Skip to content</a>
              <AppHeader pathname={mainPage.location.pathname} useNativePageTransition={useNativePageTransition}
                addLauncher={mainIsMessages ? addLauncher : undefined} />
              <main ref={mainRef} id="app-content" tabIndex={-1} className={cn("rj-transition-page", mainIsMessages ? "rj-app-messages" : "rj-app-content")}>
                <Suspense fallback={<LoadingIndicator variant="page" />}>
                  {mainPage.outlet}
                </Suspense>
              </main>
              {!mainIsMessages && (
                <div className="rj-floating-add">{addLauncher}</div>
              )}
            </UNSAFE_LocationContext.Provider>
          )}
        </div>
        {overlays.map((detail, index) => (
          <DetailOverlay
            key={`${detail.mountIndex}:${detail.location.pathname}`}
            detail={detail}
            active={index === overlays.length - 1}
          />
        ))}
      </div>

      <Suspense fallback={
        <LoadingDialog
          title={addDialogTitle}
          onOpenChange={(open) => {
            if (!open) {
              if (addBookOpen && activeAddAction === "collection") {
                addBookOptions?.onCancel?.();
                closeAddBook(false);
                return;
              }
              addDialogStillOpen.current = false;
              addBookOptions?.onCancel?.();
              closeAddBook(false);
              setActiveAddAction(null);
            }
          }}
          stillOpen={addDialogStillOpen}
          returnFocus={dialogReturnFocus}
        />
      }>
        {addBookOpen && (
          <AddBookDialog
            onCloseAutoFocus={restoreAddDialogFocus}
            open={addBookOpen}
            onOpenChange={closeAddBook}
            initialRecommendation={addBookOptions?.initialRecommendation}
            initialCatalogBook={addBookOptions?.initialCatalogBook}
            initiallyAddToWishlist={addBookOptions?.initiallyAddToWishlist}
            collectionStatus={addBookOptions?.collectionStatus}
            initiallyFavorite={addBookOptions?.initiallyFavorite}
            editBook={addBookOptions?.editBook}
            duplicateBooks={addBookOptions?.duplicateBooks}
            onCopiesSaved={addBookOptions?.onCopiesSaved}
            onCancel={addBookOptions?.onCancel}
            initialSeriesId={addBookOptions?.initialSeriesId}
            initialVolumeNumber={addBookOptions?.initialVolumeNumber}
            onSaved={handleAddedBook}
            onCreated={addBookOptions?.onCreated}
            onWishlistSaved={addBookOptions?.onWishlistSaved}
          />
        )}
        {activeAddAction === "collection" && (
          <AddCollectionDialog openAddBook={options => openAddBook(options, dialogReturnFocus.current ?? undefined)}
            onClose={() => setActiveAddAction(null)} onCloseAutoFocus={restoreAddDialogFocus} />
        )}
        {activeAddAction === "series" && (
          <AddSeriesDialog
            onCloseAutoFocus={restoreAddDialogFocus}
            open
            onOpenChange={(open) => !open && setActiveAddAction(null)}
            openAddBook={openAddBook}
            onSaved={(series) => navigate(`/series/${series.id}`)}
          />
        )}
        {activeAddAction === "entry" && (
          <AddJournalEntryDialog
            {...journalEntryOptions}
            onCloseAutoFocus={restoreAddDialogFocus}
            open
            onOpenChange={(open) => {
              if (!open) {
                setActiveAddAction(null);
                setJournalEntryOptions(undefined);
              }
            }}
            onSubmitSaved={(entry) => {
              if (!journalEntryOptions?.onSaved) {
                navigate(entry.public_id ? `/journal/${entry.public_id}` : "/library/journal");
              }
            }}
          />
        )}
      </Suspense>

      <ReleaseNotesDialog />
      <ReadingCelebration />
    </>
  );
}

function DetailOverlay({ detail, active }: { detail: DetailPage; active: boolean }) {
  const focusToRestore = useRef<HTMLElement | null>(null);

  const setLayer = useCallback((layer: HTMLDivElement | null) => {
    if (!layer) return;
    if (!active && !layer.inert && document.activeElement instanceof HTMLElement && layer.contains(document.activeElement)) {
      focusToRestore.current = document.activeElement;
    }
    const returning = active && layer.inert;
    layer.inert = !active;
    if (returning) {
      const target = focusToRestore.current;
      (target?.isConnected ? target : layer.querySelector<HTMLElement>(".rj-detail-sheet"))?.focus({ preventScroll: true });
      focusToRestore.current = null;
    }
  }, [active]);

  return (
    <div
      ref={setLayer}
      className="rj-detail-overlay"
      role={active ? "main" : undefined}
      aria-label={active ? detail.detailLabel : undefined}
      aria-hidden={!active || undefined}
    >
      <UNSAFE_LocationContext.Provider value={{ location: detail.location, navigationType: detail.navigationType }}>
        {detail.outlet}
      </UNSAFE_LocationContext.Provider>
    </div>
  );
}

function AppHeader({ pathname, addLauncher, useNativePageTransition }: {
  pathname: string;
  addLauncher?: ReactNode;
  useNativePageTransition: boolean;
}) {
  const activeRoute = getPrimaryRoute(pathname);
  const libraryTab = getLibraryTab(pathname);
  const isLibrary = Boolean(libraryTab);
  const usesPageHeader = hasPageHeader(pathname);
  const { search } = useLocation();
  const isCollectionDetail = libraryTab?.label === "Collections" && new URLSearchParams(search).has("collection");
  const transitionTo = (to: string) => useNativePageTransition && !window.matchMedia(reducedMotion).matches && transitionsBetweenPages(pathname, to);
  return (
    <div className="rj-app-header-wrap">
      <header className="rj-app-header">
        {pathname === "/messages" && <h1 className="rj-display text-[2.125rem] leading-[1.15]">Messages</h1>}
        {!isLibrary && !usesPageHeader && pathname !== "/messages" && <Link to="/" viewTransition={transitionTo("/")} className="rj-brand" aria-label="Reading Journal home">
          <img src={readingJournalLogo} alt="" />
          <span>Reading Journal</span>
        </Link>}
        <nav className="rj-navigation rj-tab-track" aria-label="Primary navigation">
          <SlidingIndicator />
          {primaryNavLinks.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} viewTransition={transitionTo(to)} aria-current={activeRoute === to ? "page" : undefined}>
              <Icon size={22} aria-hidden="true" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>
        {!isLibrary && !usesPageHeader && <div className="rj-header-actions">
          {addLauncher}
          <ProfilePanel />
        </div>}
        {isCollectionDetail && <div className="rj-library-profile"><ProfilePanel /></div>}
      </header>
    </div>
  );
}

export default function AppLayout() {
  const { user } = useAuth();
  return (
    <AuthorsProvider>
      <GenresProvider>
        <BooksProvider>
          <ProfileProvider>
            <RecommendationsProvider key={user?.id}>
              <AppLayoutContent />
            </RecommendationsProvider>
          </ProfileProvider>
        </BooksProvider>
      </GenresProvider>
    </AuthorsProvider>
  );
}
