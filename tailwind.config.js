// Tailwind build (replaces https://cdn.tailwindcss.com, 2026-10-01).
// Build: npm run build:css  -> assets/tailwind.css (then sync to /var/www/<site>/assets/).
// The CDN generated classes at runtime from the live DOM; the safelist below
// covers classes that only exist in dynamically built strings.
module.exports = {
  content: [
    './*.html',
    './{landing-page,leaderboard,stats,tools,proposals,seasons,js,assets,lib,server,config}/**/*.{html,js}',
    './*.js',
  ],
  safelist: require('./tailwind.safelist.json'),
  // 2026-10-07 : accent d'interface unique (orange légendaire WoW), piloté par --guez-accent-rgb (assets-src/tailwind.input.css).
  theme: {
    extend: {
      colors: {
        accent: {
          DEFAULT: 'rgb(var(--guez-accent-rgb) / <alpha-value>)',
          strong: 'rgb(var(--guez-accent-strong-rgb) / <alpha-value>)',
        },
      },
    },
  },
  plugins: [],
};
