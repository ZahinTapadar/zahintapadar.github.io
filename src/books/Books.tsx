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
    useTheme(); // re-reads the tokens below when the theme flips
    const tokens = getComputedStyle(document.documentElement);
    const veil = dim ? parseFloat(tokens.getPropertyValue('--next-veil')) || 0.42 : 0;
    const page = tokens.getPropertyValue('--bg');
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
        if (open && el) el.closest('.slot')!.scrollIntoView({ block: 'nearest' });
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
                    const w = Math.round(34 + Math.min(b.title.length, 28) * 1.0 + rand(b.slug, 1) * 10);
                    const h = Math.round(250 + rand(b.slug, 2) * 56);
                    return (
                        // a slot is as tall as a plank row, so the marker, the spine and the lit shelf's bookend stay on one row
                        <span key={b.slug} className={`slot${marker ? ' has-year' : ''}${apart ? ' is-apart' : ''}${isOpen ? ' is-open' : ''}`}>
                            {marker && <span className="year" aria-hidden="true"><b>{year}</b></span>}
                            {isOpen ? (
                                <OpenBook book={b} index={i} id={panelId} tabStop={i === active} onFocus={() => setActive(i)} onClose={() => toggle(null)} />
                            ) : (
                                <button
                                    type="button"
                                    className={`spine${lean ? ' is-lean' : ''}`}
                                    data-nav={b.slug}
                                    style={{ '--w': w, '--h': h, '--c': b.color, '--ink': inkFor(b.color, veil, page) } as React.CSSProperties}
                                    aria-label={label(b, i)}
                                    aria-expanded="false"
                                    tabIndex={i === active ? 0 : -1}
                                    onFocus={() => setActive(i)}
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
                    <Shelf items={read} name="books read" initial={read.length - 1} open={open} setOpen={setOpen} />
                </section>

                <section aria-labelledby="shelf-next">
                    <h2 id="shelf-next" className="shelf-title">
                        next up <span>{next.length} · {month(span[0].planned!)} to {month(span[span.length - 1].planned!)}</span>
                    </h2>
                    <Shelf items={next} name="books to read, in planned order" initial={0} open={open} setOpen={setOpen} dim />
                    <p className="books-note">order follows my reading roadmap{unscheduled > 0 && `; the last ${unscheduled} have no month yet`}.</p>
                </section>

                <p className="books-eof">EOF · <a href="/">portfolio</a> · <a href="/blog/">blog</a></p>
            </div>
        </div>
    );
};

export default Books;
