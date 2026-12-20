/**
 * What her surfaces say about her settings, as pure functions (spec 02.2 §5.1, §5.3).
 *
 * s: { accept, genres, age, salons, enreg, univers, liens, mots, sexuel, minor, inAdult }
 *    as the view reads them: age is null for the full range; inAdult, an adult channel open now.
 */

// The browser filters, each with its counter of the day.
export const COUNTED = ['genre', 'age', 'univers', 'mots', 'sexuel', 'liens', 'mineur'];

// By default the crude filter follows her channels: paused while an adult one is open.
export function crudeActive(s) {
    return !!s.minor || s.sexuel === 'toujours' || (s.sexuel === 'sauf_salon_sexe' && !s.inAdult);
}

export function genreOn(genres) {
    return !(genres && genres.femmes && genres.hommes && genres.autres);
}

// Which browser filter is on right now.
export function filtersOn(s) {
    return {
        genre: genreOn(s.genres),
        age: !s.minor && !!s.age,
        univers: !s.minor && !!s.univers,
        mots: (s.mots || []).length > 0,
        sexuel: crudeActive(s),
        liens: !!s.minor || !!s.liens,
        mineur: !!s.minor,
    };
}

// The shield turns green as soon as any protection is on; always for a minor.
export function anyOn(s) {
    let on = filtersOn(s);
    return !!(s.minor || s.salons || s.enreg || s.liens || COUNTED.some((k) => on[k]));
}

// How many senders the filters that are on kept out today.
export function keptOut(s, counts) {
    let on = filtersOn(s);
    return COUNTED.reduce((n, k) => n + (on[k] ? (counts[k] || 0) : 0), 0);
}

// The rail entry's subtitle: who may write, and whether the protection is working.
//   → { kind: 'nobody' | 'all' | 'count' | 'active', n }
export function railState(s, counts) {
    if (!s.accept) return { kind: 'nobody', n: 0 };
    if (!anyOn(s)) return { kind: 'all', n: 0 };
    let n = keptOut(s, counts || {});
    return n ? { kind: 'count', n: n } : { kind: 'active', n: 0 };
}

// What a setting change sends to analytics: never a word or a nick.
export function valueOf(key, value) {
    if (key === 'mots') return String((value || []).length);
    if (key === 'genres') return ['femmes', 'hommes', 'autres'].filter((g) => value && value[g]).join(',');
    if (key === 'age') return value ? value[0] + '-' + value[1] : 'tous';
    return String(value);
}
