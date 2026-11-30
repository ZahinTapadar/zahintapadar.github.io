import './themes.css';
import { useSyncExternalStore } from 'react';

// Theme = `data-theme` on <html>. Tokens live in themes.css; art per theme in art.ts.
// index.html, blog/, books/ and games/ index.html carry a tiny inline copy of `initial()` so the
// attribute is set before first paint; keep them in step.
export type ThemeId = 'lovebites' | 'event-horizon';

export const THEMES: readonly ThemeId[] = ['lovebites', 'event-horizon'];
export const THEME_LABEL: Record<ThemeId, string> = { lovebites: 'lovebites', 'event-horizon': 'event horizon' };

const KEY = 'theme';
const isTheme = (v: unknown): v is ThemeId => THEMES.includes(v as ThemeId);

function stored(): ThemeId | null {
    try {
        const v = localStorage.getItem(KEY);
        return isTheme(v) ? v : null;
    } catch {
        return null; // storage blocked: fall back to the system preference
    }
}

// light follows the macOS rice (LoveBites is the light one), dark is event horizon
const system = (): ThemeId => (matchMedia('(prefers-color-scheme: light)').matches ? 'lovebites' : 'event-horizon');
const initial = (): ThemeId => stored() ?? system();

const listeners = new Set<() => void>();

function apply(t: ThemeId) {
    document.documentElement.dataset.theme = t;
    listeners.forEach((l) => l());
}

export function getTheme(): ThemeId {
    const v = document.documentElement.dataset.theme;
    return isTheme(v) ? v : initial();
}

export function setTheme(t: ThemeId) {
    try {
        localStorage.setItem(KEY, t);
    } catch {
        // storage unavailable: the choice lasts for this page view only
    }
    apply(t);
}

if (typeof document !== 'undefined') {
    if (!isTheme(document.documentElement.dataset.theme)) apply(initial());
    // Until the visitor picks one, keep following the system; other tabs' picks apply here too
    matchMedia('(prefers-color-scheme: light)').addEventListener('change', () => { if (!stored()) apply(system()); });
    addEventListener('storage', (e) => { if (e.key === KEY) apply(stored() ?? system()); });
}

const subscribe = (cb: () => void) => {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
};

export function useTheme(): [ThemeId, (t: ThemeId) => void] {
    return [useSyncExternalStore(subscribe, getTheme, () => 'event-horizon'), setTheme];
}
