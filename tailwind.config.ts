import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./app/**/*.{ts,tsx}', './components/**/*.{ts,tsx}', './lib/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        canvas: '#F5F1E9',
        card: '#E9E1D4',
        ink: '#191919',
        accent: '#A58B68',
        muted: '#77736C',
      },
      fontFamily: {
        serif: ['"Playfair Display"', 'Georgia', 'serif'],
        sans: ['"DM Sans"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        soft: '0 1px 2px rgba(25,25,25,0.04), 0 8px 24px -12px rgba(25,25,25,0.12)',
      },
    },
  },
  plugins: [],
};

export default config;
