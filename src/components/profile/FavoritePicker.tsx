import { useState } from "react";
import { BookFormSuggestionField } from "@/components/redesign/BookFormFields";
import "@/components/redesign/book-form.css";

interface FavoriteChoice {
  id: string;
  name: string;
}

export function FavoritePicker({ label, choices, selected, customName, disabled, onSelect }: {
  label: string;
  choices: readonly FavoriteChoice[];
  selected: string;
  customName: string;
  disabled: boolean;
  onSelect: (id: string, name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const names = new Map<string, number>();
  for (const { name } of choices) {
    const key = name.toLocaleLowerCase();
    names.set(key, (names.get(key) ?? 0) + 1);
  }
  const occurrences = new Map<string, number>();
  const entries = choices.map((choice) => {
    const key = choice.name.toLocaleLowerCase();
    const count = (occurrences.get(key) ?? 0) + 1;
    occurrences.set(key, count);
    return { ...choice, option: (names.get(key) ?? 0) > 1 ? `${choice.name} (${count})` : choice.name };
  });
  const selectedName = customName || (selected ? choices.find((item) => item.id === selected)?.name ?? "Current favorite" : "");
  const needle = query.trim().toLocaleLowerCase();
  const match = entries.find(({ option }) => option.toLocaleLowerCase() === needle);
  const suggestions = needle.length >= 2 ? entries
    .filter(({ option, id: choiceId }) => choiceId !== selected && option.toLocaleLowerCase().includes(needle))
    .map(({ option }) => option)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })) : [];

  const ambiguous = !match && (names.get(needle) ?? 0) > 1;
  const tooLong = !match && query.trim().length > 200;

  function add() {
    if (ambiguous || tooLong || !needle) return;
    if (match) onSelect(match.id, "");
    else onSelect("", query.trim());
    setQuery("");
  }

  return (
    <BookFormSuggestionField
      label={label}
      itemLabel={label.toLocaleLowerCase()}
      placeholder={selectedName ? "Type to replace" : "Search or type a favorite"}
      query={query}
      selected={selectedName ? [{ id: selected || selectedName, label: selectedName }] : []}
      options={suggestions}
      onQueryChange={setQuery}
      onAdd={add}
      onRemove={() => onSelect("", "")}
      disabled={disabled}
      addDisabled={ambiguous || tooLong}
      showAddButton={false}
      hint={ambiguous ? "Choose one of the matching library items." : tooLong ? "Use 200 characters or fewer." : undefined}
    />
  );
}
