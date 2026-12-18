/**
 * Does a message carry a link (or a photo, which reaches her as a link to the file gateway)?
 *
 * The test is Kiwi's own: a link is what Kiwi would turn into a link block, so what is counted
 * here is exactly what the masks will hide. `urlRegex` is Kiwi's (helpers/TextFormatting).
 */

export function hasLink(text, urlRegex) {
    if (!urlRegex) return false;
    let words = String(text || '').match(/\S+/g) || [];
    // Kiwi's cheap check before its costly regex: a link has "://" or starts with "www".
    return words.some((word) => (word.includes('://') || word.startsWith('www')) && urlRegex.test(word));
}
