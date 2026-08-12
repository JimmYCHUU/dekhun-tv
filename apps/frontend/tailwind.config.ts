import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

/**
 * Every colour resolves to a CSS variable holding space-separated RGB
 * channels, so `<alpha-value>` still works (`bg-surface/85`) and both grounds —
 * paper and studio — are driven from one place. Components must never
 * reference a raw hex.
 */
const rgb = (v: string) => `rgb(var(${v}) / <alpha-value>)`;

/**
 * ── The editorial type scale ───────────────────────────────────────────────
 *
 * This is the fix for the defect that made every Bengali headline collide.
 *
 * The previous scale lived in `theme.fontSize` and carried Latin metrics only:
 * `display-lg` was set at line-height **0.98**. Bengali hangs its matra at the
 * top of the em box and drops ও-kar, ু and ৃ well below the baseline, so at
 * sub-1 leading adjacent lines physically intersect. A `:lang(bn)` rule did
 * exist in `@layer base`, but every `leading-*` class lives in
 * `@layer utilities` and outranked it, so it had never once taken effect on a
 * heading.
 *
 * The scale now lives here instead, as real utilities carrying a nested
 * `&:lang(bn)` correction. Same class names as before — nothing has to be
 * migrated — but each size now knows both of its scripts, and the correction
 * sits in the same layer as the thing it corrects, so it actually wins.
 *
 * The correction is applied per *element*, not per page, and that matters:
 * on `/en` the headlines are still Bengali (`titleEn` is nullable and usually
 * null), so a page-level `lang` switch could never have fixed this. Components
 * set `lang` on the heading itself, which is also what stops a screen reader
 * pronouncing Bengali with an English voice.
 *
 * Two rules encoded here, both of which the old scale broke:
 *   · Bengali is never tracked negative. Tight tracking pulls conjuncts into
 *     each other and turns যুদ্ধে into a smudge.
 *   · Bengali is never tracked *out* far either — the +0.14em on small caps
 *     labels breaks the joining that holds a Bengali word together.
 */
type TypeStep = {
  size: string;
  lh: string;
  ls?: string;
  /** Bengali line-height. Required on anything that can hold a headline. */
  bnLh?: string;
  /** Bengali letter-spacing. Defaults to 0 whenever `ls` is negative. */
  bnLs?: string;
};

const TYPE: Record<string, TypeStep> = {
  // Furniture. Mono, tracked out, tabular — datelines, timecodes, on-air
  // state, section numerals.
  'label-xs': { size: '0.6875rem', lh: '1.2', ls: '0.14em', bnLs: '0.02em' },
  'label-sm': { size: '0.75rem', lh: '1.25', ls: '0.12em', bnLs: '0.02em' },

  // Running text.
  meta: { size: '0.8125rem', lh: '1.45', bnLh: '1.7' },
  'body-sm': { size: '0.875rem', lh: '1.6', bnLh: '1.8' },
  body: { size: '1rem', lh: '1.65', bnLh: '1.85' },
  'body-lg': { size: '1.0625rem', lh: '1.8', bnLh: '1.95' },
  lede: {
    size: 'clamp(1.0625rem, 0.9rem + 0.55vw, 1.3125rem)',
    lh: '1.55',
    ls: '-0.006em',
    bnLh: '1.75',
  },

  // Headlines. Fluid from `head-md` up: a front page that steps at breakpoints
  // reads as a set of layouts, not one layout.
  'head-xs': { size: '1.0625rem', lh: '1.35', ls: '-0.005em', bnLh: '1.5' },
  'head-sm': { size: '1.1875rem', lh: '1.3', ls: '-0.008em', bnLh: '1.45' },
  'head-md': {
    size: 'clamp(1.375rem, 1.15rem + 0.7vw, 1.625rem)',
    lh: '1.22',
    ls: '-0.014em',
    bnLh: '1.38',
  },
  'head-lg': {
    size: 'clamp(1.75rem, 1.35rem + 1.3vw, 2.25rem)',
    lh: '1.15',
    ls: '-0.018em',
    bnLh: '1.32',
  },
  'head-xl': {
    size: 'clamp(2.125rem, 1.55rem + 1.9vw, 3rem)',
    lh: '1.1',
    ls: '-0.022em',
    bnLh: '1.28',
  },

  // Display. The lead story and nothing else.
  'display-sm': {
    size: 'clamp(2.5rem, 1.75rem + 2.5vw, 3.75rem)',
    lh: '1.04',
    ls: '-0.028em',
    bnLh: '1.24',
  },
  'display-md': {
    size: 'clamp(3rem, 1.9rem + 3.6vw, 5rem)',
    lh: '1',
    ls: '-0.032em',
    bnLh: '1.22',
  },
  'display-lg': {
    size: 'clamp(3.5rem, 1.9rem + 5.2vw, 6.5rem)',
    lh: '0.96',
    ls: '-0.036em',
    bnLh: '1.2',
  },
};

