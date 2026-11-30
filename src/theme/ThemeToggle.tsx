import React from 'react';
import { THEMES, THEME_LABEL, useTheme } from './theme';

// Terminal-style switch: shows the active theme, one press moves to the other.
// Styles are in themes.css so it works on any page that imports it.
const ThemeToggle: React.FC = () => {
    const [theme, setTheme] = useTheme();
    const next = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    return (
        <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme(next)}
            aria-label={`theme: ${THEME_LABEL[theme]}, switch to ${THEME_LABEL[next]}`}
            title={`switch to ${THEME_LABEL[next]}`}
        >
            [ {THEME_LABEL[theme]} ]
        </button>
    );
};

export default ThemeToggle;
