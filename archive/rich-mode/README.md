# rich mode (archived)

The old "rich" homepage mode (hero, work bento, experience, tech stack, NeatBackground gradient), removed from the site in favour of the minimal mode only.
Not built: `archive/` is outside the vite entries, `tsconfig.app.json` (`include: ["src"]`) and eslint (ignored).
To restore: move the folders back under `src/` (same relative paths), re-add the rich branch and `[rich_mode]` toggle in `src/App.tsx` / `MinimalPortfolio.tsx`, and `npm i @firecms/neat`.
