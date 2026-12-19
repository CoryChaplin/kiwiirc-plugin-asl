/* global kiwi:true */

/**
 * Her Safe place settings.
 *
 * Only what she chose is stored, in Kiwi's settings (plugin-asl.safespace.<key>). A setting she
 * never chose reads from the preset of her group, at the time it is read: a preset changed later
 * (a new launch, the winner of the test given to all) therefore only ever moves the settings she
 * never touched, and nothing is frozen by the first one.
 *
 * "Accept new PMs" is not here: it is Kiwi's own buffers.block_pms, inverted, one state shared
 * with the lock of the rail.
 *
 *   salons  only people who share a channel with her can PM her     (server, +c)
 *   enreg   only registered nicks can PM her                          (server, +R)
 *   hide    her channels stay out of her WHOIS; women only            (server, +I)
 *   liens   links and photos masked until both sides wrote 3 messages
 *   sexuel  crude openings kept out: sauf_salon_sexe | toujours | jamais
 */

const PREFIX = 'plugin-asl.safespace.';

export const KEYS = ['salons', 'enreg', 'hide', 'liens', 'sexuel'];

// Nothing on: what anyone outside the Safe place has today.
const NONE = Object.freeze({ salons: false, enreg: false, hide: false, liens: false, sexuel: 'jamais' });

const PROTECTIVE = Object.freeze({ salons: true, liens: true, sexuel: 'sauf_salon_sexe' });
const PRESETS = Object.freeze({
    test: PROTECTIVE,
    habituee: PROTECTIVE,
});

const kiwiStore = {
    get: (key) => kiwi.state.setting(PREFIX + key),
    set: (key, value) => kiwi.state.setting(PREFIX + key, value),
};

let store = kiwiStore;

// Tests run without Kiwi.
export function useStore(other) {
    store = other || kiwiStore;
}

export function defaultOf(key, preset) {
    let set = PRESETS[preset];
    return set && key in set ? set[key] : NONE[key];
}

export function isChosen(key) {
    let value = store.get(key);
    return value !== undefined && value !== null;
}

export function get(key, preset) {
    return isChosen(key) ? store.get(key) : defaultOf(key, preset);
}

export function choose(key, value) {
    if (KEYS.indexOf(key) === -1) return;
    store.set(key, value);
}
