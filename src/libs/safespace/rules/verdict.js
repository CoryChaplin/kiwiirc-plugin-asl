/**
 * The verdict on a stranger who opens a conversation with her: 'passe', or 'ecarte:<filtre>'.
 * Pure: no Kiwi, no state.
 *
 * What always passes (an open conversation), what is dropped before any filter (a blocked
 * person) and the lock (Accept new PMs off) are settled before, by the gate and by Kiwi. Here, in
 * the order of the spec (02.2 §3.3, PRD 032 REQ-013):
 *
 *   operator                         passes
 *   genre, age, univers              filters on the person (its profile)
 *   mots, sexuel, liens              filters on the text of the opening message
 *   mineur                           a minor's rule: an adult, or someone without an age, may not
 *                                    open; the minor may open, and the adult then answers
 *
 * Missing information (spec §3.1): an undeclared gender counts as "Autres"; a missing age passes
 * (never for a minor); a universe that cannot be read (hidden channels) passes. A filter that is
 * off, or a full age range, never looks at missing information.
 *
 * `filters` (built by the gate from her settings):
 *   genres        { femmes, hommes, autres }: who may write
 *   age           [min, max], or null for the full range
 *   univers       keep out people in an adult channel; universEnreg: unless registered
 *   mots          { test(text) } her own masked words, or null
 *   sexuel        { test(text) } the crude list, or null when the filter is off right now
 *   liens         { test(text) } a link, a photo or a channel not shared, or null when off
 *   minor         she is a minor: her fixed rules apply on top
 *
 * `sender`: { gender: 'femmes' | 'hommes' | 'autres', age: number | null,
 *             universe: 'sexe' | 'autre' | null, registered: boolean, operator: boolean }
 * `text`: the opening message, or null for an invitation to play (judged on the person only).
 */

export const GENRES = ['femmes', 'hommes', 'autres'];

export function genreOf(sex) {
    if (sex === '_female') return 'femmes';
    if (sex === '_male') return 'hommes';
    return 'autres';
}

export function ageOf(value) {
    let years = parseInt(value, 10);
    return years > 0 ? years : null;
}

// Which filters on the person are on: they decide whether a profile must be asked.
export function personFilters(filters) {
    let genres = filters.genres || {};
    return {
        genre: GENRES.some((g) => genres[g] === false),
        age: !filters.minor && !!filters.age,
        univers: !!filters.univers || !!filters.minor,
        mineur: !!filters.minor,
    };
}

export function needsProfile(filters) {
    let on = personFilters(filters);
    return on.genre || on.age || on.univers || on.mineur;
}

export function textVerdict(filters, text) {
    if (text === null || text === undefined) return null;
    if (filters.mots && filters.mots.test(text)) return 'mots';
    if (filters.sexuel && filters.sexuel.test(text)) return 'sexuel';
    if (filters.liens && filters.liens.test(text)) return 'liens';
    return null;
}

function personVerdict(filters, sender) {
    let on = personFilters(filters);
    if (on.genre && filters.genres[sender.gender || 'autres'] === false) return 'genre';
    if (on.age && sender.age !== null && sender.age !== undefined) {
        let [min, max] = filters.age;
        if (sender.age < min || sender.age > max) return 'age';
    }
    if (on.univers && sender.universe === 'sexe' && !(filters.universEnreg && sender.registered && !filters.minor)) {
        return 'univers';
    }
    return null;
}

function minorVerdict(filters, sender) {
    if (!filters.minor) return null;
    return (sender.age === null || sender.age === undefined || sender.age >= 18) ? 'mineur' : null;
}

/**
 * `sender` may be null when the profile was not needed: then only the text is judged. A sender
 * whose profile could not be read never reaches here (the gate lets it pass).
 */
export function verdict(filters, sender, text) {
    if (sender && sender.operator) return 'passe';
    let filtre = (sender && personVerdict(filters, sender)) ||
        textVerdict(filters, text) ||
        (sender && minorVerdict(filters, sender));
    return filtre ? 'ecarte:' + filtre : 'passe';
}

// The universe of a sender from its channels: null when none can be seen.
export function universeOfChannels(channels, isHot) {
    if (!channels || !channels.length) return null;
    return channels.some(isHot) ? 'sexe' : 'autre';
}
