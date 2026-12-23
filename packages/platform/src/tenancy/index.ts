/** Brand design tokens, stored in tenants.theme; branches.theme overrides per key. */
export interface ThemeTokens {
  primary: string;
  primaryForeground: string;
  accent: string;
  background: string;
  foreground: string;
  radius: string;
  fontFamily: string;
  logoUrl?: string;
}

export const PRESET_THEMES = {
  classic: {
    primary: '#a3231c', primaryForeground: '#ffffff', accent: '#f7d67c',
    background: '#ffffff', foreground: '#161a18', radius: '0.25rem', fontFamily: 'var(--font-thai), sans-serif',
  },
  fresh: {
    primary: '#15803d', primaryForeground: '#ffffff', accent: '#84cc16',
    background: '#ffffff', foreground: '#14301f', radius: '0.25rem', fontFamily: 'var(--font-thai), sans-serif',
  },
  night: {
    primary: '#e11d48', primaryForeground: '#ffffff', accent: '#fb7185',
    background: '#0f0f12', foreground: '#f4f4f5', radius: '0.25rem', fontFamily: 'var(--font-thai), sans-serif',
  },
} as const satisfies Record<string, ThemeTokens>;
export type PresetTheme = keyof typeof PRESET_THEMES;

/** Preset, then brand tokens, then branch tokens. Unknown keys are ignored. */
export function resolveTheme(brand: unknown, branch?: unknown): ThemeTokens {
  const b = (brand ?? {}) as Partial<ThemeTokens> & { preset?: PresetTheme };
  const base: ThemeTokens = PRESET_THEMES[b.preset ?? 'classic'] ?? PRESET_THEMES.classic;
  const pick = (o: unknown) =>
    Object.fromEntries(Object.entries((o ?? {}) as object).filter(([k, v]) => k in base && typeof v === 'string'));
  return { ...base, ...pick(brand), ...pick(branch) } as ThemeTokens;
}

/** CSS custom properties for a themed surface (QR menu, LIFF, POS chrome). */
export const themeToCssVars = (t: ThemeTokens): Record<string, string> => ({
  '--brand-primary': t.primary,
  '--brand-primary-fg': t.primaryForeground,
  '--brand-accent': t.accent,
  '--brand-bg': t.background,
  '--brand-fg': t.foreground,
  '--brand-radius': t.radius,
  '--brand-font': t.fontFamily,
});
