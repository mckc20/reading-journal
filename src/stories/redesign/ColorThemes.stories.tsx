import { useId, useLayoutEffect, useState, type ReactNode } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { HomeReview, homePreviewArgs } from './HomeReview';
import { GoalCard, PlanCard } from '@/components/redesign/HomeCards';
import { books } from './fixtures';
import '@/components/redesign/app-theme.css';
import '@/components/redesign/color-themes.css';
import { colorThemes, isDarkOnlyColorTheme, parseColorTheme, type ColorTheme } from '@/lib/colorThemes';
import './color-themes.css';

function ThemePreview({ children }: { children: ReactNode }) {
  const themeId = useId();
  const modeId = useId();
  const [theme, setTheme] = useState<ColorTheme>('current');
  const [preferredMode, setPreferredMode] = useState('light');
  const darkOnly = isDarkOnlyColorTheme(theme);
  const mode = darkOnly ? 'dark' : preferredMode;

  useLayoutEffect(() => {
    // Radix menus and dialogs render outside the story wrapper.
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    root.classList.add('rj-app-theme');
    root.style.colorScheme = mode;
    root.dataset.colorTheme = theme;
    root.dataset.colorMode = mode;
    root.classList.toggle('dark', mode === 'dark');
    return () => {
      root.classList.remove('rj-app-theme');
      root.style.removeProperty('color-scheme');
      delete root.dataset.colorTheme;
      delete root.dataset.colorMode;
      root.classList.toggle('dark', wasDark);
    };
  }, [theme, mode]);

  return <>
    <div className="rj-theme-picker">
      <div>
        <label htmlFor={themeId}>Theme</label>
        <select id={themeId} value={theme} onChange={event => setTheme(parseColorTheme(event.target.value))}>
          {colorThemes.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor={modeId}>Mode</label>
        <select id={modeId} value={mode} disabled={darkOnly} onChange={event => setPreferredMode(event.target.value)}>
          {!darkOnly && <option value="light">Light</option>}
          <option value="dark">{darkOnly ? 'Dark only' : 'Dark'}</option>
        </select>
      </div>
    </div>
    {children}
  </>;
}

const meta = {
  title: 'Redesign/Color Themes',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const HomePreview: Story = {
  render: () => <ThemePreview><HomeReview {...homePreviewArgs} /></ThemePreview>,
};

export const PlansAndGoals: Story = {
  render: () => (
    <ThemePreview>
      <div className="mx-auto grid max-w-5xl gap-6 p-5 sm:grid-cols-2">
        <section className="grid gap-3" aria-labelledby="in-progress-cards">
          <h2 id="in-progress-cards">In progress</h2>
          <GoalCard goal={{ year: 2026, completed: 23, target: 60 }} />
          <PlanCard book={books[0]} kind="finish" date="2026-12-30" />
          <PlanCard book={books[0]} kind="finish" date="2026-12-30" compact />
        </section>
        <section className="grid gap-3" aria-labelledby="completed-cards">
          <h2 id="completed-cards">Completed</h2>
          <GoalCard goal={{ year: 2026, completed: 60, target: 60 }} />
          <PlanCard book={books[0]} kind="finish" date="2026-12-30" completed />
          <PlanCard book={books[0]} kind="finish" date="2026-12-30" completed compact />
        </section>
      </div>
    </ThemePreview>
  ),
};
