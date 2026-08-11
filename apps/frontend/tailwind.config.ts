import type { Config } from 'tailwindcss';

/**
 * Every colour resolves to a CSS variable holding space-separated RGB
 * channels, so `<alpha-value>` still works (`bg-surface/50`) and both themes
 * are driven from one place. Components must never reference a raw hex.
 */
const rgb = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

const config: Config = {
  // `darkMode: 'class'` on the [data-theme] attribute: the theme is set on
  // <html> by an inline script before paint, so there is no flash of the wrong
  // theme, and `prefers-color-scheme` still applies when no choice was made.
  darkMode: ['class', '[data-theme="dark"]'],

  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    // src/lib was previously unscanned — any classname helper living there was
    // silently purged from the build.
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],

  theme: {
    extend: {
      colors: {
        surface: {
          DEFAULT: rgb('--surface'),
          raised: rgb('--surface-raised'),
          sunken: rgb('--surface-sunken'),
          inverse: rgb('--surface-inverse'),
          accent: rgb('--surface-accent'),
        },
        content: {
          DEFAULT: rgb('--text-primary'),
          secondary: rgb('--text-secondary'),
          muted: rgb('--text-muted'),
          inverse: rgb('--text-inverse'),
          accent: rgb('--text-accent'),
        },
        line: {
          DEFAULT: rgb('--border'),
          strong: rgb('--border-strong'),
          accent: rgb('--border-accent'),
        },
        accent: {
          DEFAULT: rgb('--accent'),
          hover: rgb('--accent-hover'),
          contrast: rgb('--accent-contrast'),
        },
        live: {
          DEFAULT: rgb('--live'),
          contrast: rgb('--live-contrast'),
        },
        ok: rgb('--ok-500'),
        warn: rgb('--warn-500'),

        // ── Legacy aliases ──────────────────────────────────────────────
        // TEMPORARY. The pre-renovation palette (paper/ink/subtle, and a bare
        // `brand`) is still referenced by components that have not yet been
        // migrated to the semantic tokens above. Without these, those files
        // would silently lose all colour — unknown Tailwind classes do not
        // fail the build, they simply vanish.
        //
        // Delete this block once no component references paper/ink/subtle, and
        // verify with:
        //   grep -rE "\b(bg|text|border|divide)-(paper|ink|subtle)\b" src/
        paper: rgb('--surface'),
        ink: rgb('--text-primary'),
        subtle: rgb('--border'),

        // The raw brand ramp, for the rare case a specific step is needed
        // (badges, chart series, the wordmark).
        brand: {
          DEFAULT: rgb('--accent'),
          dark: rgb('--brand-600'),
          deep: rgb('--brand-700'),
          light: rgb('--brand-400'),
          pale: rgb('--brand-100'),
          50: rgb('--brand-50'),
          100: rgb('--brand-100'),
          200: rgb('--brand-200'),
          300: rgb('--brand-300'),
          400: rgb('--brand-400'),
          500: rgb('--brand-500'),
          600: rgb('--brand-600'),
          700: rgb('--brand-700'),
          800: rgb('--brand-800'),
          900: rgb('--brand-900'),
        },
      },

      fontFamily: {
        // Bengali is the primary language, so it leads every stack. Latin
        // fallbacks are appended because Bengali copy routinely contains
        // Latin words, numerals and acronyms.
        'bn-display': ['var(--font-bn-display)', 'var(--font-display)', 'serif'],
        'bn-sans': ['var(--font-bn-sans)', 'var(--font-sans)', 'sans-serif'],
        display: ['var(--font-display)', 'var(--font-bn-display)', 'serif'],
        sans: ['var(--font-sans)', 'var(--font-bn-sans)', 'sans-serif'],
        serif: ['var(--font-serif)', 'var(--font-bn-display)', 'serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],

        // TEMPORARY legacy aliases — see the note in `colors`. `bn-serif`,
        // `en-serif`, `en-display` and `ui` were the pre-renovation names.
        'bn-serif': ['var(--font-bn-display)', 'serif'],
        'en-serif': ['var(--font-serif)', 'serif'],
        'en-display': ['var(--font-sans)', 'sans-serif'],
        ui: ['var(--font-sans)', 'var(--font-bn-sans)', 'sans-serif'],
      },

      fontSize: {
        // Editorial scale. Headline sizes carry negative tracking and tight
        // leading; small labels carry positive tracking. Defaults do neither,
        // which is what makes untuned type look flat.
        'label-xs': ['0.6875rem', { lineHeight: '1.2', letterSpacing: '0.07em' }],
        'label-sm': ['0.75rem', { lineHeight: '1.25', letterSpacing: '0.055em' }],
        'meta': ['0.8125rem', { lineHeight: '1.4' }],
        'body-sm': ['0.875rem', { lineHeight: '1.6' }],
        'body': ['1rem', { lineHeight: '1.65' }],
        'body-lg': ['1.0625rem', { lineHeight: '1.8' }],
        'lede': ['1.1875rem', { lineHeight: '1.6' }],
        'head-xs': ['1.0625rem', { lineHeight: '1.35', letterSpacing: '-0.005em' }],
        'head-sm': ['1.25rem', { lineHeight: '1.3', letterSpacing: '-0.008em' }],
        'head-md': ['1.5rem', { lineHeight: '1.25', letterSpacing: '-0.012em' }],
        'head-lg': ['1.875rem', { lineHeight: '1.2', letterSpacing: '-0.016em' }],
        'head-xl': ['2.375rem', { lineHeight: '1.14', letterSpacing: '-0.02em' }],
        'display-sm': ['3rem', { lineHeight: '1.06', letterSpacing: '-0.026em' }],
        'display-md': ['3.75rem', { lineHeight: '1.02', letterSpacing: '-0.03em' }],
        'display-lg': ['4.75rem', { lineHeight: '0.98', letterSpacing: '-0.034em' }],
      },

      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },

      boxShadow: {
        sm: 'var(--shadow-sm)',
        md: 'var(--shadow-md)',
        lg: 'var(--shadow-lg)',
        xl: 'var(--shadow-xl)',
        // Focus ring usable inside overflow-hidden containers, where an
        // outline would be clipped.
        focus: '0 0 0 2px rgb(var(--surface)), 0 0 0 4px rgb(var(--focus))',
      },

      transitionTimingFunction: {
        out: 'var(--ease-out)',
        'in-out': 'var(--ease-in-out)',
        drawer: 'var(--ease-drawer)',
      },

      transitionDuration: {
        press: 'var(--dur-press)',
        fast: 'var(--dur-fast)',
        menu: 'var(--dur-menu)',
        panel: 'var(--dur-panel)',
        drawer: 'var(--dur-drawer)',
      },

      keyframes: {
        rise: {
          from: { opacity: '0', transform: 'translateY(9px) scale(0.995)' },
          to: { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        'live-pulse': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.35' },
        },
        shimmer: {
          from: { transform: 'translate3d(-100%, 0, 0)' },
          to: { transform: 'translate3d(100%, 0, 0)' },
        },
      },

      animation: {
        rise: 'rise var(--dur-panel) var(--ease-out) both',
        'live-pulse': 'live-pulse 2s var(--ease-in-out) infinite',
        shimmer: 'shimmer 1.6s linear infinite',
      },

      maxWidth: {
        measure: 'var(--measure)',
        // The editorial grid: wide enough for a five-column bento, narrow
        // enough that headlines never run past a comfortable line length.
        shell: '82rem',
      },

      spacing: {
        // Section rhythm. Sections need considerably more air than the
        // default scale encourages; these are the two steps used between
        // major blocks.
        section: '4.5rem',
        'section-lg': '7rem',
      },
    },
  },

  plugins: [
    // The editor and article body both applied `prose` classes while this was
    // uninstalled, so headings, lists and quotes rendered as plain body text.
    require('@tailwindcss/typography'),
  ],
};

export default config;
