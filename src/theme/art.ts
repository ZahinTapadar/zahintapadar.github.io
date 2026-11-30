import { useTheme, type ThemeId } from './theme';

import ehAvatar from '../assets/themes/event-horizon/avatar.webp';
import ehProjects from '../assets/themes/event-horizon/projects.webp';
import ehWriting from '../assets/themes/event-horizon/writing.webp';
import ehExperience from '../assets/themes/event-horizon/experience.webp';
import ehStack from '../assets/themes/event-horizon/stack.webp';
import ehName from '../assets/themes/event-horizon/ring.svg';
import ehDivider from '../assets/themes/event-horizon/divider.svg';
import ehFirst from '../assets/themes/event-horizon/first.webp';
import ehAside from '../assets/themes/event-horizon/aside.webp';
import ehLast from '../assets/themes/event-horizon/last.webp';
import ehEof from '../assets/themes/event-horizon/eof.webp';

import lbAvatar from '../assets/themes/lovebites/avatar.webp';
import lbProjects from '../assets/themes/lovebites/projects.webp';
import lbWriting from '../assets/themes/lovebites/writing.webp';
import lbExperience from '../assets/themes/lovebites/experience.webp';
import lbStack from '../assets/themes/lovebites/stack.webp';
import lbName from '../assets/themes/lovebites/heart.svg';
import lbDivider from '../assets/themes/lovebites/divider.svg';
import lbFirst from '../assets/themes/lovebites/rei.webp';
import lbAside from '../assets/themes/lovebites/eye.webp';
import lbEof from '../assets/themes/lovebites/wall.webp';

// Every image the normal-mode page shows, chosen per theme. Slots a theme leaves
// out (null) are simply not rendered. A new theme is one more entry here.
export interface ThemeArt {
    avatar: string;
    /** icon beside the name */
    name: string;
    /** section heading icons */
    icons: { projects: string; writing: string; experience: string; stack: string };
    divider: string;
    /** wide pause after "about" */
    first: string | null;
    /** small pause between writing and experience */
    aside: string | null;
    /** wide pause before the ending */
    last: string | null;
    /** full-width backdrop that fades in at the end of the page */
    eof: string;
    /** pixel-font PLAY button; null renders a text button */
    play: string | null;
}

export const ART: Record<ThemeId, ThemeArt> = {
    'event-horizon': {
        avatar: ehAvatar,
        name: ehName,
        icons: { projects: ehProjects, writing: ehWriting, experience: ehExperience, stack: ehStack },
        divider: ehDivider,
        first: ehFirst,
        aside: ehAside,
        last: ehLast,
        eof: ehEof,
        play: null,
    },
    lovebites: {
        avatar: lbAvatar,
        name: lbName,
        icons: { projects: lbProjects, writing: lbWriting, experience: lbExperience, stack: lbStack },
        divider: lbDivider,
        first: lbFirst,
        aside: lbAside,
        last: null, // the pink wall right below already closes the page
        eof: lbEof,
        play: null,
    },
};

export const useArt = (): ThemeArt => ART[useTheme()[0]];
