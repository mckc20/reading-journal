export const colorThemes = [
  { value: "current", label: "Current App Theme", darkOnly: false },
  { value: "cozy-library", label: "Cozy Library", darkOnly: false },
  { value: "dark-academia", label: "Dark Academia", darkOnly: true },
  { value: "bloom", label: "Bloom", darkOnly: false },
  { value: "glazed-plum", label: "Glazed Plum", darkOnly: false },
  { value: "newsprint", label: "Newsprint", darkOnly: false },
  { value: "midnight-ink", label: "Midnight Ink", darkOnly: true },
] as const;

export type ColorTheme = (typeof colorThemes)[number]["value"];

export function parseColorTheme(value: unknown): ColorTheme {
  return colorThemes.find((theme) => theme.value === value)?.value ?? "current";
}

export function isDarkOnlyColorTheme(value: ColorTheme): boolean {
  return colorThemes.some((theme) => theme.value === value && theme.darkOnly);
}
