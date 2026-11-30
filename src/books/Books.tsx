import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import '../components/MinimalPortfolio.css';
import './Books.css';
import ThemeToggle from '../theme/ThemeToggle';
import { THEMES, type ThemeId } from '../theme/theme';
import { TermPrompt } from '../components/TerminalPanel';
import data from './books.json';

// src/books/books.json is generated from the Obsidian vault by scripts/build-books.mjs
interface Book {
    slug: string; title: string; author: string; section: string;
    series: string | null; seriesOrder: number | null;
    status: 'finished' | 'to-read';
    started: string | null; finished: string | null; rating: number | null;
    planned: string | null; excerpt: string | null;
    cover: string | null; color: string;
}
// Already in shelf order: finished oldest first, then the roadmap's month-by-month plan
const books = data as Book[];
const read = books.filter((b) => b.status === 'finished');
const next = books.filter((b) => b.status !== 'finished');

const MON = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const day = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MON[m - 1]} ${y}`; };
const month = (ym: string) => { const [y, m] = ym.split('-').map(Number); return `${MON[m - 1]} ${y}`; };

// Spine text: black or white, whichever reads better on the spine as painted. A dim (roadmap)
// spine is its cover colour faded into the page by --next-veil, so it depends on the theme.
// The page is pre-rendered without knowing the theme, so every theme's ink goes into the markup
// (--ink-<theme>) and Books.css picks one by <html data-theme>. These are each theme's --bg and
// --next-veil from themes.css; keep them in step.
const PAGE: Record<ThemeId, { bg: string; veil: number }> = {
    'event-horizon': { bg: '#05060a', veil: 0.5 },
    lovebites: { bg: '#fdf2f4', veil: 0.55 },
};
const rgb = (hex: string) => {
    const h = hex.trim().replace('#', '');
    const f = h.length === 3 ? h.replace(/./g, '$&$&') : h;
    return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) || 0);
};
const lum = ([r, g, b]: number[]) => {
    const [R, G, B] = [r, g, b].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
// white beats black when (1.05)/(L+.05) > (L+.05)/.05, i.e. L below ~0.179
const inkFor = (color: string, veil = 0, bg = '#000') => {
    const [a, b] = [rgb(color), rgb(bg)];
    return lum(a.map((v, i) => v * (1 - veil) + b[i] * veil)) > 0.179 ? '#000' : '#fff';
};

// Fetch a cover ahead of the click that opens it, once per book
const warmed = new Set<string>();
const warm = (src: string | null) => {
    if (!src || warmed.has(src)) return;
    warmed.add(src);
    new Image().src = src;
};

// A stable pseudo-random 0..1 per book, so spines differ in size but never reshuffle
const rand = (s: string, salt: number) => {
    let h = 2166136261 ^ salt;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return ((h >>> 0) % 1000) / 1000;
};

function when(b: Book, i: number): string {
    if (b.status === 'finished') {
        return b.finished ? `read ${day(b.finished)}` : b.started ? `read · started ${day(b.started)}` : 'read';
    }
    const n = `next up #${i + 1}`;
    return b.planned ? `${n} · planned ${month(b.planned)}` : `${n} · unscheduled`;
}

const label = (b: Book, i: number) =>
    [b.title, b.author, when(b, i), b.rating != null && `${b.rating} out of 10`].filter(Boolean).join(', ');


// ---- Open / close motion (FLIP) ----------------------------------------------------------------
// The state change re-flows the shelves instantly; we then play every element from where it visually
// was to where it now is, with transforms only (compositor friendly). Positions are taken relative to
// the nearest flipped ancestor, so a section gliding down and a spine gliding inside it add up.
const FLIP = 'section, .slot, .books-note, .books-eof';
const EASE = 'cubic-bezier(.2, .8, .2, 1)';
const MOVE = 420; // ms, the travel of a cover or a neighbour
const LEAD = 70; // ms, the cover waits for the panel to fade on close, the panel waits for the cover on open
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Box { x: number; y: number; w: number; h: number }
const rel = (r: DOMRect, to: DOMRect): Box => ({ x: r.left - to.left, y: r.top - to.top, w: r.width, h: r.height });

