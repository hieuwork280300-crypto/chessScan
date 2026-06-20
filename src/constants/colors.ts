// Raw hex tokens for use in JS (SVG, Board, Icon colors). UI styling uses NativeWind
// classes from tailwind.config.js; these mirror the same values for non-className contexts.

export const C = {
  sage: '#5C7A6B',
  amber: '#D4A24A',
  bg: '#FAF7F2', bgD: '#16181B',
  ink: '#1A1A1A', inkD: '#ECECEC',
  sub: '#6B6B6B', subD: '#9C9C9C',
  card: '#FFFFFF', cardD: '#1E2024',
  line: '#ECE6DC', lineD: '#2A2D31',
  boardLight: '#E8DDC8', boardDark: '#A88B6C',
  neg: '#C2533F', // negative eval / danger red (shared by eval text, "losing" verdict, error banners)
  paper: '#FCFAF4', paperInk: '#33312b', paperLine: '#EadFC9', paperLabel: '#9a8e74',
  white: '#FFFFFF',
  // Move-quality colours (game review). FIVE clearly-distinct HUES — green / pale-green / yellow /
  // orange / red — so grades are easy to tell apart at a glance (the old scale was two shades of
  // amber + two of sage, indistinguishable, esp. in dark mode). Used as the chip text + tint.
  qual: {
    best: '#4E9367', good: '#7FB08A', inaccuracy: '#C7972F', mistake: '#DB7A33', blunder: '#C2533F',
  },
} as const;

// Theme-aware ink / sub helpers for SVG/icon contexts.
export const ink = (dark: boolean) => (dark ? C.inkD : C.ink);
export const sub = (dark: boolean) => (dark ? C.subD : C.sub);
