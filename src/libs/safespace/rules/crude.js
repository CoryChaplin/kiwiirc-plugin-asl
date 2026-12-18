/**
 * "Écarter les approches crues": does a message match the list of crude words and phrases?
 *
 * The list comes from the client config (safeSpace.lists.sexuel), so it changes without a new
 * build. Each entry is a word or a phrase; a trailing "*" also matches any ending ("suce*").
 * Case, accents and IRC formatting are ignored; an entry only matches whole words, so a short
 * entry does not fire inside a longer, innocent word. The list is compiled once into a single
 * expression, so a message costs one test however long the list is.
 */

const FORMATTING = /[\x02\x0F\x16\x1D\x1E\x1F]|\x03(\d{1,2}(,\d{1,2})?)?/g;

export function normalize(text) {
    return String(text || '')
        .replace(FORMATTING, '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
}

function patternOf(entry) {
    let word = normalize(entry).trim();
    let open = word.endsWith('*');
    word = word.replace(/\*+$/, '').trim();
    if (!word) return null;
    let body = word.split(/\s+/)
        .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('\\s+');
    return body + (open ? '[\\p{L}\\p{N}]*' : '');
}

// { test(text) → boolean }. An empty list never matches.
export function compileCrude(list) {
    let patterns = (Array.isArray(list) ? list : []).map(patternOf).filter(Boolean);
    if (!patterns.length) return { test: () => false };
    // Built at run time so the build leaves the Unicode classes alone.
    let regex = new RegExp('(?:^|[^\\p{L}\\p{N}])(?:' + patterns.join('|') + ')(?![\\p{L}\\p{N}])', 'u');
    return { test: (text) => regex.test(normalize(text)) };
}
