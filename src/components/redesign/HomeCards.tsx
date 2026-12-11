import { ArrowRight, Heart, MessageCircle, MoreHorizontal, Share2 } from 'lucide-react';
import { forwardRef, type ComponentPropsWithoutRef } from 'react';
import { Link } from 'react-router-dom';
import { DropdownMenu } from 'radix-ui';
import { Button } from '@/components/ui/button';
import { BookCover } from '@/components/reading-journal/BookCover';
import { BookProgress, getBookProgress } from '@/components/reading-journal/BookProgress';
import { useShelfDrag } from '@/hooks/useShelfDrag';
import type { BookStatus } from '@/types';

/** Presentation data only: these components do not fetch or save account data. */
export interface HomeBook {
  id: string;
  title: string;
  author: string;
  cover?: string | null;
  currentPage: number;
  totalPages?: number | null;
  status?: BookStatus;
}

export function ReadingBookCard({ book, onOpen }: { book: HomeBook; onOpen: (book: HomeBook) => void }) {
  const progress = getBookProgress(book.currentPage, book.totalPages);
  return (
    <button className="rj-reading-card" onClick={() => onOpen(book)}>
      <BookCover src={book.cover} title={book.title} size="fill" showFallbackTitle decorative />
      <span className="rj-reading-card-copy">
        <span className="rj-book-title">{book.title}</span>
        <span className="rj-muted">{book.author}</span>
        <span className="rj-page-count"><span>Current page: {book.currentPage}</span><span>Total pages: {book.totalPages || 'Unknown'}</span></span>
        <span className="rj-progress-copy">{progress === null ? 'Total pages needed to track progress' : `You’re ${progress}% through the book`}</span>
        <BookProgress currentPage={book.currentPage} totalPages={book.totalPages} barClassName="h-1.5" />
      </span>
    </button>
  );
}

type ShelfBook = Pick<HomeBook, 'id' | 'title' | 'cover' | 'status'> & {
  author?: string;
  favorite?: boolean;
  paused?: boolean;
  cornerLabel?: string;
  disliked?: boolean;
};

export function BookShelf<T extends ShelfBook>({ books, onOpen, bookLink, showStatus = true, label = 'Books' }: {
  books: T[];
  showStatus?: boolean;
  label?: string;
} & (
  | { onOpen: (book: T) => void; bookLink?: never }
  | { bookLink: (book: T) => Pick<ComponentPropsWithoutRef<typeof Link>, 'to' | 'onClick'>; onOpen?: never }
)) {
  const drag = useShelfDrag<HTMLDivElement>();

  return (
    <div className="rj-shelf-frame rj-home-shelf-frame">
      <div {...drag} className="rj-shelf rj-shelf-scroll" tabIndex={0} role="group" aria-label={label}>
        {books.map(book => {
          const props = {
            className: 'rj-shelf-book',
            'data-disliked': book.disliked || undefined,
            'data-wishlist': book.status === "Wishlist" || undefined,
          };
          const content = <>
            <BookCover src={book.cover} title={book.title} status={showStatus ? book.status : undefined} favorite={book.favorite}
              paused={book.paused} cornerLabel={book.cornerLabel} cornerLabelPosition="right" showFallbackTitle decorative />
            <span className="rj-book-title">{book.title}</span>
            {book.author !== undefined && <span className="rj-muted">{book.author}</span>}
            {showStatus && book.status && <span className="sr-only">{book.status}</span>}
            {book.cornerLabel && <span className="sr-only">Volume {book.cornerLabel}</span>}
            {book.favorite && <span className="sr-only">Favorite</span>}
            {book.disliked && <span className="sr-only">Disliked</span>}
          </>;
          return bookLink
            ? <Link key={book.id} {...props} {...bookLink(book)}>{content}</Link>
            : <button key={book.id} {...props} type="button" onClick={() => onOpen(book)}>{content}</button>;
        })}
      </div>
    </div>
  );
}

export interface ReadingGoal { year: number; completed: number; target: number }

type GoalCardData = Pick<ReadingGoal, 'completed' | 'target'> & { stretchTarget?: number | null }
  & ({ year: number; periodLabel?: never } | { year?: never; periodLabel: string });

export function GoalProgressRing({ completed, target, className }: {
  completed: number;
  target: number;
  className: string;
}) {
  const percent = target > 0 ? Math.min(100, Math.max(0, completed / target * 100)) : 0;
  return (
    <svg className={className} viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="50" fill="none" stroke="var(--rj-light-yellow, #f5e2ba)" strokeWidth="17" />
      {percent > 0 && <circle cx="60" cy="60" r="50" fill="none" stroke="var(--rj-commitment-ring-progress, #eac982)"
        strokeWidth="17" pathLength="100" strokeDasharray={`${percent} 100`} transform="rotate(-90 60 60)" strokeLinecap="round" />}
      <text x="60" y="60" textAnchor="middle" dominantBaseline="central"
        fill="currentColor" fontFamily="var(--font-display)" fontSize="18" fontStyle="italic" fontWeight="600">{Math.floor(percent)}%</text>
    </svg>
  );
}

