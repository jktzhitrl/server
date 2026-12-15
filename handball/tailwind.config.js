/** @type {import('tailwindcss').Config} */
// Vereinsdesign der HSG Wolfen 2000: Navy und Gelb, Überschriften in Oswald, Text in Inter.
// Die Graustufen ("slate") sind leicht ins Navy getönt, damit Hell- und Dunkelmodus zur Webseite passen.
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        brand: 'rgb(var(--brand) / <alpha-value>)',
        brand2: 'rgb(var(--brand2) / <alpha-value>)',
        navy: { DEFAULT: '#0b1d4d', 2: '#102a6b', 3: '#1b3a8a' },
        nacht: '#06112e',
        gelb: { DEFAULT: '#f7c600', hell: '#ffd84d' },
        slate: {
          50: '#f4f6fb',
          100: '#e9edf6',
          200: '#d6ddec',
          300: '#b9c3dd',
          400: '#8c98b9',
          500: '#606d92',
          600: '#46547a',
          700: '#2e3c66',
          800: '#16295c',
          900: '#0b1d4d',
          950: '#06112e',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
        display: ['Oswald', 'Impact', 'Inter', 'sans-serif'],
      },
      borderRadius: {
        xl: '0.5rem',
        '2xl': '0.625rem',
      },
    },
  },
  plugins: [],
};
