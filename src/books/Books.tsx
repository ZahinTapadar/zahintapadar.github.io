import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import '../components/MinimalPortfolio.css';
import './Books.css';
import ThemeToggle from '../theme/ThemeToggle';
import { useTheme } from '../theme/theme';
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

// The book itself, standing next to its spine: the cover as the front, a compact card beside it.
// Placed by the shelf (see place()), which sets left/top and data-side.
const BookPop = React.forwardRef<HTMLDivElement, { book: Book; index: number; id: string; onEnter: () => void; onLeave: () => void }>(
    ({ book: b, index, id, onEnter, onLeave }, ref) => (
        <div ref={ref} id={id} className="book-pop" onMouseEnter={onEnter} onMouseLeave={onLeave}>
            <div className="pop-cover" style={{ '--c': b.color } as React.CSSProperties}>
                {b.cover && <img src={b.cover} alt="" width={300} height={450} />}
            </div>
            <div className="pop-card">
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
    ),
);
BookPop.displayName = 'BookPop';

// Put the popover beside its spine (right, else left); on a narrow case, below or above the spine's row.
// Everything is clamped to the case, so it can never leave the bookcase or the page.
function place(pop: HTMLElement, spine: HTMLElement, box: HTMLElement) {
    const c = box.getBoundingClientRect();
    const s = spine.getBoundingClientRect();
    const slot = spine.parentElement!.getBoundingClientRect();
    const [pw, ph] = [pop.offsetWidth, pop.offsetHeight];
    const [ox, oy, cw, ch] = [c.left + box.clientLeft, c.top + box.clientTop, box.clientWidth, box.clientHeight]; // inside the border
    const [sl, sr, st, sb, gap] = [s.left - ox, s.right - ox, s.top - oy, slot.bottom - oy, 4];
    const clamp = (v: number, hi: number) => Math.max(0, Math.min(v, hi));
    const y = clamp(st, ch - ph); // top of the popover lines up with the pulled-out spine
    const spots: [string, number, number][] = [
        ['right', sr + gap, y],
        ['left', sl - gap - pw, y],
        ['below', clamp(sl + (s.width - pw) / 2, cw - pw), sb + gap],
        ['above', clamp(sl + (s.width - pw) / 2, cw - pw), st - gap - ph],
    ];
    const fits = ([, x, t]: [string, number, number]) => x >= 0 && x + pw <= cw && t >= 0 && t + ph <= ch;
    const [side, x, t] = spots.find(fits) ?? spots[sr + pw / 2 < cw / 2 ? 0 : 1];
    pop.dataset.side = side;
    pop.style.left = `${clamp(x, cw - pw)}px`;
    pop.style.top = `${clamp(t, ch - ph)}px`;
}

interface ShelfProps {
    items: Book[];
    name: string;
    initial: number;
    // the next-up shelf is dimmer and carries a year marker at the first book of each year
    dim?: boolean;
}

