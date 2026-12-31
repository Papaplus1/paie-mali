/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./public/**/*.html",
    "./public/**/*.js",
  ],
  theme: {
    extend: {
      colors: {
        brand: '#0F766E',
        skybrand: '#0284C7',
      },
    },
  },
  plugins: [],
};