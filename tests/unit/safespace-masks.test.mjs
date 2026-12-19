import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;
const { maskOf, isPhoto, compileCrude } = await import(SRC + '/rules/index.js');
let n = 0;
function check(name, fn) { fn(); n++; console.log('ok', name); }
const sexuel = compileCrude(['suce*', 'bite']);
const mots = compileCrude(['rdv']);
const m = (o) => Object.assign({ text: 'salut', opening: true, exempt: false, allowed: false, hasLinks: false }, o);

check('a link in the opening is masked, not after', () => {
    assert.deepEqual(maskOf({ liens: true }, m({ hasLinks: true })), { fold: null, links: true });
    assert.equal(maskOf({ liens: true }, m({ hasLinks: true, opening: false })), null);
});
check('links off, allowed conversation, operator: shown', () => {
    assert.equal(maskOf({ liens: false }, m({ hasLinks: true })), null);
    assert.equal(maskOf({ liens: true }, m({ hasLinks: true, allowed: true })), null);
    assert.equal(maskOf({ liens: true, mots, sexuel }, m({ hasLinks: true, exempt: true, text: 'bite rdv' })), null);
});
check('crude message folded in the opening only, filter on only', () => {
    assert.deepEqual(maskOf({ sexuel }, m({ text: 'tu suces ?' })), { fold: 'sexuel', links: false });
    assert.equal(maskOf({ sexuel }, m({ text: 'tu suces ?', opening: false })), null);
    assert.equal(maskOf({ sexuel: null }, m({ text: 'tu suces ?' })), null);
});
check('masked words fold at any time, before the crude filter', () => {
    assert.deepEqual(maskOf({ mots, sexuel }, m({ text: 'bite rdv', opening: false })), { fold: 'mots', links: false });
    assert.deepEqual(maskOf({ mots, sexuel }, m({ text: 'bite rdv' })), { fold: 'mots', links: false });
});
check('a folded message keeps its links masked under it', () => {
    assert.deepEqual(maskOf({ sexuel, liens: true }, m({ text: 'bite https://x.fr', hasLinks: true })), { fold: 'sexuel', links: true });
});
check('photo: image extension or our file gateway', () => {
    assert.equal(isPhoto('https://x.fr/a.JPG?w=2'), true);
    assert.equal(isPhoto('https://gateway.europnet.org/files/abc123'), true);
    assert.equal(isPhoto('https://lafourchette.com/restaurant/le-bouchon'), false);
});
console.log('OK — ' + n + ' checks');
