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

// The channels a message names, as Kiwi would make them clickable (helpers/TextFormatting
// channelRegex, `#` only): "@#lyon," gives "#lyon".
const CHANNEL = /^[@+~&%}]*(#[^ ,\x07<>\n\r]+?)[:;.,<>\n\r]*$/;

export function channelsIn(text) {
    let words = String(text || '').match(/\S+/g) || [];
    return words.map((word) => (CHANNEL.exec(word) || [])[1]).filter(Boolean);
}

/**
 * The opening filter on links (spec 02.2 §4.9, PRD 032-02): a link, a photo, or a channel she does
 * not share with the sender. `shares(channel)` answers for this sender.
 */
export function opensWithLink(text, urlRegex, shares) {
    if (hasLink(text, urlRegex)) return true;
    return channelsIn(text).some((channel) => !shares(channel));
}
