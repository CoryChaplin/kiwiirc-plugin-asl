import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const J = await import(new URL('../../src/libs/parcours/journey.js', import.meta.url).href);

function make(over = {}) {
    const events = [];
    const deps = Object.assign({
        emit: (n, p) => events.push([n, p]),
        now: () => T0,
        contacts: { isKnown: async() => false, recordExchange: async() => null },
        spokeInSalon: J.spokeInSalon,
        isBlocked: () => false,
    }, over);
    const j = J.createJourney(deps); j.registered();
    return { j, events };
}
const T0 = new Date('2026-12-15T20:00:00').getTime();
const DAY = 86400000;

test('spokeInSalon takes a Date (number would throw)', () => {
    localStorage.clear();
    assert.equal(J.spokeInSalon('#a', new Date(T0 - DAY)), false);
    assert.equal(J.spokeInSalon('#a', new Date(T0)), true);
});

test('salon_retrouve fires from the tracker, with message times in ms', async() => {
    localStorage.clear();
    J.spokeInSalon('#a', new Date(T0 - DAY)); // she spoke there yesterday
    const { j, events } = make();
    await j.message({ kind: 'channel', key: '#a', nick: 'me', self: true, time: T0 + 1000, highlight: false });
    await j.idle();
    assert.ok(events.some(([n]) => n === 'salon_retrouve'), JSON.stringify(events));
});

test('salon_retrouve does not fire for a channel first spoken in today', async() => {
    localStorage.clear();
    const { j, events } = make();
    await j.message({ kind: 'channel', key: '#b', nick: 'me', self: true, time: T0 + 1000, highlight: false });
    await j.idle();
    assert.ok(!events.some(([n]) => n === 'salon_retrouve'));
    // and the day is now remembered
    assert.ok(JSON.parse(localStorage.getItem('asl_salons'))['#b']);
});

test('pv_inconnu_recu carries salon_commun and expediteur_enregistre', async() => {
    const { j, events } = make();
    await j.message({
        kind: 'query',
        key: 'bob',
        nick: 'Bob',
        self: false,
        time: T0 + 60000,
        highlight: false,
        salonCommun: 'non',
        expediteurEnregistre: 'oui',
    });
    await j.idle();
    const ev = events.find(([n]) => n === 'pv_inconnu_recu');
    assert.deepEqual(ev[1], { minutes: 1, salon_commun: 'non', expediteur_enregistre: 'oui', rang_10min: 1 });
});

test('pv_inconnu_recu defaults both to inconnu', async() => {
    const { j, events } = make();
    await j.message({ kind: 'query', key: 'bob', nick: 'Bob', self: false, time: T0, highlight: false });
    await j.idle();
    const ev = events.find(([n]) => n === 'pv_inconnu_recu');
    assert.equal(ev[1].salon_commun, 'inconnu');
    assert.equal(ev[1].expediteur_enregistre, 'inconnu');
});
