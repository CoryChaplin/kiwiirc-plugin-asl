/**
 * The day's counter of each browser filter: how many distinct senders it kept out since local
 * midnight (spec 02.2 §3.4). Kept in localStorage so a reload does not reset it. Senders are kept
 * as a hash of their nick, never the nick itself, and only for the day.
 *
 *   count(filtre, nick)  counts a sender once per filter and per day
 *   counts()             { genre: 3, sexuel: 1, … } for today
 */

const KEY = 'plugin-asl.safespace.counters';

export function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
}

function localDay(date) {
    let d = date || new Date();
    let pad = (n) => (n < 10 ? '0' : '') + n;
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

const browserStore = {
    read() {
        try {
            return JSON.parse(window.localStorage.getItem(KEY) || 'null');
        } catch (e) {
            return null;
        }
    },
    write(value) {
        try {
            window.localStorage.setItem(KEY, JSON.stringify(value));
        } catch (e) { /* full or unavailable: the counter lives for this page only */ }
    },
};

// `store` and `now` are for tests.
export function createCounters(store, now) {
    let io = store || browserStore;
    let clock = now || (() => new Date());
    let memory = null;

    function today() {
        let day = localDay(clock());
        let saved = memory || io.read();
        memory = (saved && saved.day === day && saved.f) ? saved : { day: day, f: {} };
        return memory;
    }

    return {
        count(filtre, nick) {
            let state = today();
            let seen = state.f[filtre] || (state.f[filtre] = []);
            let key = hash(String(nick).toLowerCase());
            if (seen.indexOf(key) !== -1) return false;
            seen.push(key);
            io.write(state);
            return true;
        },
        counts() {
            let state = today();
            let out = {};
            Object.keys(state.f).forEach((filtre) => {
                out[filtre] = state.f[filtre].length;
            });
            return out;
        },
    };
}
