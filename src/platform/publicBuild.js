// True only in `npm run build:pages` (vite.pages.config.js): the public site leaves out assets without clear rights.
export const PUBLIC_BUILD = import.meta.env?.MODE === 'pages';
