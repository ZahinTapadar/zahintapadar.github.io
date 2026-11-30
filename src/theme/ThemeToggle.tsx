import React, { useSyncExternalStore } from 'react';
import { THEMES, THEME_LABEL, useTheme } from './theme';

// Terminal-style switch: shows the active theme, one press moves to the other.
// Styles are in themes.css so it works on any page that imports it.
// The label is pre-rendered into static HTML, where the theme is unknown: every theme's label is in the
// markup and CSS shows the one matching <html data-theme>, which the inline script sets before first paint.
const ThemeToggle: React.FC = () => {
    const [theme, setTheme] = useTheme();
    // false in the pre-rendered HTML and while hydrating, true after: the spoken label names the theme, so it waits
    const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    return (
        <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme(next)}
            aria-label={ready ? `theme: ${THEME_LABEL[theme]}, switch to ${THEME_LABEL[next]}` : 'switch theme'}
            title={ready ? `switch to ${THEME_LABEL[next]}` : undefined}
        >
            [ {THEMES.map((t) => <span key={t} data-theme-label={t}>{THEME_LABEL[t]}</span>)} ]
        </button>
    );
};

export default ThemeToggle;
