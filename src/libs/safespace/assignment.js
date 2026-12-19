/**
 * The half each newcomer is drawn into, for each bet: { <bet>: 'test' | 'temoin' }.
 *
 * It is stored next to the ident's birth date (parcours/identMeta.js), in the same browser tiers,
 * so a cleared localStorage does not move anyone to the other half while the ident survives
 * elsewhere. The draw itself is a hash of the bet and the ident: drawing again for the same
 * ident, after every tier was lost but the ident came back from irception, gives the same half.
 * The stored half wins over the hash, so changing the split later moves nobody.
 */

import { storeIdentMeta } from '../parcours/identMeta.js';

export const HALVES = ['test', 'temoin'];

// FNV-1a, 32 bits: spreads 11-character idents evenly enough for a 50/50 split.
function hash(text) {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h;
}

export function draw(ident, betId, split) {
    let share = typeof split === 'number' && split >= 0 && split <= 1 ? split : 0.5;
    return hash(betId + ':' + ident) / 0x100000000 < share ? 'test' : 'temoin';
}

// "safe_space_1:test+safe_space_dry:temoin" ⇄ { safe_space_1: 'test', safe_space_dry: 'temoin' }
// ("+" and ":" are safe in a cookie value, unlike ",").
export function parseBets(text) {
    let bets = {};
    String(text || '').split('+').forEach((pair) => {
        let [bet, half] = pair.split(':');
        if (/^[a-z0-9_]+$/.test(bet || '') && HALVES.indexOf(half) !== -1) bets[bet] = half;
    });
    return bets;
}

export function formatBets(bets) {
    return Object.keys(bets).map((bet) => bet + ':' + bets[bet]).join('+');
}

/**
 * The half of `ident` for `trial` ({ id, split }), drawn on first use and stored without waiting:
 * the draw is a hash, so the half is known at once and the same if storing fails. `meta` is the
 * ident's record (loadIdentMeta); without one the ident is undated and never drawn.
 */
export function assignmentOf(ident, meta, trial) {
    if (!ident || !meta || !trial || !/^[a-z0-9_]+$/.test(trial.id || '')) return null;
    let bets = parseBets(meta.bets);
    if (bets[trial.id]) return bets[trial.id];
    bets[trial.id] = draw(ident, trial.id, trial.split);
    meta.bets = formatBets(bets);
    storeIdentMeta(ident, Object.assign({}, meta)).catch(() => {});
    return bets[trial.id];
}