const Shelf: React.FC<ShelfProps> = ({ items, name, initial, dim }) => {
    useTheme(); // re-reads the tokens below when the theme flips
    const tokens = getComputedStyle(document.documentElement);
    const veil = dim ? parseFloat(tokens.getPropertyValue('--next-veil')) || 0.42 : 0;
    const page = tokens.getPropertyValue('--bg');
    const [active, setActive] = useState(initial); // the roving tab stop
    // the open book: hover or keyboard focus shows it, a click or tap pins it
    const [open, setOpen] = useState<{ i: number; pinned: boolean } | null>(null);
    const row = useRef<HTMLDivElement>(null);
    const box = useRef<HTMLDivElement>(null);
    const pop = useRef<HTMLDivElement>(null);
    const timer = useRef<number>(0);
    const popId = useId();

    const hold = () => window.clearTimeout(timer.current);
    // a short delay lets the pointer cross from the spine onto its popover
    const leave = () => { hold(); timer.current = window.setTimeout(() => setOpen((o) => (o?.pinned ? o : null)), 120); };
    useEffect(() => hold, []);

    const spineAt = (i: number) => row.current?.querySelectorAll<HTMLElement>('.spine')[i];
    useLayoutEffect(() => {
        const at = open && spineAt(open.i);
        if (!open || !at || !pop.current || !box.current) return;
        const go = () => place(pop.current!, at, box.current!);
        go();
        addEventListener('resize', go);
        return () => removeEventListener('resize', go);
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
        const away = (e: PointerEvent) => {
            const t = e.target as Element;
            if (!(box.current?.contains(t) && t.closest('.spine, .book-pop'))) setOpen(null);
        };
        document.addEventListener('keydown', esc);
        document.addEventListener('pointerdown', away);
        return () => { document.removeEventListener('keydown', esc); document.removeEventListener('pointerdown', away); };
    }, [open]);

    // Roving tabindex: one tab stop per shelf, arrows walk the spines in reading order (across rows)
    const onKeyDown = (e: React.KeyboardEvent) => {
        const spines = [...(row.current?.querySelectorAll<HTMLElement>('.spine') ?? [])];
        const cur = spines.indexOf(e.target as HTMLElement);
        const to = { ArrowRight: cur + 1, ArrowLeft: cur - 1, Home: 0, End: spines.length - 1 }[e.key];
        if (to === undefined || cur < 0) return;
        e.preventDefault();
        spines[Math.min(spines.length - 1, Math.max(0, to))].focus();
    };

    const yearOf = (b?: Book) => (b ? (b.planned?.slice(0, 4) ?? 'unscheduled') : '');
    return (
        <>
            <div className={`case${dim ? ' is-dim' : ''}`} ref={box}>
                {/* spines wrap onto as many planks as the width needs; the planks are drawn by CSS */}
                <div className="spines" ref={row} role="group" aria-label={name} onKeyDown={onKeyDown}>
                    {items.map((b, i) => {
                        const year = yearOf(b);
                        const marker = dim && year !== yearOf(items[i - 1]);
                        const apart = !dim && i > 0 && b.series !== items[i - 1].series; // series sit together, groups apart
                        const last = i === items.length - 1;
                        const lean = !dim && last && i > 0;
                        const isOpen = open?.i === i;
                        const w = Math.round(34 + Math.min(b.title.length, 28) * 1.0 + rand(b.slug, 1) * 10);
                        const h = Math.round(250 + rand(b.slug, 2) * 56);
                        return (
                            // a slot is as tall as a plank row, so the marker, the spine and the lit shelf's bookend stay on one row
                            <span key={b.slug} className={`slot${marker ? ' has-year' : ''}`}>
                                {marker && <span className="year" aria-hidden="true"><b>{year}</b></span>}
                                <button
                                    type="button"
                                    className={`spine${isOpen ? ' is-open' : ''}${lean ? ' is-lean' : ''}${apart ? ' is-apart' : ''}`}
                                    style={{ '--w': w, '--h': h, '--c': b.color, '--ink': inkFor(b.color, veil, page) } as React.CSSProperties}
                                    aria-label={label(b, i)}
                                    aria-describedby={isOpen ? popId : undefined}
                                    tabIndex={i === active ? 0 : -1}
                                    // a mouse hovers; touch only taps (a popover that appeared under the finger would eat the click)
                                    onPointerEnter={(e) => { if (e.pointerType !== 'mouse') return; hold(); setActive(i); setOpen((o) => (o?.pinned ? o : { i, pinned: false })); }}
                                    onPointerLeave={(e) => { if (e.pointerType === 'mouse') leave(); }}
                                    onFocus={(e) => { setActive(i); if (e.currentTarget.matches(':focus-visible')) setOpen({ i, pinned: false }); }}
                                    onClick={() => setOpen((o) => (o?.i === i && o.pinned ? null : { i, pinned: true }))}
                                >
                                    <span className="spine-title">{b.title}</span>
                                    {b.seriesOrder != null && <span className="spine-n" aria-hidden="true">{b.seriesOrder}</span>}
                                </button>
                                {!dim && last && <span className="bookend" aria-hidden="true" />}
                            </span>
                        );
                    })}
                </div>
                {open && <BookPop ref={pop} id={popId} book={items[open.i]} index={open.i} onEnter={hold} onLeave={leave} />}
            </div>
        </>
    );
};

const Books: React.FC = () => {
    useEffect(() => { document.title = 'books — zahin'; }, []);
    const unscheduled = next.filter((b) => !b.planned).length;
    const span = next.filter((b) => b.planned);
    return (
        <div className="minimal-portfolio books">
            <div className="minimal-container">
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
                    <Shelf items={read} name="books read" initial={read.length - 1} />
                </section>

                <section aria-labelledby="shelf-next">
                    <h2 id="shelf-next" className="shelf-title">
                        next up <span>{next.length} · {month(span[0].planned!)} to {month(span[span.length - 1].planned!)}</span>
                    </h2>
                    <Shelf items={next} name="books to read, in planned order" initial={0} dim />
                    <p className="books-note">order follows my reading roadmap{unscheduled > 0 && `; the last ${unscheduled} have no month yet`}.</p>
                </section>

                <p className="books-eof">EOF · <a href="/">portfolio</a> · <a href="/blog/">blog</a></p>
            </div>
        </div>
    );
};

export default Books;
