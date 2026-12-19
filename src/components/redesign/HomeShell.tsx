import { useRef, useState, type ReactNode } from 'react';
import { Bell, Book, BookPlus, Compass, Feather, Home, LibraryBig, NotebookPen, Plus, UserRound, Layers, type LucideIcon } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Button } from '@/components/ui/button';
import ReadingJournalLogo from '@/components/ReadingJournalLogo';

export type HomeDestination = 'Home' | 'Library' | 'Journal' | 'Insights' | 'Profile';
export type CreateDestination = 'book' | 'entry' | 'series' | 'collection';
const destinations = [
  { name: 'Home', icon: Home }, { name: 'Library', icon: Book },
  { name: 'Journal', icon: Feather }, { name: 'Insights', icon: Compass },
  { name: 'Profile', icon: UserRound },
] as const;

export const addMenuOptions = [
  { value: 'collection', label: 'New collection', icon: LibraryBig },
  { value: 'series', label: 'New series', icon: Layers },
  { value: 'entry', label: 'New journal entry', icon: NotebookPen },
  { value: 'book', label: 'New book', icon: BookPlus },
] as const;

export function AddLauncher({ onCreate }: { onCreate: (destination: CreateDestination) => void }) {
  return <CreateLauncher options={addMenuOptions} onCreate={onCreate} />;
}

export function CreateLauncher<Action extends string>({ options, onCreate, opensDialog = false }: {
  options: readonly { value: Action; label: string; icon: LucideIcon }[];
  onCreate: (action: Action, trigger: HTMLButtonElement) => void;
  opensDialog?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const selectedRef = useRef(false);

  function changeOpen(nextOpen: boolean) {
    if (nextOpen) selectedRef.current = false;
    setOpen(nextOpen);
  }

  function prepareLaunch() {
    const menu = menuRef.current;
    const trigger = triggerRef.current;
    if (!menu || !trigger) return;
    // Measure only after Radix has positioned the menu. This also supports a
    // flipped menu near a viewport edge: every circle starts at the actual +.
    menu.removeAttribute('data-motion-ready');
    const origin = trigger.getBoundingClientRect();
    const rows = Array.from(menu.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(row => {
      const circle = row.querySelector<HTMLElement>('.rj-create-icon')!;
      const bounds = circle.getBoundingClientRect();
      const x = origin.x + origin.width / 2 - bounds.x - bounds.width / 2;
      const y = origin.y + origin.height / 2 - bounds.y - bounds.height / 2;
      return { row, x, y };
    }).sort((a, b) => Math.abs(a.y) - Math.abs(b.y));
    rows.forEach(({ row, x, y }, index) => {
      row.style.setProperty('--rj-launch-x', `${x}px`);
      row.style.setProperty('--rj-launch-y', `${y}px`);
      row.style.setProperty('--rj-launch-delay', `${index * 55}ms`);
      row.style.setProperty('--rj-label-delay', `${130 + index * 55}ms`);
      row.style.setProperty('--rj-launch-overshoot', y > 0 ? '-4px' : '4px');
    });
    menu.setAttribute('data-motion-ready', 'true');
  }

  return <DropdownMenu.Root open={open} modal={!opensDialog} onOpenChange={changeOpen}>
    <DropdownMenu.Trigger asChild onPointerDown={event => {
      // Let the click finish before Radix can mount an item under the pointer.
      if (event.button === 0 && !event.ctrlKey) event.preventDefault();
    }}>
      <Button ref={triggerRef} className="rj-add-trigger" size="icon-lg" aria-label="Add" onClick={event => {
        if (!event.ctrlKey) changeOpen(!open);
      }}><Plus /></Button>
    </DropdownMenu.Trigger>
    {/* Keep the menu inside the theme scope; Radix still provides keyboard and focus behavior. */}
    <DropdownMenu.Content
      ref={menuRef}
      className="rj-add-menu rj-create-menu"
      side="top" align="end" sideOffset={8} collisionPadding={16}
      onInteractOutside={event => {
        // A click on + toggles the menu itself after the pointer is released.
        if (triggerRef.current?.contains(event.target as Node)) event.preventDefault();
      }}
      onCloseAutoFocus={event => { if (opensDialog && selectedRef.current) event.preventDefault(); }}
      onAnimationStart={event => {
        if (event.target === event.currentTarget && event.animationName === 'rj-create-menu-ready') prepareLaunch();
      }}
    >
      {options.map(item => (
        <DropdownMenu.Item key={item.value} onSelect={() => {
          if (!triggerRef.current) return;
          selectedRef.current = true;
          onCreate(item.value, triggerRef.current);
        }}>
          <span className="rj-create-label">{item.label}</span>
          <span className="rj-create-icon"><item.icon size={22} /></span>
        </DropdownMenu.Item>
      ))}
    </DropdownMenu.Content>
  </DropdownMenu.Root>;
}

export function HomeShell({ children, onNavigate, onCreate, onNotifications, navigationPlacement = 'responsive', activeDestination = 'Home' }: {
  children: ReactNode; onNavigate: (destination: HomeDestination) => void;
  onCreate: (destination: CreateDestination) => void; onNotifications: () => void;
  navigationPlacement?: 'responsive' | 'footer';
  activeDestination?: HomeDestination;
}) {
  const navigation = <nav className="rj-navigation" aria-label="Main navigation">
    {destinations.map(({ name, icon: Icon }) => <button key={name} aria-current={name === activeDestination ? 'page' : undefined} onClick={() => onNavigate(name)}><Icon size={22} aria-hidden="true" /><span>{name}</span></button>)}
  </nav>;
  return <div className="rj-home-shell">
    <a className="rj-skip-link" href="#redesign-home-content">Skip to content</a>
    <header className="rj-app-header">
      <button className="rj-brand" onClick={() => onNavigate('Home')} aria-label="Reading Journal home"><ReadingJournalLogo className="size-11" /><span>Reading Journal</span></button>
      {navigationPlacement === 'responsive' && navigation}
      <div className="rj-header-actions"><Button variant="ghost" size="icon-lg" onClick={onNotifications} aria-label="Notifications"><Bell /></Button></div>
    </header>
    {navigationPlacement === 'footer' && navigation}
    <main id="redesign-home-content" tabIndex={-1}>{children}</main>
    <div className="rj-floating-add"><AddLauncher onCreate={onCreate} /></div>
  </div>;
}
