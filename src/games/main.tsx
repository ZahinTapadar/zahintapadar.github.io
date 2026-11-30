import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import '../index.css'
import '../theme/theme.ts'
import Games from './Games.tsx'

const app = (
  <StrictMode>
    <Games />
    {/* Vercel Analytics only exists on the Vercel deployment, not GitHub Pages */}
    {!location.hostname.endsWith('github.io') && <Analytics />}
  </StrictMode>
)

// The production build pre-renders #root (src/prerender.tsx); dev and any unrendered page mount from scratch
const root = document.getElementById('root')!
if (root.hasChildNodes()) hydrateRoot(root, app)
else createRoot(root).render(app)
