/** @type {import('tailwindcss').Config} */
// Design system: Tailwind theme styles/globals.css ke CSS vars se
// map hai — ek hi source, do jagah rang nahi. `bg-primary`,
// `text-muted`, `rounded-lg`, `font-sans` sab wahi token dete
// hain jo .btn-primary/.card jaisi utility classes deti hain.
// Preflight jaan-boojh kar band hai: maujooda pages globals ke
// reset + inline/styled-jsx par chalte hain, poora preflight
// reset unki UI badal deta. Utilities phir bhi poori milti hain.
module.exports = {
  darkMode: ['selector', "html[data-premium-theme='dark']"],
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    // lib/ hooks can return class strings; scanning it costs
    // nothing and prevents silently-missing utilities.
    './lib/**/*.{js,jsx}',
  ],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {
      colors: {
        // Semantic rang — value hamesha var(), HEX yahan nahi.
        bg: 'var(--color-bg)',
        surface: {
          DEFAULT: 'var(--color-surface)',
          2: 'var(--color-surface-2)',
          hover: 'var(--color-surface-hover)',
        },
        primary: {
          DEFAULT: 'var(--color-action-primary)',
          hover: 'var(--color-action-primary-hover)',
          active: 'var(--color-action-primary-active)',
          soft: 'var(--color-action-soft)',
        },
        'on-primary': 'var(--color-on-primary)',
        success: {
          DEFAULT: 'var(--color-success)',
          bg: 'var(--color-success-bg)',
          soft: 'var(--color-success-soft)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          bg: 'var(--color-warning-bg)',
          soft: 'var(--color-warning-soft)',
        },
        error: {
          DEFAULT: 'var(--color-error)',
          bg: 'var(--color-error-bg)',
          soft: 'var(--color-error-soft)',
        },
        info: {
          DEFAULT: 'var(--color-info)',
          bg: 'var(--color-info-bg)',
          soft: 'var(--color-info-soft)',
        },
        ink: 'var(--color-text)',
        'ink-strong': 'var(--color-text-strong)',
        muted: 'var(--color-text-muted)',
        link: {
          DEFAULT: 'var(--color-text-link)',
          hover: 'var(--color-text-link-hover)',
        },
        line: {
          DEFAULT: 'var(--color-border)',
          strong: 'var(--color-border-strong)',
        },
      },
      fontFamily: {
        // Inter body/UI ke liye; Syne sirf display/landing.
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'sans-serif'],
        display: ['Syne', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SF Mono', 'Menlo', 'Consolas', 'monospace'],
      },
      // Guide type scale ke upar ke step (baaki Tailwind default
      // pehle se 12/14/16 par hain, unhe chheda nahi).
      fontSize: {
        display: ['48px', { lineHeight: '1.2', fontWeight: '700' }],
      },
      // Radius scale guide par: 4/8/12/16/full
      // (rounded-sm/md/lg/xl/full).
      borderRadius: {
        sm: 'var(--radius-sm)',
        md: 'var(--radius-md)',
        lg: 'var(--radius-lg)',
        xl: 'var(--radius-xl)',
        full: 'var(--radius-full)',
      },
      // Spacing 8-point grid — Tailwind ka default scale pehle
      // se 4pt hai; token step yahan tay karke likhe hain taaki
      // p-4/gap-6 jaisi class aur var(--space-*) ek hi naap dein.
      spacing: {
        1: 'var(--space-1)',
        2: 'var(--space-2)',
        3: 'var(--space-3)',
        4: 'var(--space-4)',
        6: 'var(--space-6)',
        8: 'var(--space-8)',
        12: 'var(--space-12)',
        16: 'var(--space-16)',
        touch: 'var(--touch-target)',
      },
      boxShadow: {
        1: 'var(--shadow-1)',
        2: 'var(--shadow-2)',
        3: 'var(--shadow-3)',
        glow: 'var(--shadow-glow)',
      },
      transitionDuration: {
        fast: '150ms',
        base: '250ms',
        slow: '400ms',
      },
      transitionTimingFunction: {
        out: 'cubic-bezier(0.2, 0, 0, 1)',
        'in-out': 'cubic-bezier(0.4, 0, 0.2, 1)',
      },
      maxWidth: {
        container: 'var(--container)',
        'container-wide': 'var(--container-wide)',
        measure: 'var(--measure)',
      },
      zIndex: {
        raised: 'var(--z-raised)',
        sticky: 'var(--z-sticky)',
        dropdown: 'var(--z-dropdown)',
        modal: 'var(--z-modal)',
        toast: 'var(--z-toast)',
      },
      // Tay breakpoint — 640/768/1024/1280 hi use karo.
      screens: {
        sm: '640px',
        md: '768px',
        lg: '1024px',
        xl: '1280px',
      },
    },
  },
  plugins: [],
};