export const GoalCard = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & {
  goal: GoalCardData;
  onOpen?: () => void;
}>(function GoalCard({ goal, onOpen, ...buttonProps }, ref) {
  const target = goal.stretchTarget ? `${goal.target}–${goal.stretchTarget}` : goal.target;
  const unit = goal.target === 1 && !goal.stretchTarget ? 'book' : 'books';
  return <button {...buttonProps} type="button" ref={ref} className="rj-goal-card" data-completed={goal.completed >= goal.target || undefined}
    onClick={onOpen ?? buttonProps.onClick}>
    <span className="rj-card-band" aria-hidden="true" />
    <span className="rj-commitment-copy">
      <span className="rj-eyebrow">Reading Goal</span>
      <span className="rj-commitment-title">{goal.periodLabel ?? goal.year}</span>
    </span>
    <span className="sr-only">{goal.completed} of {target} {unit} finished</span>
    <span className="rj-goal-count" aria-hidden="true">
      <strong>{goal.completed}</strong><span className="rj-goal-target">/{target}</span><span className="rj-goal-unit">{unit}</span>
    </span>
    <GoalProgressRing className="rj-goal-ring" completed={goal.completed} target={goal.stretchTarget ?? goal.target} />
    <ArrowRight className="rj-card-arrow" size={20} aria-hidden="true" />
  </button>;
});

export const PlanCard = forwardRef<HTMLButtonElement, ComponentPropsWithoutRef<'button'> & {
  book: Pick<HomeBook, 'title' | 'cover'>;
  kind: 'start' | 'finish';
  date: string;
  onOpen?: () => void;
  completed?: boolean;
  compact?: boolean;
  compactSummary?: string;
  targetLabel?: string;
  statusLabel?: string;
}>(function PlanCard({ book, kind, date, onOpen, completed, compact, compactSummary, targetLabel, statusLabel, ...buttonProps }, ref) {
  const plannedDate = new Date(`${date}T12:00:00Z`);
  const dateParts = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).formatToParts(plannedDate);
  const month = dateParts.find(part => part.type === 'month')?.value;
  const year = dateParts.find(part => part.type === 'year')?.value;
  const datePrefix = kind === 'start' ? 'on' : 'by';
  return <button {...buttonProps} className="rj-plan-card" data-compact={compact || undefined} data-completed={completed || undefined}
    type="button" ref={ref} onClick={onOpen ?? buttonProps.onClick}>
    {compact ? <>
      <span className="rj-commitment-title">{targetLabel ? `Reach ${targetLabel}` : kind === 'start' ? 'Start reading' : 'Finish reading'}</span>
      <time className="rj-plan-date" dateTime={date}>
        {kind === 'start' ? 'On' : 'By'} {plannedDate.getUTCDate()} {month} {year}
      </time>
      {compactSummary && <span className="rj-plan-compact-summary">{compactSummary}</span>}
    </> : <>
    <span className="rj-commitment-copy">
      <span className="rj-eyebrow">{targetLabel ? `Reach ${targetLabel}` : `You ${completed ? 'planned' : 'are planning'} to ${kind}`}</span>
      <span className="rj-commitment-title">{book.title}</span>
      {statusLabel && <span className="mt-1 block text-xs">{statusLabel}</span>}
    </span>
    <span className="rj-card-band" aria-hidden="true" />
    <time className="rj-plan-date" dateTime={date}>
      <span className="rj-eyebrow">{datePrefix}</span>{' '}
      <span className="rj-plan-date-value">{plannedDate.getUTCDate()}. {month} <span className="rj-plan-year">{year}</span></span>
    </time>
    <BookCover className="rj-plan-cover" src={book.cover} title={book.title} decorative />
    </>}
    <ArrowRight className="rj-card-arrow" size={20} aria-hidden="true" />
  </button>;
});

export interface HomePost {
  id: string;
  author: string;
  initials: string;
  postedAt: string;
  content: string;
  quote?: boolean;
  attribution?: string;
  book: HomeBook;
  likes: number;
  comments: number;
  liked?: boolean;
}

export function CommunityPost({ post, onLike, onComments, onShare, onOpen, onProfile, onChat }: {
  post: HomePost; onLike: () => void; onComments: () => void; onShare: () => void; onOpen: () => void;
  onProfile: () => void; onChat: () => void;
}) {
  return <article className="rj-post">
    <div className="rj-post-body">
      <header><span className="rj-avatar" aria-hidden="true">{post.initials}</span><div><strong>{post.author}</strong><span className="rj-muted">{post.postedAt}</span></div></header>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild><Button className="rj-post-more" variant="ghost" size="icon-lg" aria-label="More post actions"><MoreHorizontal /></Button></DropdownMenu.Trigger>
        <DropdownMenu.Content className="rj-add-menu" align="end" sideOffset={4} collisionPadding={12}>
          <DropdownMenu.Item onSelect={onProfile}>Go to profile</DropdownMenu.Item>
          <DropdownMenu.Item onSelect={onChat}>Go to chat</DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Root>
      <button className="rj-post-content" onClick={onOpen}>
        <span className="rj-post-excerpt">{post.quote ? <blockquote>{post.content}</blockquote> : <span>{post.content}</span>}{post.attribution && <span className="rj-post-attribution">– {post.attribution}</span>}</span>
        <BookCover src={post.book.cover} title={post.book.title} />
        <ArrowRight className="rj-post-arrow" size={18} aria-hidden="true" />
      </button>
    </div>
    <footer>
      <Button variant="ghost" size="icon-lg" onClick={onShare} aria-label="Share post"><Share2 /></Button>
      <span className="rj-post-reactions">
        <Button variant="ghost" size="lg" onClick={onLike} aria-pressed={Boolean(post.liked)} aria-label={`${post.likes} likes; ${post.liked ? 'unlike' : 'like'} post`}><Heart fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</Button>
        <Button variant="ghost" size="lg" onClick={onComments} aria-label={`${post.comments} comments; open comments`}><MessageCircle />{post.comments}</Button>
      </span>
    </footer>
  </article>;
}
