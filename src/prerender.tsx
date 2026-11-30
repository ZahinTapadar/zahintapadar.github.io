// Build-time only (loaded by the `prerender()` plugin in vite.config.ts, never bundled for the browser):
// the static HTML for pages whose first paint should not wait for JavaScript. The React tree must render
// identically here and in the browser: nothing may read window, document or storage while rendering.
import { renderToString } from 'react-dom/server'
import Books from './books/Books.tsx'
import Games from './games/Games.tsx'

export const pages: Record<string, () => string> = {
  'books/index.html': () => renderToString(<Books />),
  'games/index.html': () => renderToString(<Games />),
}
