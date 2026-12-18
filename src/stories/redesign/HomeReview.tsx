import { useRef, useState } from 'react';
import { RedesignHome, type RedesignHomeProps } from '@/components/redesign/RedesignHome';
import { ProgressDialog } from '@/components/redesign/ProgressDialog';
import { SharePostDialog } from '@/components/redesign/SharePostDialog';
import type { HomeBook, HomePost } from '@/components/redesign/HomeCards';
import { books, posts, previewCommentAuthor } from './fixtures';
import { CommentsDialog } from '@/components/redesign/CommentsDialog';
import { useCommentPreview } from './useCommentPreview';


export function HomeReview(args: RedesignHomeProps) {
  const [reading, setReading] = useState(args.reading);
  const [community, setCommunity] = useState(args.posts);
  const [activeBook, setActiveBook] = useState<HomeBook | null>(null);
  const [sharedPost, setSharedPost] = useState<HomePost | null>(null);
  const { comments, addComment } = useCommentPreview();
  const [commentsPost, setCommentsPost] = useState<HomePost | null>(null);
  const [notice, setNotice] = useState('');
  const returnFocus = useRef<HTMLElement | null>(null);
  const preview = (message: string) => setNotice(`${message} — preview only`);
  return <>
    <RedesignHome {...args} reading={reading} posts={community}
      onRead={book => { returnFocus.current = document.activeElement as HTMLElement; setActiveBook(book); }}
      onChangeDate={book => preview(`Change date/time for ${book.title}`)}
      onSession={book => preview(`Timed session for ${book.title}`)} onEditLogs={book => preview(`Edit logs for ${book.title}`)}
      onOpenBook={book => preview(`Book details: ${book.title}`)} onGoal={() => preview('Goals and plans')}
      onNavigate={destination => preview(destination)} onCreate={destination => preview(`Create ${destination}`)}
      onNotifications={() => preview('Notifications')} onRetry={() => preview('Retry requested')}
      onPostAction={(post, action) => {
        if (action === 'like') setCommunity(current => current.map(item => item.id === post.id ? { ...item, liked: !item.liked, likes: item.likes + (item.liked ? -1 : 1) } : item));
        else if (action === 'share') { returnFocus.current = document.activeElement as HTMLElement; setSharedPost(post); }
        else if (action === 'comments') { returnFocus.current = document.activeElement as HTMLElement; setCommentsPost(post); }
        else preview(`${action}: ${post.author}’s post`);
      }}
    />
    {activeBook && <ProgressDialog key={activeBook.id} book={activeBook} open onOpenChange={open => { if (!open) setActiveBook(null); }} trigger={null} returnFocusTo={returnFocus.current} onSave={async draft => {
      setReading(current => current.map(book => book.id === activeBook.id ? { ...book, currentPage: draft.page } : book));
      setNotice(`Preview saved: page ${draft.page}${draft.minutes ? `, ${draft.minutes} minutes` : ''}. No account data changed.`);
    }} />}
    {sharedPost && <SharePostDialog key={sharedPost.id} post={sharedPost} open trigger={null} returnFocusTo={returnFocus.current} onOpenChange={open => { if (!open) setSharedPost(null); }} onShare={async destination => {
      preview(`Share ${sharedPost.author}’s post via ${destination}`);
    }} />}
    {commentsPost && <CommentsDialog post={commentsPost} comments={comments[commentsPost.id] ?? []} currentUser={previewCommentAuthor} open trigger={null} returnFocusTo={returnFocus.current} onOpenChange={open => { if (!open) setCommentsPost(null); }} onAddComment={async content => {
      await addComment(commentsPost.id, content);
      setCommunity(current => current.map(post => post.id === commentsPost.id ? { ...post, comments: post.comments + 1 } : post));
    }} />}
    {notice && <div role="status" style={{ position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 100, width: 'min(90%, 520px)', padding: 12, borderRadius: 12, background: 'var(--palette-text, #21150f)', color: 'var(--palette-canvas, white)', fontSize: 13 }} onClick={() => setNotice('')}>{notice}</div>}
  </>;
}

const noop = () => {};
export const homePreviewArgs = { reading: [books[0]], recommendations: [books[4], books[3], books[1], books[2]], goal: { year: 2026, completed: 23, target: 60 }, posts, onRetry: noop, onRead: noop, onChangeDate: noop, onSession: noop, onEditLogs: noop, onOpenBook: noop, onGoal: noop, onNavigate: noop, onCreate: noop, onNotifications: noop, onPostAction: noop } satisfies RedesignHomeProps;
