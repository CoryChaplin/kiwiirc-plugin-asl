import assert from 'node:assert/strict';
const S = await import(new URL('../../src/libs/safespace/ui/state.js', import.meta.url).href);
let n = 0;
const check = (name, fn) => { fn(); n++; console.log('ok', name); };
const ALL = { femmes: true, hommes: true, autres: true };
const base = { accept: true, genres: ALL, age: null, salons: false, enreg: false, univers: false, liens: false, mots: [], sexuel: 'jamais', minor: false, inAdult: false };
const s = (o) => Object.assign({}, base, o);

check('crude filter follows her channels', () => {
    assert.equal(S.crudeActive(s({ sexuel: 'sauf_salon_sexe' })), true);
    assert.equal(S.crudeActive(s({ sexuel: 'sauf_salon_sexe', inAdult: true })), false);
    assert.equal(S.crudeActive(s({ sexuel: 'toujours', inAdult: true })), true);
    assert.equal(S.crudeActive(s({ sexuel: 'jamais', minor: true })), true);
});
check('shield: nothing on, then any protection', () => {
    assert.equal(S.anyOn(base), false);
    assert.equal(S.anyOn(s({ hide: true })), false, 'hiding channels is not a protection of her PMs');
    assert.equal(S.anyOn(s({ salons: true })), true);
    assert.equal(S.anyOn(s({ genres: { femmes: true, hommes: false, autres: true } })), true);
    assert.equal(S.anyOn(s({ mots: ['x'] })), true);
    assert.equal(S.anyOn(s({ age: [18, 40] })), true);
    assert.equal(S.anyOn(s({ minor: true })), true);
    assert.equal(S.anyOn(s({ sexuel: 'sauf_salon_sexe', inAdult: true })), false, 'paused crude filter alone');
});
check('rail subtitle', () => {
    assert.deepEqual(S.railState(s({ accept: false, salons: true }), {}), { kind: 'nobody', n: 0 });
    assert.deepEqual(S.railState(base, { genre: 4 }), { kind: 'all', n: 0 });
    assert.deepEqual(S.railState(s({ salons: true }), {}), { kind: 'active', n: 0 });
    // only the filters that are on count
    assert.deepEqual(S.railState(s({ sexuel: 'sauf_salon_sexe', mots: ['x'] }), { sexuel: 5, mots: 1, genre: 9 }), { kind: 'count', n: 6 });
    assert.deepEqual(S.railState(s({ minor: true }), { mineur: 2, sexuel: 1 }), { kind: 'count', n: 3 });
});
check('analytics values carry no word', () => {
    assert.equal(S.valueOf('mots', ['secret', 'rdv']), '2');
    assert.equal(S.valueOf('genres', { femmes: true, hommes: false, autres: true }), 'femmes,autres');
    assert.equal(S.valueOf('age', null), 'tous');
    assert.equal(S.valueOf('age', [18, 40]), '18-40');
    assert.equal(S.valueOf('sexuel', 'toujours'), 'toujours');
});
check('links filter counts when on, always for a minor (PRD 032-02)', () => {
    assert.equal(S.COUNTED.includes('liens'), true);
    assert.deepEqual(S.railState(s({ liens: true }), { liens: 3 }), { kind: 'count', n: 3 });
    assert.deepEqual(S.railState(s({ liens: false, salons: true }), { liens: 3 }), { kind: 'active', n: 0 }, 'off: not counted');
    assert.equal(S.keptOut(s({ minor: true }), { liens: 2 }), 2);
});
console.log('OK — ' + n + ' checks');
