import { useId } from 'react';
import { Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { BookLookupMode } from './bookFormTypes';
import { FormRadioOptions } from './FormRadioOptions';

export function RequiredBookFieldLabel({ htmlFor, text }: { htmlFor: string; text: string }) {
  return (
    <span className="flex items-center gap-1">
      <Label htmlFor={htmlFor}>{text}</Label>
      <span aria-hidden="true" className="text-destructive">*</span>
    </span>
  );
}

export function BookLookupModeSwitch({ mode, onChange, disabled }: {
  mode: BookLookupMode;
  onChange: (mode: BookLookupMode) => void;
  disabled?: boolean;
}) {
  return (
    <FormRadioOptions legend="Search by" value={mode} onChange={onChange} disabled={disabled}
      options={[{ value: 'isbn', label: 'ISBN' }, { value: 'title', label: 'Book title' }]} />
  );
}

export function mergeBookNames(selected: string[], query: string): string[] {
  const unique = new Map<string, string>();
  for (const value of [...selected, ...query.split(';')]) {
    const name = value.trim().replace(/\s+/g, ' ');
    const key = name.toLocaleLowerCase();
    if (name && !unique.has(key)) unique.set(key, name);
  }
  return [...unique.values()];
}

interface BookFormTagFieldProps {
  kind: 'authors' | 'genres';
  query: string;
  selected: { id: string; label: string }[];
  options: string[];
  onQueryChange: (query: string) => void;
  onAdd: () => void;
  onRemove: (id: string) => void;
  error?: string;
  catalogOnly?: boolean;
}

export function BookFormTagField({ kind, catalogOnly, ...props }: BookFormTagFieldProps) {
  const author = kind === 'authors';
  return (
    <BookFormSuggestionField
      {...props}
      name={kind}
      label={author ? 'Author' : 'Genres'}
      itemLabel={author ? 'author' : 'genre'}
      placeholder={catalogOnly ? 'Search genres' : `Choose or type ${author ? 'an author' : 'a genre'}`}
      required={author}
      hint={!author && !catalogOnly ? 'Add genres to organize this book.' : undefined}
    />
  );
}

export function BookFormSuggestionField({
  label, itemLabel, name, placeholder, query, selected, options,
  onQueryChange, onAdd, onRemove, error, hint, required, disabled, addDisabled, showAddButton = true,
}: Omit<BookFormTagFieldProps, 'kind' | 'catalogOnly'> & {
  label: string;
  itemLabel: string;
  name?: string;
  placeholder: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  addDisabled?: boolean;
  showAddButton?: boolean;
}) {
  const id = useId();
  const chosen = new Set(selected.map(value => value.label.toLocaleLowerCase()));
  const suggestions = query.trim().length >= 2
    ? options.filter(option => !chosen.has(option.toLocaleLowerCase()))
    : [];
  const cannotAdd = Boolean(disabled || addDisabled || !query.trim());

  return (
    <div className="rj-book-form-field">
      {required ? <RequiredBookFieldLabel htmlFor={id} text={label} /> : <Label htmlFor={id}>{label}</Label>}
      <div className="rj-book-tags">
        {selected.map(({ id: value, label }) => (
          <span key={value}>
            {label}
            <button type="button" aria-label={`Remove ${itemLabel} ${label}`} disabled={disabled} onClick={() => onRemove(value)}>
              <X size={14} aria-hidden="true" />
            </button>
          </span>
        ))}
      </div>
      <div className="rj-book-tag-input">
        <Input id={id} name={name} list={suggestions.length ? `${id}-options` : undefined} value={query} autoComplete="off"
          placeholder={placeholder} disabled={disabled} enterKeyHint={showAddButton ? undefined : "done"}
          onChange={event => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault();
              if (!cannotAdd) onAdd();
            }
          }}
          aria-required={required} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined} />
        {showAddButton && (
          <Button type="button" variant="outline" aria-label={`Add ${itemLabel}`} disabled={cannotAdd} onClick={onAdd}>
            <Plus aria-hidden="true" />Add
          </Button>
        )}
      </div>
      <datalist id={`${id}-options`}>
        {suggestions.map(option => <option key={option} value={option} />)}
      </datalist>
      {hint && <p id={`${id}-hint`} className="rj-book-form-hint">{hint}</p>}
      {error && <p id={`${id}-error`} className="rj-book-form-error" role="alert">{error}</p>}
    </div>
  );
}