// Everything that can move, relative to its flip-parent (or to the page container)
function measure(root: HTMLElement) {
    const els = [...root.querySelectorAll<HTMLElement>(FLIP)];
    const rects = new Map<Element, DOMRect>(els.map((e) => [e, e.getBoundingClientRect()]));
    const base = root.getBoundingClientRect();
    return new Map(els.map((e) => [e, rel(rects.get(e)!, rects.get(e.parentElement!.closest(FLIP)!) ?? base)]));
}

// A visual-only copy that can't be focused, announced or found by the shelf's queries
function ghostOf(el: Element) {
    const g = el.cloneNode(true) as HTMLElement;
    g.querySelectorAll('[id], [data-nav], [aria-controls], [aria-label]').forEach((n) => {
        n.removeAttribute('id'); n.removeAttribute('data-nav'); n.removeAttribute('aria-controls'); n.removeAttribute('aria-label');
    });
    g.querySelectorAll('button').forEach((n) => { n.tabIndex = -1; });
    g.setAttribute('aria-hidden', 'true');
    g.setAttribute('inert', '');
    return g;
}

interface Leaving { clone: HTMLElement; box: Box; cover?: Box; panelOpacity?: string }
interface Snap {
    pos: Map<Element, Box>;
    closing: { slug: string } & Leaving | null; // the open book that is about to close
    spine: Leaving | null; // the spine that is about to open
}

// Called before the state changes, while the DOM still shows the old layout (and any animation in flight)
function snapshot(root: HTMLElement, opening: string | null): Snap {
    const pos = measure(root);
    const leaving = (el: HTMLElement | null, withPanel: boolean): Leaving | null => {
        if (!el) return null;
        const c = el.closest('.case')!.getBoundingClientRect();
        const cover = el.querySelector('.open-cover');
        const panel = el.querySelector('.open-panel');
        return {
            clone: ghostOf(el), box: rel(el.getBoundingClientRect(), c),
            ...(withPanel && cover && panel && { cover: rel(cover.getBoundingClientRect(), c), panelOpacity: getComputedStyle(panel).opacity }),
        };
    };
    const book = root.querySelector<HTMLElement>('.slot .open-book');
    const slug = book?.closest<HTMLElement>('.slot')?.dataset.slot;
    const closing = slug && slug !== opening ? { slug, ...leaving(book, true)! } : null;
    const spine = opening ? leaving(root.querySelector<HTMLElement>(`.slot[data-slot="${opening}"] .spine`), false) : null;
    return { pos, closing, spine };
}

