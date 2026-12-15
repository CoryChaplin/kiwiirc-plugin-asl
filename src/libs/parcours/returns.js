/* global kiwi:true */

/**
 * Newcomers and their returns, counted once per anonymous identifier.
 *
 * For each identifier the browser carries (the irception ident, the `_ga` cookie), at most once
 * per local day, once the connection has settled (settle.js):
 *   nouvelle       the identifier is born today
 *   retour_j1_7    seen again between day 1 and day 7 after its birth (sent once)
 *   retour_j1_30   seen again between day 1 and day 30 (sent once)
 *   retour_2j_14   seen on at least 2 distinct days within its first 14 (sent once)
 * Each carries `identifiant` ('irception' | 'ga'), `cohorte` (the birth date) and `univers`
 * ('sexe' | 'generaliste' | 'aucun', from the channels she asked for). Comparing the
 * two streams tells which identifier survives better: a wiped identifier can only hide a
 * return, never invent one. The identifiers themselves never leave the browser.
 *
 * The marks of the irception ident live next to it, in all its tiers (identMeta.js). The
 * marks of `_ga` live in localStorage, keyed by the cookie value: a new cookie starts afresh.
 */

import { loadIdentMeta, storeIdentMeta } from './identMeta.js';
import { gaBirth, gaCookie, ageDays } from './identAges.js';
import { localDate } from '../activity.js';
import { channelsOf, waitSettled } from './settle.js';

const GA_KEY = 'asl_ga_returns';

const MARKS = [
    // [mark, event, applies(age, days)]
    ['n', 'nouvelle', (age) => age === 0],
    ['7', 'retour_j1_7', (age) => age >= 1 && age <= 7],
    ['m', 'retour_j1_30', (age) => age >= 1 && age <= 30],
    ['2', 'retour_2j_14', (age, days) => age <= 13 && days >= 2],
];

/**
 * One registration, seen from one identifier. `state` is { born, sent, last, days }.
 * Returns the new state and the events due, or null when nothing changes (already seen today,
 * or no usable birth date).
 */
export function step(state, now) {
    let today = localDate(now || new Date());
    let age = ageDays(state && state.born, now);
    if (age === null || state.last === today) {
        return null;
    }
    let days = (state.days || 0) + 1;
    let sent = state.sent || '';
    let events = [];
    MARKS.forEach(([mark, name, applies]) => {
        if (sent.indexOf(mark) === -1 && applies(age, days)) {
            sent += mark;
            events.push(name);
        }
    });
    return {
        state: { born: state.born, sent: sent, last: today, days: days },
        events: events,
    };
}

// Sending waits until the connection has settled (settle.js: every channel she asked for is
// joined and the WHO burst is over), at most SETTLE_MAX_MS. Leaving the page earlier sends at
// once. Marks are stored only when the events go out, so a visit that ends before anything is
// sent leaves no trace and the next visit of the day counts it.

// Where she meant to go: the channels she asked for, joined or not (a ban does not change the
// intent). Only the class leaves the browser, never a channel name.
export function universeOf(channelNames, hotChannels) {
    if (!channelNames.length) return 'aucun';
    let hot = channelNames.some((name) => hotChannels.has(name.replace(/^#/, '').toLowerCase()));
    return hot ? 'sexe' : 'generaliste';
}

function emitAll(events, identifiant, cohorte, univers) {
    events.forEach((name) => {
        kiwi.emit('asl.parcours', {
            name: name,
            props: { identifiant: identifiant, cohorte: cohorte, univers: univers },
        });
    });
}

function countIrception(ident, meta, univers) {
    let result = meta && step(meta);
    if (!result) return;
    storeIdentMeta(ident, result.state).catch(() => {});
    emitAll(result.events, 'irception', meta.born, univers);
}

function countGa(univers) {
    let cookie = gaCookie();
    let born = gaBirth();
    if (!cookie || !born) return;
    let saved = null;
    try {
        saved = JSON.parse(window.localStorage.getItem(GA_KEY) || 'null');
    } catch (e) { /* unavailable or corrupt: start over */ }
    let state = (saved && saved.ga === cookie) ? saved : { born: born };
    let result = step(state);
    if (!result) return;
    try {
        window.localStorage.setItem(GA_KEY, JSON.stringify(Object.assign({ ga: cookie }, result.state)));
    } catch (e) {
        // Without storage the marks cannot be kept: sending would repeat at every visit.
        return;
    }
    emitAll(result.events, 'ga', born, univers);
}

let pending = null;

// Sends what the registration of `pending` holds. `leaving`: the page is going away, so an
// irception record not read yet is dropped (nothing stored: the next visit counts it).
function send(leaving) {
    let p = pending;
    if (!p) return;
    pending = null;
    let names = channelsOf(p.net).map((b) => b.name);
    let univers = universeOf(names, (kiwi.state.pluginASL && kiwi.state.pluginASL.hotChannels) || new Set());
    if (p.ident) {
        if (p.loaded) {
            countIrception(p.ident, p.meta, univers);
        } else if (!leaving) {
            p.reading.then((meta) => countIrception(p.ident, meta, univers)).catch(() => {});
        }
    }
    countGa(univers);
}

function wait(net) {
    if (pending) return; // a reconnection while waiting: the first registration still stands
    let ident = net && net.username;
    let p = { net: net, ident: (ident && ident.length === 11) ? ident : null, loaded: false, meta: null };
    if (p.ident) {
        p.reading = loadIdentMeta(p.ident).then((meta) => {
            p.meta = meta;
            p.loaded = true;
            return meta;
        });
        p.reading.catch(() => {});
    }
    pending = p;
    waitSettled(net, true).then(() => {
        if (pending === p) send(false);
    });
}

export function install() {
    kiwi.on('irc.registered', (event, net) => wait(net));
    window.addEventListener('pagehide', () => send(true));
}
