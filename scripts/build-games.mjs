// Builds src/games/games.json and public/games/*.webp for /games/.
//   node scripts/build-games.mjs [local.json] [details.json]   (or GAMES_LOCAL / GAMES_DETAILS)
// local.json:   { appid: { minutes, last } }  from the Steam client's localconfig.vdf
// details.json: { appid: { name, type, header_image, short_description, developers, genres, ok } }
//               from Steam's store appdetails API
// The site build only reads the two outputs, which are committed, so it never needs the inputs.
import { readFileSync, writeFileSync, existsSync, mkdirSync, rmSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SCRATCH = '/private/tmp/claude-501/-Users-macbookair-Programming/e156ee3f-5a00-4cf3-9864-13467252fcf6/scratchpad/games'
const localPath = process.argv[2] ?? process.env.GAMES_LOCAL ?? join(SCRATCH, 'local.json')
const detailsPath = process.argv[3] ?? process.env.GAMES_DETAILS ?? join(SCRATCH, 'details.json')
const OUT_DIR = join(ROOT, 'public/games')
const POSTERS = 23 // the poster wall: top N by hours get tall library art
const NOT_GAMES = new Set(['Utilities', 'Software Training', 'Animation & Modeling', 'Design & Illustration',
  'Video Production', 'Audio Production', 'Photo Editing', 'Web Publishing'])
const SPACEWAR = '480'

const local = JSON.parse(readFileSync(localPath, 'utf8'))
const details = JSON.parse(readFileSync(detailsPath, 'utf8'))

const counts = { total: 0, unresolved: 0, demo: 0, dlc: 0, software: 0 }
const kept = []
for (const [id, d] of Object.entries(details)) {
  counts.total++
  if (!d.ok) counts.unresolved++
  else if (d.type === 'demo') counts.demo++
  else if (d.type === 'dlc') counts.dlc++
  else if (d.type !== 'game' || id === SPACEWAR || d.genres.some((g) => NOT_GAMES.has(g))) counts.software++
  else kept.push({ id, d, ...local[id] })
}
kept.sort((a, b) => b.minutes - a.minutes)

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function download(url, file) {
  const res = await fetch(url)
  if (!res.ok) return false
  writeFileSync(file, Buffer.from(await res.arrayBuffer()))
  return true
}
// source art -> webp, `width` px wide
function convert(src, out, width) {
  execFileSync('magick', [src, '-resize', `${width}x`, '-strip', '-quality', '72', out])
}

mkdirSync(OUT_DIR, { recursive: true })
const tmp = join(tmpdir(), `build-games-${process.pid}.img`)
const games = []
let posters = 0
for (const [i, g] of kept.entries()) {
  const out = join(OUT_DIR, `${g.id}.webp`)
  let poster = i < POSTERS
  // an existing file is reusable only if its shape matches the wanted variant (tall = portrait);
  // a game can move between the wall and the mosaic between runs
  let have = null // null: no file, else 'tall' | 'wide'
  if (existsSync(out)) {
    const [w, h] = execFileSync('magick', ['identify', '-format', '%w %h', out]).toString().split(' ').map(Number)
    have = h > w ? 'tall' : 'wide'
  }
  if (have !== (poster ? 'tall' : 'wide')) {
    let ok = false
    if (poster) {
      ok = await download(`https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${g.id}/library_600x900.jpg`, tmp)
      await sleep(120)
      if (ok) convert(tmp, out, 300)
      else poster = false // no tall art for this one: fall back to the header
    }
    if (!poster) {
      // header_image can be null in the API; the CDN path is the same art
      ok = await download(g.d.header_image ?? `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`, tmp)
      await sleep(120)
      if (!ok) throw new Error(`no art for ${g.id} ${g.d.name}`)
      convert(tmp, out, 230)
    }
  }
  if (poster) posters++
  const desc = (g.d.short_description ?? '').replace(/\s+/g, ' ').trim()
  games.push({
    id: Number(g.id),
    name: g.d.name.replace(/[™®©]/g, '').trim(),
    minutes: g.minutes,
    last: new Date(g.last * 1000).toISOString().slice(0, 10),
    genres: g.d.genres.slice(0, 3),
    dev: g.d.developers?.[0] ?? null,
    desc: desc.length > 220 ? desc.slice(0, 220).replace(/\s+\S*$/, '') + '…' : desc,
    poster: poster,
  })
}
rmSync(tmp, { force: true })
// drop art for games no longer on the page
const keep = new Set(games.map((g) => `${g.id}.webp`))
for (const f of readdirSync(OUT_DIR)) if (!keep.has(f)) rmSync(join(OUT_DIR, f))

writeFileSync(join(ROOT, 'src/games/games.json'), JSON.stringify(games, null, 1) + '\n')
const hours = Math.round(games.reduce((s, g) => s + g.minutes, 0) / 60)
console.log(`kept ${games.length} games (${posters} tall posters), ${hours} h`)
console.log('excluded:', counts)
