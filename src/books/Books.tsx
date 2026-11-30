import React, { useEffect, useRef, useState } from 'react';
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

const Inspector: React.FC<{ book: Book; index: number; path: string }> = ({ book: b, index, path }) => (
    <section className="inspector" aria-label="selected book">
        <TermPrompt cmd={`cat ${b.slug}`} path={path} />
        <div className="inspector-body">
            <div className="inspector-cover" style={{ '--c': b.color } as React.CSSProperties}>
                {b.cover && <img src={b.cover} alt={`cover of ${b.title}`} width={300} height={450} />}
            </div>
            <div className="inspector-text">
                <p className="inspector-when">{when(b, index)}</p>
                <h3 className="inspector-title">{b.title}</h3>
                <p className="inspector-by">
                    {b.author} · {b.section.toLowerCase()}
                    {b.series && <> · {b.series.toLowerCase()}{b.seriesOrder != null && ` #${b.seriesOrder}`}</>}
                </p>
                {b.rating != null && (
                    <p className="inspector-rating">
                        <span className="pips" aria-hidden="true">
                            {Array.from({ length: 10 }, (_, k) => <i key={k} className={k < b.rating! ? 'on' : ''} />)}
                        </span>
                        <span>{b.rating}/10</span>
                    </p>
                )}
                {b.excerpt && <blockquote className="inspector-excerpt">{b.excerpt}</blockquote>}
            </div>
        </div>
    </section>
);

interface ShelfProps {
    items: Book[];
    name: string;
    path: string;
    initial: number;
    // the next-up shelf is dimmer and carries year markers along its length
    dim?: boolean;
}

const Shelf: React.FC<ShelfProps> = ({ items, name, path, initial, dim }) => {
    useTheme(); // re-reads the tokens below when the theme flips
    const tokens = getComputedStyle(document.documentElement);
    const veil = dim ? parseFloat(tokens.getPropertyValue('--next-veil')) || 0.42 : 0;
    const page = tokens.getPropertyValue('--bg');
    const [active, setActive] = useState(initial);
    const row = useRef<HTMLDivElement>(null);
    const scroller = useRef<HTMLDivElement>(null);

    // Start with the initially open spine in view (the newest book sits at the far end of the lit shelf)
    useEffect(() => {
        const el = row.current?.querySelectorAll<HTMLElement>('.spine')[initial], sc = scroller.current;
        if (el && sc) sc.scrollLeft = Math.max(0, el.offsetLeft + el.offsetWidth + 40 - sc.clientWidth);
    }, [initial]);

    // Roving tabindex: one tab stop per shelf, arrows walk the spines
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
            <div className={`case${dim ? ' is-dim' : ''}`}>
                <div className="case-scroll" ref={scroller}>
                    <div className="case-inner">
                        <div className="spines" ref={row} role="group" aria-label={name} onKeyDown={onKeyDown}>
                            {items.map((b, i) => {
                                // year markers on the roadmap shelf
                                const year = yearOf(b);
                                const marker = dim && year !== yearOf(items[i - 1]);
                                const apart = !dim && i > 0 && b.series !== items[i - 1].series; // series sit together, groups apart
                                const lean = !dim && i === items.length - 1 && i > 0;
                                const isActive = i === active;
                                const w = Math.round(34 + Math.min(b.title.length, 28) * 1.0 + rand(b.slug, 1) * 10);
                                const h = Math.round(250 + rand(b.slug, 2) * 56);
                                return (
                                    <React.Fragment key={b.slug}>
                                        {marker && <span className="year" aria-hidden="true"><b>{year}</b></span>}
                                        <button
                                            type="button"
                                            className={`spine${isActive ? ' is-active' : ''}${lean ? ' is-lean' : ''}${apart ? ' is-apart' : ''}`}
                                            style={{ '--w': w, '--h': h, '--c': b.color, '--ink': inkFor(b.color, veil, page) } as React.CSSProperties}
                                            aria-label={label(b, i)}
                                            aria-pressed={isActive}
                                            tabIndex={isActive ? 0 : -1}
                                            onMouseEnter={() => setActive(i)}
                                            onFocus={() => setActive(i)}
                                            onClick={() => setActive(i)}
                                        >
                                            <span className="spine-title">{b.title}</span>
                                            {b.seriesOrder != null && <span className="spine-n" aria-hidden="true">{b.seriesOrder}</span>}
                                        </button>
                                    </React.Fragment>
                                );
                            })}
                            {!dim && <span className="bookend" aria-hidden="true" />}
                        </div>
                        <div className="board" aria-hidden="true" />
                    </div>
                </div>
            </div>
            <Inspector book={items[active]} index={active} path={path} />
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
                    {read.length} read, {next.length} to go. hover or tab to a spine to pull it out.
                </p>

                <section aria-labelledby="shelf-read">
                    <h2 id="shelf-read" className="shelf-title">read <span>{read.length}</span></h2>
                    <Shelf items={read} name="books read" path="~/books/read" initial={read.length - 1} />
                </section>

                <section aria-labelledby="shelf-next">
                    <h2 id="shelf-next" className="shelf-title">
                        next up <span>{next.length} · {month(span[0].planned!)} to {month(span[span.length - 1].planned!)} · scroll →</span>
                    </h2>
                    <Shelf items={next} name="books to read, in planned order" path="~/books/next" initial={0} dim />
                    <p className="books-note">order follows my reading roadmap{unscheduled > 0 && `; the last ${unscheduled} have no month yet`}.</p>
                </section>

                <p className="books-eof">EOF · <a href="/">portfolio</a> · <a href="/blog/">blog</a></p>
            </div>
        </div>
    );
};

export default Books;
