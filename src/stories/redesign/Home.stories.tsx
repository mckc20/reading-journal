import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { RedesignHome } from '@/components/redesign/RedesignHome';
import { books } from './fixtures';
import { HomeReview, homePreviewArgs } from './HomeReview';

const meta = {
  title: 'Redesign/Home', component: RedesignHome,
  parameters: { layout: 'fullscreen', docs: { description: { component: 'Home from the supplied Modern Redesign PDF. Data and saves are local simulations. Phone follows the reference; wider layouts are a proposed adaptation. Navigation and new feature destinations report their intent only.' } } },
  args: homePreviewArgs,
  render: args => <HomeReview key={JSON.stringify([args.reading, args.posts])} {...args} />,
} satisfies Meta<typeof RedesignHome>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SingleBook: Story = {};
export const SeveralBooks: Story = { args: { reading: books.slice(0, 3) } };
export const UpNext: Story = {
  args: { upNext: [books[3], books[4], books[2]].map(book => ({ ...book, currentPage: 0, status: 'Up Next' as const })) },
  parameters: { docs: { description: { story: 'Up Next books appear immediately below Your Goals without cover badges: in the main flow on phone and beneath the goals card in the wider sidebar. They stay separate from Currently Reading and the progress carousel.' } } },
};
export const SlidingReadingSelection: Story = {
  args: { reading: books.slice(0, 3) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const strip = canvas.getByRole('group', { name: 'Choose a book to update' });
    const frame = canvasElement.querySelector('.rj-quick-selection-frame')!;
    const before = frame.getBoundingClientRect();
    strip.scrollTo({ left: strip.scrollWidth, behavior: 'auto' });
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Update Progress for The Night Circus' })).toHaveAttribute('aria-pressed', 'true'));
    const after = frame.getBoundingClientRect();
    await expect(after.x).toBeCloseTo(before.x, 1);
    await expect(after.y).toBeCloseTo(before.y, 1);
    await userEvent.click(canvas.getByRole('button', { name: 'Update Progress' }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await waitFor(() => expect(within(dialog).getByText('The Night Circus', { exact: true })).toBeVisible());
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
  },
};
export const Empty: Story = { args: { reading: [], recommendations: [], posts: [], goal: undefined } };
export const Loading: Story = { args: { loading: true } };
export const LoadError: Story = { args: { error: 'Please check your connection and try again.' } };
export const MissingCoverAndPages: Story = { args: { reading: [{ ...books[0], cover: null, totalPages: null, title: 'A very long book title that wraps across several lines in a narrow reading card' }] } };
export const CompletedGoal: Story = { args: { goal: { year: 2026, completed: 65, target: 60 } } };
export const EnhancedContrast: Story = {
  decorators: [(Story) => <div className="rj-contrast-enhanced"><Story /></div>],
  parameters: { docs: { description: { story: 'Optional darker blue/rose backing for white text. The default stories preserve the PDF colors; this variant is a separate palette proposal for contrast review.' } } },
};
export const SaveProgress: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: 'Update Progress' }));
    const body = within(canvasElement.ownerDocument.body);
    const dialog = await body.findByRole('dialog');
    const page = within(dialog).getByRole('spinbutton', { name: /What page did you read up to/ });
    await userEvent.click(page); await userEvent.keyboard('80');
    await userEvent.click(within(dialog).getByRole('spinbutton', { name: 'Hours' }));
    await userEvent.keyboard('1');
    await userEvent.click(within(dialog).getByRole('spinbutton', { name: 'Minutes' }));
    await userEvent.keyboard('5');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await expect(canvas.getByText('You’re 50% through the book')).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('page 80, 65 minutes');
    await expect(body.queryByRole('dialog')).not.toBeInTheDocument();
  },
};
export const CancelProgress: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getByRole('button', { name: 'Update Progress' });
    await userEvent.click(trigger);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    const page = within(dialog).getByRole('spinbutton', { name: /What page did you read up to/ });
    await userEvent.click(page); await userEvent.keyboard('80');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await expect(canvas.getByText('You’re 40% through the book')).toBeVisible();
    await expect(trigger).toHaveFocus();
  },
};
export const SharePost: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = canvas.getAllByRole('button', { name: 'Share post' })[0];
    await userEvent.click(trigger);
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expect(within(dialog).getByText('Alex Rivers', { exact: true })).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Copy a link' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Share' }));
    await expect(canvas.getByRole('status')).toHaveTextContent('via link — preview only');
    await expect(trigger).toHaveFocus();
  },
};

export const CommentOnPost: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('button', { name: '3 comments; open comments' }));
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await userEvent.type(within(dialog).getByRole('textbox'), 'Adding this to my reading list.');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Post comment' }));
    await expect(within(dialog).getByText('Adding this to my reading list.')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(canvas.getByRole('button', { name: '4 comments; open comments' })).toHaveFocus());
    await userEvent.click(canvas.getByRole('button', { name: '4 comments; open comments' }));
    await expect(within(await within(canvasElement.ownerDocument.body).findByRole('dialog')).getByText('Adding this to my reading list.')).toBeVisible();
  },
};
