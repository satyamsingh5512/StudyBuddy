import { ACCENT_IDS } from '@/types/content';

const FONT_IDS = ['sans', 'mono', 'serif'] as const;

/** First path segments of pages rendered without <Layout> (landing, auth, legal). */
const PUBLIC_ROUTE_SEGMENTS = [
  '',
  'about',
  'auth',
  'contact',
  'onboarding',
  'privacy',
  'reset-password',
  'support',
  'terms',
] as const;

/** Executed inline by the root layout so saved appearance is applied before first paint. */
export const APPEARANCE_PREPAINT_SCRIPT = `
(function () {
  const root = document.documentElement;
  let theme = 'light';

  try {
    const storedTheme = localStorage.getItem('theme');
    if (storedTheme === 'dark' || storedTheme === 'light') {
      theme = storedTheme;
    } else if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  } catch (error) {
    if (window.matchMedia('(prefers-color-scheme: dark)').matches) {
      theme = 'dark';
    }
  }

  root.classList.toggle('dark', theme === 'dark');
  root.dataset.theme = theme;
  root.style.colorScheme = theme;

  // Signed-in app routes use the app dark palette (src/styles/app-dark.css).
  // <Layout> keeps this in sync after client-side navigation.
  try {
    const segment = (window.location && window.location.pathname || '').split('/')[1] || '';
    const publicRoutes = ${JSON.stringify(PUBLIC_ROUTE_SEGMENTS)};
    if (window.location && !publicRoutes.includes(segment)) root.dataset.surface = 'app';
  } catch (error) {
    // Without a location the public palette is the safe default.
  }

  try {
    const appearance = JSON.parse(localStorage.getItem('studybuddy_appearance') || '{}');
    const fonts = ${JSON.stringify(FONT_IDS)};
    const accents = ${JSON.stringify(ACCENT_IDS)};
    root.dataset.font = fonts.includes(appearance.font) ? appearance.font : 'sans';
    root.dataset.accent = accents.includes(appearance.accent) ? appearance.accent : 'blue';
  } catch (error) {
    root.dataset.font = 'sans';
    root.dataset.accent = 'blue';
  }
})();
`;
