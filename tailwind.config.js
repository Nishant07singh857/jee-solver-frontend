/** @type {import('tailwindcss').Config} */
// P2: pehle ye file 0 byte thi — Tailwind kabhi wire hi nahi hua tha,
// lekin profile/results/progress/questions jaise pages utility classes
// par bane the aur bina style render hote the. Ab content paths sahi
// hain. Preflight jaan-boojh kar band hai: maujooda pages landing.css
// ke reset + inline/styled-jsx par chalte hain, poora preflight reset
// unki UI badal deta. Utilities phir bhi poori milti hain; border
// utilities ke liye chhota sa base styles/globals.css mein hai.
module.exports = {
  content: [
    './pages/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
    // P3: lib/ hooks can return class strings; scanning it costs
    // nothing and prevents silently-missing utilities.
    './lib/**/*.{js,jsx}',
  ],
  corePlugins: {
    preflight: false,
  },
  theme: {
    extend: {},
  },
  plugins: [],
};
