/**
 * Her presence on this device: when she last made a gesture (`vu`), and when the current
 * stretch of presence began (`debut`). A stretch begins with the first gesture after a pause of
 * at least PAUSE_MIN_MS.
 *
 * Returns are counted on the day a stretch begins (returns.js). A stretch that began last
 * evening never turns into a return after midnight, while a tab left open overnight counts at
 * the first touch next morning.
 *
 * Only gestures count, never a connection or a message: the app reconnects on its own in the
 * background, and KiwiBNC echoes here the messages she typed on another device. Sending a
 * message takes a click or a key anyway.
 *
 * One presence per browser, shared by both identifiers and by every tab. Without localStorage it
 * lives in the page only.
 */

export const PAUSE_MIN_MS = 3 * 60 * 60 * 1000;
export const PRESENCE_WRITE_MS = 60 * 1000;

const KEY = 'asl_parcours_presence';
const GESTURES = ['pointerdown', 'touchstart', 'keydown', 'wheel'];
// Within a burst of gestures (typing, scrolling), skip the storage round trip.
const BURST_MS = 1000;

function valid(p) {
    return !!p && Number.isFinite(p.debut) && Number.isFinite(p.vu) && p.debut <= p.vu;
}

/**
 * A gesture at time `t`. Returns the new presence and whether a stretch began with it.
 * The pause is measured before the gesture is recorded.
 */
export function touch(presence, t) {
    let began = !valid(presence) || t - presence.vu >= PAUSE_MIN_MS;
    return {
        // A clock set back never moves `vu` backwards.
        presence: began ? { debut: t, vu: t } : { debut: presence.debut, vu: Math.max(t, presence.vu) },
        began: began,
    };
}

// The later stretch wins; within the same stretch, the later gesture.
export function merge(a, b) {
    if (!valid(a)) return valid(b) ? b : null;
    if (!valid(b)) return a;
    if (a.debut !== b.debut) return a.debut > b.debut ? a : b;
    return a.vu >= b.vu ? a : b;
}

let memory = null; // this page's view, ahead of storage by at most PRESENCE_WRITE_MS
let written = 0;
let starts = [];

function read() {
    try {
        let p = JSON.parse(window.localStorage.getItem(KEY) || 'null');
        return valid(p) ? p : null;
    } catch (e) {
        return null;
    }
}

function write(p) {
    try {
        window.localStorage.setItem(KEY, JSON.stringify(p));
    } catch (e) { /* unavailable: the presence lives in the page */ }
}

// Another tab may have moved the presence on since this page last looked.
export function currentPresence() {
    return merge(memory, read());
}

// `fn(presence)` runs when a gesture begins a stretch.
export function onPresenceStart(fn) {
    starts.push(fn);
}

export function gesture(t) {
    if (memory && t - memory.vu >= 0 && t - memory.vu < BURST_MS) {
        memory = { debut: memory.debut, vu: t };
        if (t - written >= PRESENCE_WRITE_MS) {
            write(memory);
            written = t;
        }
        return;
    }
    let result = touch(currentPresence(), t);
    memory = result.presence;
    if (result.began || t - written >= PRESENCE_WRITE_MS) {
        write(memory);
        written = t;
    }
    if (result.began) {
        starts.forEach((fn) => fn(memory));
    }
}

export function install() {
    let onGesture = () => gesture(Date.now());
    GESTURES.forEach((name) => {
        document.addEventListener(name, onGesture, { capture: true, passive: true });
    });
    // Keep the last gesture: the next page measures its pause from it.
    window.addEventListener('pagehide', () => {
        if (memory) write(currentPresence());
    });
}