// Called in a layout effect, after the DOM shows the new layout and before it is painted
function play(root: HTMLElement, snap: Snap, open: string | null, live: Animation[], ghosts: HTMLElement[]) {
    // an interrupted ghost freezes where it is and fades out; running animations of live elements are dropped
    // (their old visual position is already in the snapshot)
    ghosts.splice(0).forEach((g) => {
        g.getAnimations({ subtree: true }).forEach((a) => { try { a.commitStyles(); } catch { /* not rendered */ } a.cancel(); });
        g.animate({ opacity: [1, 0] }, { duration: 120, fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
    });
    live.splice(0).forEach((a) => a.cancel());

    const run = (el: Element, kf: Keyframe[], opts: KeyframeAnimationOptions) => {
        const a = el.animate(kf, { fill: 'backwards', easing: EASE, ...opts });
        live.push(a);
        return a;
    };
    const slotOf = (slug: string) => root.querySelector<HTMLElement>(`.slot[data-slot="${slug}"]`);
    const book = open ? slotOf(open)?.querySelector<HTMLElement>('.open-book') : null;
    const spine = snap.closing ? slotOf(snap.closing.slug)?.querySelector<HTMLElement>('.spine') : null;

    if (calm()) { // no travel, just a quick crossfade of whatever appeared
        for (const el of [book, spine]) if (el) run(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'ease-out' });
        return;
    }

    const now = measure(root); // all animations are cancelled: this is the final layout
    const toggled = new Set([open, snap.closing?.slug]);
    const cases = new Map<HTMLElement, DOMRect>();
    const caseOf = (el: HTMLElement) => {
        const c = el.closest<HTMLElement>('.case')!;
        if (!cases.has(c)) cases.set(c, c.getBoundingClientRect());
        return { c, r: cases.get(c)! };
    };
    const delay = snap.closing ? LEAD : 0; // on close, neighbours wait for the panel to fade

    // read everything the toggled slots need before anything is written
    const cover = book?.querySelector<HTMLElement>('.open-cover');
    const coverTo = cover && book ? rel(cover.getBoundingClientRect(), caseOf(book).r) : null;
    const spineTo = spine ? rel(spine.getBoundingClientRect(), caseOf(spine).r) : null;

    // neighbours, planks and the sections below glide
    now.forEach((n, el) => {
        const o = snap.pos.get(el);
        if (!o || toggled.has((el as HTMLElement).dataset.slot)) return;
        const dx = o.x - n.x, dy = o.y - n.y;
        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        run(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: MOVE, delay });
    });

    // opening: the spine turns face-out, then the panel comes out from behind the cover
    if (book && cover && coverTo && snap.spine) {
        const f = snap.spine.box;
        const dx = f.x - coverTo.x, dy = f.y + f.h - (coverTo.y + coverTo.h);
        run(cover, [{ transform: `translate(${dx}px, ${dy}px) scale(${f.w / coverTo.w}, ${f.h / coverTo.h})` }, { transform: 'none' }], { duration: MOVE });
        const img = cover.querySelector('img');
        if (img) run(img, [{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1 }], { duration: MOVE, easing: 'ease-out' });
        const panel = book.querySelector('.open-panel')!;
        run(panel, [{ opacity: 0, transform: 'translateX(-32px)' }, { opacity: 1, transform: 'none' }], { duration: MOVE - LEAD, delay: LEAD + 40 });
        // the spine it came from fades away in place, under the growing cover
        const { c } = caseOf(book);
        const g = snap.spine.clone;
        Object.assign(g.style, { position: 'absolute', left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px`, margin: '0', pointerEvents: 'none', transform: 'none', zIndex: '3' });
        c.append(g);
        g.animate({ opacity: [1, 0] }, { duration: 140, easing: 'ease-out', fill: 'forwards' }).finished.then(() => g.remove(), () => g.remove());
    }

    // closing: the panel fades first, then the cover shrinks back into the spine it was
    if (snap.closing && spine && spineTo) {
        const { c } = caseOf(spine);
        const { clone: g, box: b, cover: vc, panelOpacity } = snap.closing;
        Object.assign(g.style, { position: 'absolute', left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px`, margin: '0', pointerEvents: 'none' });
        g.classList.add('book-ghost');
        c.append(g);
        ghosts.push(g);
        const gc = g.querySelector<HTMLElement>('.open-cover')!;
        const gr = rel(gc.getBoundingClientRect(), c.getBoundingClientRect()); // natural, full-size cover
        const at = (t: Box) => `translate(${t.x - gr.x}px, ${t.y + t.h - gr.y - gr.h}px) scale(${t.w / gr.w}, ${t.h / gr.h})`;
        const end = (e: Animation) => e.finished.then(() => { g.remove(); ghosts.splice(ghosts.indexOf(g), 1); }, () => {});
        const opts = { fill: 'both', easing: EASE } as const;
        end(gc.animate([{ transform: vc ? at(vc) : 'none' }, { transform: at(spineTo) }], { ...opts, duration: MOVE, delay: LEAD }));
        gc.querySelector('img')?.animate([{ opacity: 1 }, { opacity: 0 }], { ...opts, duration: MOVE * 0.6, delay: LEAD, easing: 'ease-in' });
        g.querySelector('.open-panel')!.animate(
            [{ opacity: Number(panelOpacity ?? 1), transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(-18px)' }],
            { ...opts, duration: LEAD * 2, easing: 'ease-out' },
        );
        // the real spine takes over, above the ghost, once the cover has all but arrived
        run(spine, [{ opacity: 0, zIndex: 3 }, { opacity: 0, zIndex: 3, offset: 0.8 }, { opacity: 1, zIndex: 3 }], { duration: MOVE + LEAD, easing: 'linear' });
    }
}

// The open book, in the row where its spine was: the cover turned face-out, then a compact info panel.
const OpenBook: React.FC<{ book: Book; index: number; id: string; tabStop: boolean; onFocus: () => void; onClose: () => void }> = ({ book: b, index, id, tabStop, onFocus, onClose }) => (
    <div className="open-book" onClick={onClose}>
        <button
            type="button"
            className="open-cover"
            data-nav={b.slug}
            style={{ '--c': b.color } as React.CSSProperties}
            aria-label={`${label(b, index)}, close`}
            aria-expanded="true"
            aria-controls={id}
            tabIndex={tabStop ? 0 : -1}
            onFocus={onFocus}
        >
            {b.cover && <img src={b.cover} alt="" width={300} height={450} />}
        </button>
        <div className="open-panel" id={id} role="group" aria-label={b.title}>
            <p className="pop-when">{when(b, index)}</p>
            <h3 className="pop-title">{b.title}</h3>
            <p className="pop-by">
                {b.author} · {b.section.toLowerCase()}
                {b.series && <> · {b.series.toLowerCase()}{b.seriesOrder != null && ` #${b.seriesOrder}`}</>}
            </p>
            {b.rating != null && (
                <p className="pop-rating">
                    <span className="pips" aria-hidden="true">
                        {Array.from({ length: 10 }, (_, k) => <i key={k} className={k < b.rating! ? 'on' : ''} />)}
                    </span>
                    <span>{b.rating}/10</span>
                </p>
            )}
            {b.excerpt && <blockquote className="pop-excerpt">{b.excerpt}</blockquote>}
        </div>
    </div>
);

interface ShelfProps {
    items: Book[];
    name: string;
    initial: number;
    // the slug of the one open book on the page, and its setter
    open: string | null;
    setOpen: (slug: string | null) => void;
    // the next-up shelf is dimmer and carries a year marker at the first book of each year
    dim?: boolean;
}

const Shelf: React.FC<ShelfProps> = ({ items, name, initial, open, setOpen, dim }) => {
    const [active, setActive] = useState(initial); // the roving tab stop
    const row = useRef<HTMLDivElement>(null);
    const refocus = useRef<string | null>(null); // the spine and the open cover are different elements: hand focus across
    const panelId = useId();
    const here = items.some((b) => b.slug === open);

    // Open or close a book of this shelf; focus follows it to the button that now represents it
    const toggle = (slug: string | null) => {
        refocus.current = slug ?? open;
        setOpen(slug);
        if (slug) setActive(items.findIndex((b) => b.slug === slug));
    };

    useLayoutEffect(() => {
        if (!refocus.current) return;
        const el = row.current?.querySelector<HTMLElement>(`[data-nav="${refocus.current}"]`);
        refocus.current = null;
        el?.focus({ preventScroll: true });
        if (open && el) el.closest('.slot')!.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' });
    }, [open]);

    useEffect(() => {
        if (!here) return;
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') toggle(null); };
        document.addEventListener('keydown', esc);
        return () => document.removeEventListener('keydown', esc);
    });

    // Roving tabindex: one tab stop per shelf, arrows walk the spines in reading order (across rows)
    const onKeyDown = (e: React.KeyboardEvent) => {
        const spines = [...(row.current?.querySelectorAll<HTMLElement>('[data-nav]') ?? [])];
        const cur = spines.indexOf(e.target as HTMLElement);
        const to = { ArrowRight: cur + 1, ArrowLeft: cur - 1, Home: 0, End: spines.length - 1 }[e.key];
        if (to === undefined || cur < 0) return;
        e.preventDefault();
        spines[Math.min(spines.length - 1, Math.max(0, to))].focus();
    };

    const yearOf = (b?: Book) => (b ? (b.planned?.slice(0, 4) ?? 'unscheduled') : '');
    return (
        <div className={`case${dim ? ' is-dim' : ''}`}>
            {/* spines wrap onto as many planks as the width needs; the planks are drawn by CSS */}
            <div className="spines" ref={row} role="group" aria-label={name} onKeyDown={onKeyDown}>
                {items.map((b, i) => {
                    const year = yearOf(b);
                    const marker = dim && year !== yearOf(items[i - 1]);
                    const apart = !dim && i > 0 && b.series !== items[i - 1].series; // series sit together, groups apart
                    const last = i === items.length - 1;
                    const lean = !dim && last && i > 0;
                    const isOpen = open === b.slug;
                    const inks = Object.fromEntries(THEMES.map((t) => [`--ink-${t}`, inkFor(b.color, dim ? PAGE[t].veil : 0, PAGE[t].bg)]));
                    const w = Math.round(34 + Math.min(b.title.length, 28) * 1.0 + rand(b.slug, 1) * 10);
                    const h = Math.round(250 + rand(b.slug, 2) * 56);
                    return (
                        // a slot is as tall as a plank row, so the marker, the spine and the lit shelf's bookend stay on one row
                        <span key={b.slug} data-slot={b.slug} className={`slot${marker ? ' has-year' : ''}${apart ? ' is-apart' : ''}${isOpen ? ' is-open' : ''}`}>
                            {marker && <span className="year" aria-hidden="true"><b>{year}</b></span>}
                            {isOpen ? (
                                <OpenBook book={b} index={i} id={panelId} tabStop={i === active} onFocus={() => setActive(i)} onClose={() => toggle(null)} />
                            ) : (
                                <button
                                    type="button"
                                    className={`spine${lean ? ' is-lean' : ''}`}
                                    data-nav={b.slug}
                                    style={{ '--w': w, '--h': h, '--c': b.color, ...inks } as React.CSSProperties}
                                    aria-label={label(b, i)}
                                    aria-expanded="false"
                                    tabIndex={i === active ? 0 : -1}
                                    onFocus={() => { setActive(i); warm(b.cover); }}
                                    onPointerEnter={() => warm(b.cover)}
                                    onClick={() => toggle(b.slug)}
                                >
                                    <span className="spine-title">{b.title}</span>
                                    {b.seriesOrder != null && <span className="spine-n" aria-hidden="true">{b.seriesOrder}</span>}
                                </button>
                            )}
                            {!dim && last && <span className="bookend" aria-hidden="true" />}
                        </span>
                    );
                })}
            </div>
        </div>
    );
};

const Books: React.FC = () => {
    const [open, setOpen] = useState<string | null>(null);
    const root = useRef<HTMLDivElement>(null);
    const snap = useRef<Snap | null>(null);
    const live = useRef<Animation[]>([]); // running animations of elements that persist across the change
    const ghosts = useRef<HTMLElement[]>([]); // leaving copies still animating
    useEffect(() => { document.title = 'books — zahin'; }, []);
    // every open/close goes through here, so the old layout is recorded before React replaces it
    const change = (slug: string | null) => {
        if (root.current) snap.current = snapshot(root.current, slug);
        setOpen(slug);
    };
    useLayoutEffect(() => {
        const s = snap.current;
        snap.current = null;
        if (s && root.current) play(root.current, s, open, live.current, ghosts.current);
    }, [open]);
    const unscheduled = next.filter((b) => !b.planned).length;
    const span = next.filter((b) => b.planned);
    return (
        <div className="minimal-portfolio books">
            <div className="minimal-container" ref={root}>
                <header className="minimal-header">
                    <a href="/" className="books-home">zahin</a>
                    <ThemeToggle />
                    <span className="term-dim">~/books</span>
                </header>
                <TermPrompt cmd="ls ~/books" />
                <h1 className="books-title">books</h1>
                <p className="books-lede">
                    {read.length} read, {next.length} to go.
                </p>

                <section aria-labelledby="shelf-read">
                    <h2 id="shelf-read" className="shelf-title">read <span>{read.length}</span></h2>
                    <Shelf items={read} name="books read" initial={read.length - 1} open={open} setOpen={change} />
                </section>

                <section aria-labelledby="shelf-next">
                    <h2 id="shelf-next" className="shelf-title">
                        next up <span>{next.length} · {month(span[0].planned!)} to {month(span[span.length - 1].planned!)}</span>
                    </h2>
                    <Shelf items={next} name="books to read, in planned order" initial={0} open={open} setOpen={change} dim />
                    <p className="books-note">order follows my reading roadmap{unscheduled > 0 && `; the last ${unscheduled} have no month yet`}.</p>
                </section>

                <p className="books-eof">EOF · <a href="/">portfolio</a> · <a href="/blog/">blog</a></p>
            </div>
        </div>
    );
};

export default Books;
