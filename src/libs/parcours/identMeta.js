/**
 * What the irception ident remembers about itself, for measurement only.
 *
 * A record reads "<ident>|<born>|<sent>|<last>|<days>|<bets>":
 * - born: its birth date (YYYY-MM-DD), written once when the ident is created;
 * - sent: the one-time events already sent for it (see returns.js);
 * - last, days: the last local day it was seen, and how many distinct days it has been seen;
 * - bets: the half it was drawn into for each bet, "<bet>:<half>" joined by "+" (safespace/).
 * It names the ident it describes, so a record left behind by an older ident never applies to a
 * newer one. It sits in the same browser tiers as the ident (localStorage, cookie, IndexedDB,
 * Cache Storage), so it is wiped with it, and only then.
 */

import { CACHE_NAME, idbPut, idbGet, readCookie, writeCookie } from '../irceptionIdent.js';
import { isDate } from '../activity.js';

const META_KEY = 'irc_ident_meta';
const CACHE_META_KEY = '/ident-meta';

// Writers that do not know about bets (returns.js) must not wipe them: the bets last read or
// written on this page fill in when a writer leaves them out.
let knownBets = {};

function recordOf(ident, meta) {
    let bets = typeof meta.bets === 'string' ? meta.bets : (knownBets[ident] || '');
    return [ident, meta.born || '', meta.sent || '', meta.last || '', meta.days || 0, bets].join('|');
}

function metaOf(record, ident) {
    if (typeof record !== 'string') return null;
    let parts = record.split('|');
    if (parts[0] !== ident || !isDate(parts[1])) return null;
    return {
        born: parts[1],
        sent: parts[2] || '',
        last: isDate(parts[3]) ? parts[3] : '',
        days: parseInt(parts[4], 10) || 0,
        bets: parts[5] || '',
    };
}

function cachePut(record) {
    if (typeof caches === 'undefined') return Promise.resolve();
    return caches.open(CACHE_NAME)
        .then((cache) => cache.put(CACHE_META_KEY, new Response(
            JSON.stringify({ meta: record }),
            { headers: { 'Content-Type': 'application/json' } }
        )))
        .catch(() => {});
}

async function cacheGet() {
    if (typeof caches === 'undefined') return null;
    try {
        let cache = await caches.open(CACHE_NAME);
        let resp = await cache.match(CACHE_META_KEY);
        if (!resp) return null;
        let data = await resp.json();
        return (data && typeof data.meta === 'string') ? data.meta : null;
    } catch (e) {
        return null;
    }
}

export function storeIdentMeta(ident, meta) {
    let record = recordOf(ident, meta);
    knownBets[ident] = record.split('|')[5];
    try { localStorage.setItem(META_KEY, record); } catch (e) { /* unavailable */ }
    writeCookie(META_KEY, record, 365);
    return Promise.all([idbPut(record, META_KEY), cachePut(record)]);
}

// Idents created before this existed have no birth date and stay undated: their age is
// unknown rather than guessed.
export function storeIdentBirth(ident, date) {
    return storeIdentMeta(ident, { born: date });
}

// The record of `ident` from the tiers that answer at once (localStorage, cookie), or null. For
// what must happen before anything else on connection; loadIdentMeta still reads every tier.
export function readIdentMetaNow(ident) {
    if (!ident) return null;
    let fromStorage = null;
    try { fromStorage = localStorage.getItem(META_KEY); } catch (e) { /* unavailable */ }
    let meta = metaOf(fromStorage, ident) || metaOf(readCookie(META_KEY), ident);
    if (meta) knownBets[ident] = meta.bets;
    return meta;
}

// The record of `ident` ({ born, sent, last, days, bets }), or null. Like the ident, it is read from
// the first tier that still holds it, then written back to all of them.
export async function loadIdentMeta(ident) {
    if (!ident) return null;
    let readers = [
        () => {
            try { return localStorage.getItem(META_KEY); } catch (e) { return null; }
        },
        () => readCookie(META_KEY),
        () => idbGet(META_KEY),
        () => cacheGet(),
    ];
    for (let read of readers) {
        let meta = metaOf(await read(), ident);
        if (meta) {
            storeIdentMeta(ident, meta);
            return meta;
        }
    }
    return null;
}
