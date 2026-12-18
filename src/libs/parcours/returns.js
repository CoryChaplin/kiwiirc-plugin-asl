/* global kiwi:true */

/**
 * Newcomers and their returns, counted once per anonymous identifier.
 *
 * For each identifier the browser carries (the irception ident, the `_ga` cookie), at most once
 * per local day, once the connection has settled (settle.js):
 *   nouvelle       the identifier is born today (sent when she connects)
 *   retour_j1_7    back between day 1 and day 7 after its birth (sent once)
 *   retour_j1_30   back between day 1 and day 30 (sent once)
 *   retour_2j_14   counted on at least 2 distinct days within its first 14 (sent once)
 * "Back" means a stretch of presence that began today (presence.js): her first gesture after a
 * pause of at least 3 hours. A connection alone is not a return: she may never have left (a
 * reconnection after midnight), or not be there at all (the app reconnecting in a pocket).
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
import { currentPresence, onPresenceStart, install as installPresence } from './presence.js';

const GA_KEY = 'asl_ga_returns';

const MARKS = [
    // [mark, event, applies(age, days)]
    ['n', 'nouvelle', (age) => age === 0],
    ['7', 'retour_j1_7', (age) => age >= 1 && age <= 7],
    ['m', 'retour_j1_30', (age) => age >= 1 && age <= 30],
    ['2', 'retour_2j_14', (age, days) => age <= 13 && days >= 2],
];

/**
 * One identifier, at a given moment. `state` is { born, sent, last, days }; `presence` is
 * { debut, vu } (presence.js). Returns the new state and the events due, or null when nothing
 * changes: no usable birth date, already counted today, or, after the birth day, no stretch of
 * presence that began today.
 */
export function step(state, now, presence) {
    let at = now || new Date();
    let today = localDate(at);
    let age = ageDays(state && state.born, at);
    if (age === null || state.last === today) {
        return null;
    }
    if (age >= 1 && !(presence && localDate(new Date(presence.debut)) === today)) {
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

// The irception record is read and stored asynchronously: two checks close together (a gesture,
// then a reconnection) could both read it before either stores it. This page remembers the day
// it last counted each ident.
let countedToday = {};

function countIrception(ident, meta, univers) {
    let result = meta && step(meta, null, currentPresence());
    if (!result || countedToday[ident] === result.state.last) return;
    countedToday[ident] = result.state.last;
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
    let result = step(state, null, currentPresence());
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
let ready = null; // the network once settled: a stretch that begins later is counted at once

function identOf(net) {
    let ident = net && net.username;
    return (ident && ident.length === 11) ? ident : null;
}

function universeNow(net) {
    let names = channelsOf(net).map((b) => b.name);
    return universeOf(names, (kiwi.state.pluginASL && kiwi.state.pluginASL.hotChannels) || new Set());
}

// Sends what the registration of `pending` holds. `leaving`: the page is going away, so an
// irception record not read yet is dropped (nothing stored: the next visit counts it).
function send(leaving) {
    let p = pending;
    if (!p) return;
    pending = null;
    let univers = universeNow(p.net);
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
    ready = null;
    let p = { net: net, ident: identOf(net), loaded: false, meta: null };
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
        if (!pending) ready = net;
    });
}

// A stretch began while she is connected and settled (a tab left open): count it now. Before
// that, the settling of the registration counts it.
function presenceStarted() {
    let net = ready;
    if (pending || !net || net.state !== 'connected') return;
    let univers = universeNow(net);
    let ident = identOf(net);
    if (ident) {
        loadIdentMeta(ident).then((meta) => countIrception(ident, meta, univers)).catch(() => {});
    }
    countGa(univers);
}

export function install() {
    installPresence();
    onPresenceStart(presenceStarted);
    kiwi.on('irc.registered', (event, net) => wait(net));
    window.addEventListener('pagehide', () => send(true));
}
