// Reads the Obsidian "Library" vault and writes what the /books/ page needs:
//   src/books/books.json            (committed)
//   public/books/covers/<slug>.webp (committed, 300px wide)
// The site build never touches the vault; rerun this (`npm run books`) after
// reading something. Needs ImageMagick (`magick`) for resizing and colour sampling.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync, existsSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const vault = process.env.VAULT ?? join(homedir(), 'Obsidian/Library')
const reading = join(vault, 'Reading')
const coverOut = join(root, 'public/books/covers')

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const slugify = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const clean = (s) => s.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? a).replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim()
const clip = (s, n = 170) => (s.length <= n ? s : s.slice(0, n).replace(/\s+\S*$/, '') + '…')

function notes(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) return f === 'covers' ? [] : notes(p)
    return f.endsWith('.md') ? [p] : []
  })
}

function parse(file) {
  const raw = readFileSync(file, 'utf8')
  const m = raw.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!m) throw new Error(`no frontmatter: ${file}`)
  const fm = {}
  for (const line of m[1].split('\n')) {
    const i = line.indexOf(':')
    if (i > 0 && !line.startsWith(' ')) fm[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^"(.*)"$/, '$1')
  }
  const body = m[2]
  // excerpt: the `>` quote under the frontmatter, else the first paragraph of "## Thoughts"; only when non-empty
  const quote = clean(body.match(/^>[ \t]*(.*)$/m)?.[1] ?? '')
  const thoughts = clean(body.match(/^## Thoughts[ \t]*\n+((?:(?!#|>|\*\*Contents)[^\n]+\n?)+)/m)?.[1] ?? '')
  return { fm, excerpt: clip(quote || thoughts) || null }
}

// "- [ ] **November 2026** — [[A]], [[B]]"  ->  { A: { month: '2026-11', idx: 0 }, B: { month: '2026-11', idx: 1 } }
function planned() {
  const out = {}
  let idx = 0
  for (const line of readFileSync(join(vault, 'Reading Roadmap.md'), 'utf8').split('\n')) {
    const m = line.match(/\*\*(\w+) (\d{4})\*\*\s+—\s+(.*)$/)
    const mi = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1
    if (mi < 0) continue
    for (const t of m[3].matchAll(/\[\[([^\]|#]+)/g)) out[t[1].trim()] = { month: `${m[2]}-${String(mi + 1).padStart(2, '0')}`, idx: idx++ }
  }
  return out
}

// Most prominent colour that is not near-black/white, weighted towards saturated ones.
function dominant(img) {
  const out = execFileSync('magick', [img, '-alpha', 'remove', '-resize', '64x64!', '-colors', '8', '-depth', '8', '-format', '%c', 'histogram:info:']).toString()
  let best = { w: -1, rgb: [90, 90, 90] }
  for (const m of out.matchAll(/(\d+):\s*\((\d+),(\d+),(\d+)/g)) {
    const [n, r, g, b] = m.slice(1).map(Number)
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    const sat = mx ? (mx - mn) / mx : 0, l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    const w = n * (0.25 + sat) * (l < 0.1 || l > 0.93 ? 0.25 : 1)
    if (w > best.w) best = { w, rgb: [r, g, b] }
  }
  const [r, g, b] = best.rgb
  const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  const hex = '#' + best.rgb.map((v) => v.toString(16).padStart(2, '0')).join('')
  return { color: hex, ink: l > 0.55 ? '#1a1612' : '#f3eee4' }
}

if (!existsSync(reading)) throw new Error(`vault not found: ${reading} (set VAULT=/path/to/Library)`)
const plan = planned()
rmSync(coverOut, { recursive: true, force: true })
mkdirSync(coverOut, { recursive: true })

const books = notes(reading).map((file) => {
  const { fm, excerpt } = parse(file)
  const slug = slugify(fm.title)
  const src = join(reading, 'covers', fm.cover?.replace(/^\[\[|\]\]$/g, '') ?? '')
  let cover = null, color = { color: '#555555', ink: '#f3eee4' }
  if (fm.cover && existsSync(src)) {
    execFileSync('magick', [src, '-alpha', 'remove', '-resize', '300x', '-strip', '-quality', '78', '-define', 'webp:method=6', join(coverOut, `${slug}.webp`)])
    cover = `/books/covers/${slug}.webp`
    color = dominant(src)
  } else console.warn(`no cover: ${fm.title}`)
  const num = (v) => (v === undefined || v === '' ? null : Number(v))
  return {
    slug, title: fm.title, author: fm.author, section: fm.section,
    series: fm.series && fm.series !== 'Standalone' ? fm.series : null,
    seriesOrder: num(fm.series_order), readOrder: num(fm.read_order),
    status: fm.status === 'finished' ? 'finished' : 'to-read',
    started: fm.started || null, finished: fm.finished || null,
    rating: fm.rating ? Number(fm.rating.split('/')[0]) : null,
    planned: plan[fm.title]?.month ?? null, planIdx: plan[fm.title]?.idx ?? 1e9, excerpt, cover, ...color,
  }
})

// Shelf order, which the page uses as is. Finished: oldest first (undated ones, read before the
// vault tracked dates, come first). To-read: the roadmap's month-by-month plan, then whatever it
// leaves unscheduled by read_order. (read_order alone is not chronological, e.g. it puts Stormlight
// after the First Law; the roadmap is the actual plan.)
const when = (b) => b.finished ?? b.started ?? ''
const fin = books.filter((b) => b.status === 'finished').sort((a, b) => when(a).localeCompare(when(b)) || a.title.localeCompare(b.title))
const todo = books.filter((b) => b.status !== 'finished').sort((a, b) => a.planIdx - b.planIdx || (a.readOrder ?? 1e9) - (b.readOrder ?? 1e9) || a.title.localeCompare(b.title))
const sorted = [...fin, ...todo].map(({ planIdx, ...b }) => b) // eslint-disable-line no-unused-vars
mkdirSync(join(root, 'src/books'), { recursive: true })
writeFileSync(join(root, 'src/books/books.json'), JSON.stringify(sorted, null, 1) + '\n')
const done = books.filter((b) => b.status === 'finished').length
console.log(`${books.length} books (${done} finished, ${books.length - done} to-read), ${books.filter((b) => b.cover).length} covers`)