const typeUtilities = Object.fromEntries(
  Object.entries(TYPE).map(([name, s]) => {
    const bn: Record<string, string> = {};
    if (s.bnLh) bn.lineHeight = s.bnLh;
    // Any negative tracking is neutralised for Bengali unless a value is given
    // explicitly. This is the rule that stops conjuncts collapsing.
    if (s.bnLs) bn.letterSpacing = s.bnLs;
    else if (s.ls?.startsWith('-')) bn.letterSpacing = '0';

    return [
      `.text-${name}`,
      {
        fontSize: s.size,
        lineHeight: s.lh,
        ...(s.ls ? { letterSpacing: s.ls } : {}),
        ...(Object.keys(bn).length ? { '&:lang(bn)': bn } : {}),
      },
    ];
  }),
);

const config: Config = {
  // The theme is stamped on <html> by a blocking inline script before paint —
  // always, including when the reader has expressed no preference and the OS
  // setting is resolved for them. That is what lets the dark palette be
  // declared exactly once in globals.css instead of twice.
  darkMode: ['class', '[data-theme="dark"]'],

  content: [
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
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
        // The tally lamp. Means "this channel is broadcasting" and means
        // nothing else — never a brand colour, never a generic alert.
        live: {
          DEFAULT: rgb('--live'),
          contrast: rgb('--live-contrast'),
        },
        ok: rgb('--ok-500'),
        warn: rgb('--warn-500'),

        // The raw ramps, for the rare case a specific step is needed (the
        // wordmark, a scrim, a badge that must not move with the theme).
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
        tally: {
          300: rgb('--tally-300'),
          400: rgb('--tally-400'),
          500: rgb('--tally-500'),
          600: rgb('--tally-600'),
          700: rgb('--tally-700'),
        },
        // The studio ramp, for the handful of places that must stay dark
        // regardless of ground — a player chrome, a scrim over photography.
        studio: {
          950: rgb('--s-950'),
          900: rgb('--s-900'),
          850: rgb('--s-850'),
          800: rgb('--s-800'),
          700: rgb('--s-700'),
          500: rgb('--s-500'),
          400: rgb('--s-400'),
          300: rgb('--s-300'),
          100: rgb('--s-100'),
          50: rgb('--s-50'),
        },
      },

      fontFamily: {
        // Latin first, Bengali behind it. Bricolage has no Bengali coverage,
        // so Bengali glyphs fall through to Anek Bangla per character — which
        // is what mixed strings need, and nearly every string here is mixed.
        sans: [
          'var(--font-display)',
          'var(--font-bn-display)',
          'ui-sans-serif',
          'sans-serif',
        ],
        // Headlines. Bengali leads, because headlines usually are Bengali.
        'bn-display': [
          'var(--font-bn-display)',
          'var(--font-display)',
          'sans-serif',
        ],
        // Reading. Tiro Bangla — one weight, by design; never set `font-bold`
        // on it or the browser synthesises a faux-bold that smears conjuncts.
        'bn-text': ['var(--font-bn-text)', 'var(--font-serif)', 'serif'],
        display: ['var(--font-display)', 'var(--font-bn-display)', 'sans-serif'],
        serif: ['var(--font-serif)', 'var(--font-bn-text)', 'serif'],
        // Timecode, on-air state, datelines, section numerals.
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },

      // NOTE: there is deliberately no `fontSize` extend. The editorial scale
      // is registered as utilities in the plugin below so each size can carry
      // its own Bengali correction; see the TYPE table.

      borderRadius: {
        xs: 'var(--radius-xs)',
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
      },

      borderWidth: {
        hair: 'var(--hairline)',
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
        'tally-pulse': {
          '0%, 100%': {
            opacity: '1',
            boxShadow: '0 0 0 0 rgb(var(--live) / 0.55)',
          },
          '70%': { opacity: '0.72', boxShadow: '0 0 0 5px rgb(var(--live) / 0)' },
        },
        shimmer: {
          from: { transform: 'translate3d(-100%, 0, 0)' },
          to: { transform: 'translate3d(100%, 0, 0)' },
        },
      },

      animation: {
        rise: 'rise var(--dur-panel) var(--ease-out) both',
        'tally-pulse': 'tally-pulse 2s var(--ease-in-out) infinite',
        shimmer: 'shimmer 1.6s linear infinite',
      },

      maxWidth: {
        measure: 'var(--measure)',
        shell: 'var(--shell-max)',
      },

      spacing: {
        gutter: 'var(--gutter)',
        section: '4.5rem',
        'section-lg': '7rem',
      },
    },
  },

  plugins: [
    require('@tailwindcss/typography'),

    plugin(({ addUtilities }) => {
      addUtilities({
        ...typeUtilities,

        /* ═══ THE LATTICE ═══════════════════════════════════════════════════
           A newspaper structures a page with rules and whitespace, not with
           boxes. Cards are the lazy container: they wrap every story in
           identical chrome, which flattens a front page into a grid of
           equal-weight tiles no matter what the stories are worth.

           Rules separate without enclosing, they carry hierarchy in their
           weight, and they let a lead story physically dominate its
           neighbours.

           These live here rather than in `@layer utilities` in the stylesheet
           for a load-bearing reason. Hand-authoring `.lg\:rules-x` in CSS does
           not work: Tailwind extracts `lg:rules-x` from the JSX as a
           candidate, fails to resolve `rules-x` as a known utility, and
           tree-shakes the hand-written rule away — so the class ships as a
           no-op. That is exactly what had happened to `lg:rules-between-x`,
           and it was silently breaking every multi-column row on the
           homepage: the vertical column rules never rendered, and the reset
           that was supposed to cancel the stacked-row spacing never fired, so
           items 2..n sat 48px lower than item 1. Registering here makes the
           variants real. */

        /* Stacked items in a column: a hairline and air between each. */
        '.rules-y > * + *': {
          borderTop: 'var(--hairline) solid rgb(var(--border))',
          paddingTop: '1.5rem',
          marginTop: '1.5rem',
        },

        /* Columns side by side: the vertical column rule, the single most
           newspaper-like device there is and one almost no web layout uses.
           Cancels `.rules-y` so the same markup can stack on small screens and
           column up on large ones. */
        '.rules-x > * + *': {
          borderTop: '0',
          marginTop: '0',
          paddingTop: '0',
          borderLeft: 'var(--hairline) solid rgb(var(--border))',
          paddingLeft: 'clamp(1.25rem, 2vw, 2.5rem)',
          marginLeft: '0',
        },

        /* A section opener. Heavier than an item rule so the eye reads it as a
           chapter break rather than a list separator. */
        '.rule-section': {
          borderTop: '2px solid rgb(var(--text-primary))',
        },

        '.rule-item': {
          borderTop: 'var(--hairline) solid rgb(var(--border))',
        },

        '.rule-accent': {
          borderTop: '3px solid rgb(var(--border-accent))',
        },

        /* ═══ SHELL ═════════════════════════════════════════════════════════
           The page runs to the viewport. There is no 1312px centred column any
           more — on a 1920 display that left ~600px of dead margin, which is
           the single loudest tell of a templated site. Width is now bounded
           only by a fluid gutter, and reading comfort is enforced per column
           by `--measure` instead of by starving the whole layout. */
        '.shell': {
          width: '100%',
          maxWidth: 'var(--shell-max)',
          marginInline: 'auto',
          paddingInline: 'var(--gutter)',
        },

        /* Break the shell and run to the viewport edge. A front page needs at
           least one moment that ignores the measure it otherwise obeys.
           `100vw` deliberately, not `100%`: the scrollbar is accounted for by
           the surrounding `overflow-x: clip`. */
        '.bleed': {
          width: '100vw',
          marginLeft: '50%',
          translate: '-50% 0',
        },

        /* ═══ BROADCAST FURNITURE ═══════════════════════════════════════════ */

        /* The dateline: small, letterspaced mono against the Bengali display
           face of the headlines. Section labels, timestamps, timecode. */
        '.dateline': {
          fontFamily: 'var(--font-mono), ui-monospace, monospace',
          fontSize: '0.6875rem',
          fontWeight: '500',
          letterSpacing: '0.14em',
          textTransform: 'uppercase',
          fontVariantNumeric: 'tabular-nums',
          color: 'rgb(var(--text-muted))',
          // Bengali does not take +0.14em: it breaks the joining that holds a
          // word together. It also has no case, so uppercase is a no-op that
          // only risks confusing a screen reader.
          '&:lang(bn)': {
            fontFamily: 'var(--font-bn-display), sans-serif',
            letterSpacing: '0.02em',
            textTransform: 'none',
            fontSize: '0.75rem',
          },
        },

        /* The tally lamp on a studio camera — the light that tells the
           presenter which one is live. */
        '.tally-dot': {
          display: 'inline-block',
          width: '0.4375rem',
          height: '0.4375rem',
          borderRadius: '999px',
          backgroundColor: 'rgb(var(--live))',
          animation: 'tally-pulse 2s var(--ease-in-out) infinite',
        },

        /* Drop-shoulder headline link: the underline grows from the left
           rather than appearing at once, so it reads as the reader's attention
           travelling along the line. */
        '.headline-link': {
          backgroundImage:
            'linear-gradient(rgb(var(--accent)), rgb(var(--accent)))',
          backgroundRepeat: 'no-repeat',
          backgroundPosition: '0 100%',
          backgroundSize: '0% 1px',
          transition: 'background-size var(--dur-panel) var(--ease-out)',
          '@media (hover: hover) and (pointer: fine)': {
            '.group:hover &': { backgroundSize: '100% 1px' },
          },
        },

        /* Keyboard-only escape hatch. With a sticky masthead, an on-air bar
           and a ticker, reaching the story otherwise costs a dozen tab stops
           on every page. */
        '.skip-link': {
          position: 'absolute',
          left: '0.5rem',
          top: '0.5rem',
          zIndex: '100',
          padding: '0.6rem 1rem',
          background: 'rgb(var(--surface-raised))',
          color: 'rgb(var(--text-primary))',
          boxShadow: 'var(--shadow-lg)',
          transform: 'translateY(-160%)',
          transition: 'transform var(--dur-menu) var(--ease-out)',
          '&:focus': { transform: 'translateY(0)' },
        },

        /* Layered scrim for text over photography. A single flat overlay
           either washes out the image or fails to protect the text; two stops,
           weighted toward the corner the text occupies, do both. Uses the
           studio ramp so it stays the same over a photo in either theme. */
        '.scrim-editorial': {
          background: [
            'linear-gradient(to top, rgb(var(--s-950) / 0.9) 0%, rgb(var(--s-950) / 0.58) 30%, rgb(var(--s-950) / 0.1) 66%, transparent 100%)',
            'linear-gradient(to right, rgb(var(--s-950) / 0.55) 0%, transparent 62%)',
          ].join(','),
        },

        /* Fine grain over large flat fills. Flat vector surfaces read as
           sterile at this scale; a barely-perceptible texture gives them
           presence. Inline SVG so it costs no request. */
        '.grain::after': {
          content: '""',
          position: 'absolute',
          inset: '0',
          pointerEvents: 'none',
          opacity: '0.04',
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='140' height='140'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        },

        /* Press feedback, so the interface visibly acknowledges the input. */
        '.pressable': {
          transition: 'transform var(--dur-press) var(--ease-out)',
          '&:active': { transform: 'scale(0.975)' },
        },

        /* Hover effects are gated on a real pointer. On touch, `:hover`
           latches after a tap, so an image that scales on hover stays scaled. */
        '.hover-lift': {
          '@media (hover: hover) and (pointer: fine)': {
            transition:
              'transform var(--dur-menu) var(--ease-out), box-shadow var(--dur-menu) var(--ease-out)',
            '&:hover': {
              transform: 'translateY(-2px)',
              boxShadow: 'var(--shadow-lg)',
            },
          },
        },

        /* Staggered entrance. Delays stay short — long staggers make an
           interface feel slow rather than considered. Never gate interaction
           on these completing. */
        '.stagger > *': {
          animation: 'rise var(--dur-panel) var(--ease-out) both',
        },
        '.stagger > *:nth-child(1)': { animationDelay: '0ms' },
        '.stagger > *:nth-child(2)': { animationDelay: '45ms' },
        '.stagger > *:nth-child(3)': { animationDelay: '90ms' },
        '.stagger > *:nth-child(4)': { animationDelay: '135ms' },
        '.stagger > *:nth-child(5)': { animationDelay: '180ms' },
        '.stagger > *:nth-child(6)': { animationDelay: '225ms' },
        '.stagger > *:nth-child(n + 7)': { animationDelay: '260ms' },
      });
    }),
  ],
};

export default config;
