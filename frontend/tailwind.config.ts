import type { Config } from 'tailwindcss';

/**
 * Design tokens (UI foundation — Phase A).
 * Colours resolve to CSS variables defined in `src/app/globals.css` as RGB
 * channels, so opacity modifiers (`bg-brand-600/20`) work and a future dark
 * theme only has to redefine the variables. `brand` currently equals
 * Tailwind's green scale, so swapping `green-*` → `brand-*` is visually
 * identical. Use `brand-*` + the semantic names for all NEW code.
 */
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  // Follow the app's theme (lib/theme.ts puts .dark on <html>), NOT the OS —
  // the default 'media' applied every dark: class on a light app for OS-dark users.
  darkMode: 'class',
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    // Class names kept in helpers (avatar colours, status tones…) must be
    // scanned too, or Tailwind drops them: avatars rendered with no colour.
    './src/lib/**/*.{js,ts,jsx,tsx}',
    './src/context/**/*.{js,ts,jsx,tsx}',
    './src/hooks/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: {
          50: v('brand-50'),
          100: v('brand-100'),
          200: v('brand-200'),
          300: v('brand-300'),
          400: v('brand-400'),
          500: v('brand-500'),
          600: v('brand-600'),
          700: v('brand-700'),
          800: v('brand-800'),
          900: v('brand-900'),
        },
        surface: v('surface'),
        sunken: v('sunken'),
        line: v('line'),
        ink: v('ink'),
        muted: v('muted'),
        // CodesApp brand tile (dashboard heroes): navy + cyan accent.
        navy: { DEFAULT: v('navy'), 2: v('navy-2'), line: v('navy-line') },
        accent: v('accent'),
      },
      fontFamily: {
        sans: [
          'var(--font-sans)',
          'ui-sans-serif',
          'system-ui',
          '-apple-system',
          'Segoe UI',
          'sans-serif',
        ],
      },
      // Motion system: CSS-only animations (timings mirror lib/motion.ts).
      // globals.css downgrades them for data-motion=reduced|off.
      keyframes: {
        shimmer: { to: { backgroundPosition: '-200% 0' } },
        'fade-in': { from: { opacity: '0' }, to: { opacity: '1' } },
        'fade-up': {
          from: { opacity: '0', transform: 'translateY(10px)' },
          to: { opacity: '1', transform: 'none' },
        },
        'scale-in': {
          from: { opacity: '0', transform: 'scale(.95)' },
          to: { opacity: '1', transform: 'none' },
        },
        'pop-in': {
          from: { opacity: '0', transform: 'translateY(-4px) scale(.96)' },
          to: { opacity: '1', transform: 'none' },
        },
        'pop-up': {
          from: { opacity: '0', transform: 'translateY(4px) scale(.96)' },
          to: { opacity: '1', transform: 'none' },
        },
        'slide-in-right': { from: { transform: 'translateX(100%)' }, to: { transform: 'none' } },
        // Uses the independent `translate` property so it composes with an
        // element's own -translate-x-1/2 centering (floating bulk bars).
        rise: { from: { opacity: '0', translate: '0 16px' }, to: { opacity: '1', translate: '0 0' } },
        pop: {
          '0%': { transform: 'scale(.6)' },
          '60%': { transform: 'scale(1.18)' },
          '100%': { transform: 'scale(1)' },
        },
        'row-flash': {
          '0%': { backgroundColor: 'rgb(var(--brand-100))' },
          '100%': { backgroundColor: 'transparent' },
        },
        'typing-dot': {
          '0%, 80%, 100%': { transform: 'translateY(0)', opacity: '.4' },
          '40%': { transform: 'translateY(-3px)', opacity: '1' },
        },
      },
      animation: {
        shimmer: 'shimmer 1.4s linear infinite',
        'fade-in': 'fade-in .18s cubic-bezier(.2,.8,.2,1) both',
        'fade-up': 'fade-up .26s cubic-bezier(.2,.8,.2,1) both',
        'scale-in': 'scale-in .2s cubic-bezier(.2,.9,.3,1.15) both',
        'pop-in': 'pop-in .16s cubic-bezier(.2,.8,.2,1) both',
        'pop-up': 'pop-up .16s cubic-bezier(.2,.8,.2,1) both',
        'slide-in-right': 'slide-in-right .28s cubic-bezier(.2,.8,.2,1) both',
        pop: 'pop .34s cubic-bezier(.2,.9,.3,1.3)',
        rise: 'rise .26s cubic-bezier(.2,.9,.3,1.15) both',
        'row-flash': 'row-flash 1.4s ease-out',
        'typing-dot': 'typing-dot 1s infinite',
      },
    },
  },
  plugins: [],
};

export default config;
