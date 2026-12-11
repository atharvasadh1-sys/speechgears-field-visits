/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        navy: { 50: '#eef3fa', 100: '#d6e1f1', 600: '#1d3f72', 700: '#163261', 800: '#10274d', 900: '#0b1c38' },
        teal: { 50: '#e8f8f7', 100: '#c5eeeb', 500: '#14a39a', 600: '#0f8a83', 700: '#0c6f69' },
      },
      fontFamily: { sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'] },
    },
  },
  plugins: [],
};
