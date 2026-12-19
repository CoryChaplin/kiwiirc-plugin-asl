import './env.mjs';
import assert from 'node:assert/strict';
const { createJourney } = await import(new URL('../../src/libs/parcours/journey.js', import.meta.url).href);
let events = [];
let t = 1_000_000;
const j = createJourney({
    emit: (name, props) => events.push([name, props]),
    now: () => t,
    contacts: { isKnown: async() => false, recordExchange: async() => null },
    spokeInSalon: () => false,
    isBlocked: () => false,
});
j.registered();
const M = 60000;
const q = (nick, at) => j.message({ kind: 'query', key: nick, nick, self: false, time: at, highlight: false, bot: false, salonCommun: 'non', expediteurEnregistre: 'non' });
q('a', t + 1 * M); q('b', t + 3 * M); q('a', t + 4 * M); q('c', t + 10 * M); q('d', t + 12 * M);
await j.idle();
await j.close('b');
const ranks = events.filter(([n]) => n === 'pv_inconnu_recu').map(([, p]) => p.rang_10min);
assert.deepEqual(ranks, [1, 2, 3, 3]); // d at 12 min: a (11 min before) is out; b, c, d
const issue = events.find(([n]) => n === 'pv_issue');
assert.deepEqual(issue[1], { issue: 'sans_reponse', rang_10min: 2 });
console.log('rank OK', ranks);
