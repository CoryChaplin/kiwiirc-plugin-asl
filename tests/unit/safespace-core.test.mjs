import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs', import.meta.url).href;

// Browser stubs for identMeta's tiers.
const ls = new Map();
globalThis.localStorage = { getItem: (k) => ls.has(k) ? ls.get(k) : null, setItem: (k, v) => ls.set(k, String(v)), removeItem: (k) => ls.delete(k) };
globalThis.window = { location: { protocol: 'https:', hostname: 'localhost', search: '' }, localStorage: globalThis.localStorage };
let cookieJar = {};
globalThis.document = {};
Object.defineProperty(globalThis.document, 'cookie', {
    get: () => Object.entries(cookieJar).map(([k, v]) => k + '=' + v).join('; '),
    set: (s) => { let [kv] = s.split(';'); let i = kv.indexOf('='); cookieJar[kv.slice(0, i).trim()] = kv.slice(i + 1); },
});

const { exposure, isNewcomer, isMinor } = await import(SRC + '/safespace/exposure.js');
const { draw, parseBets, formatBets, assignmentOf } = await import(SRC + '/safespace/assignment.js');
const { compileCrude, hasLink, inOpening } = await import(SRC + '/safespace/rules/index.js');

let n = 0;
function check(name, fn) { fn(); n++; }

// ---- exposure: 4 modes × 4 profiles + forcing ----
const L = '2027-01-10';
const profiles = {
    habituee: { identBirth: '2026-11-02', age: '34' },
    undated: { identBirth: null, age: '34' },
    test: { identBirth: '2027-01-12', age: '28', assignment: 'test' },
    temoin: { identBirth: '2027-01-10', age: '28', assignment: 'temoin' },
    mineur: { identBirth: '2027-01-12', age: '16', assignment: 'temoin' },
};
const expectGroup = {
    off: { habituee: 'aucun', undated: 'aucun', test: 'aucun', temoin: 'aucun', mineur: 'aucun' },
    dry: { habituee: 'habituee', undated: 'habituee', test: 'test', temoin: 'temoin', mineur: 'mineur' },
    trial: { habituee: 'habituee', undated: 'habituee', test: 'test', temoin: 'temoin', mineur: 'mineur' },
    all: { habituee: 'habituee', undated: 'habituee', test: 'test', temoin: 'test', mineur: 'mineur' },
};
const VISIBLE_KEYS = ['view', 'rail', 'card', 'announce', 'browserFilters', 'serverModes', 'contentMasks', 'minorRules'];
for (const mode of Object.keys(expectGroup)) {
    for (const [p, person] of Object.entries(profiles)) {
        check(`${mode}/${p}`, () => {
            const r = exposure({ mode, launchedAt: L }, person);
            assert.equal(r.groupe, expectGroup[mode][p], `${mode}/${p}`);
            const c = r.caps;
            if (mode === 'off') {
                assert.ok(Object.values(c).every((v) => v === false || v === null), 'off: no caps');
                return;
            }
            assert.equal(c.measure, true);
            assert.equal(c.senderNotes, mode !== 'dry', 'notes: live only');
            assert.equal('hideGuard' in c, false, 'no guard on +I');
            if (mode === 'dry') {
                assert.ok(VISIBLE_KEYS.every((k) => c[k] === false) && c.preset === null, 'dry: nothing visible');
                assert.equal(c.rulesSimulated, r.groupe !== 'temoin');
                return;
            }
            assert.equal(c.rulesSimulated, false);
            const g = r.groupe;
            if (g === 'temoin') { assert.ok(VISIBLE_KEYS.every((k) => c[k] === false) && c.preset === null); return; }
            assert.equal(c.view, true); assert.equal(c.browserFilters, true); assert.equal(c.serverModes, true);
            assert.equal(c.card, g === 'test');
            assert.equal(c.announce, g === 'habituee');
            assert.equal(c.minorRules, g === 'mineur');
            assert.equal(c.preset, g === 'habituee' ? 'habituee' : 'test');
        });
    }
}
check('forcing needs allowForce', () => {
    assert.equal(exposure({ mode: 'trial', launchedAt: L }, { ...profiles.habituee, forced: 'test' }).groupe, 'habituee');
    const r = exposure({ mode: 'trial', launchedAt: L, allowForce: true }, { ...profiles.temoin, forced: 'test' });
    assert.equal(r.groupe, 'equipe'); assert.equal(r.caps.card, true); assert.equal(r.caps.preset, 'test');
    const h = exposure({ mode: 'trial', launchedAt: L, allowForce: true }, { ...profiles.test, forced: 'habituee' });
    assert.equal(h.groupe, 'equipe'); assert.equal(h.caps.announce, true); assert.equal(h.caps.card, false);
    assert.equal(exposure({ mode: 'trial', launchedAt: L, allowForce: true }, { ...profiles.test, forced: 'xyz' }).groupe, 'test');
    assert.equal(exposure({ mode: 'dry', launchedAt: L, allowForce: true }, { ...profiles.test, forced: 'test' }).caps.view, false);
});
check('a 16-year-old is a minor whatever the draw, the ident or the forcing', () => {
    for (const mode of ['dry', 'trial', 'all']) {
        for (const extra of [{ assignment: 'test' }, { assignment: 'temoin' }, { identBirth: '2020-01-01' }, { identBirth: null }, { forced: 'test' }]) {
            assert.equal(exposure({ mode, launchedAt: L, allowForce: true }, { identBirth: '2027-02-01', age: 16, ...extra }).groupe, 'mineur');
        }
    }
    assert.equal(isMinor('17'), true); assert.equal(isMinor('18'), false); assert.equal(isMinor(''), false); assert.equal(isMinor('*'), false);
});
check('launch date and odd modes', () => {
    assert.equal(isNewcomer('2027-01-10', '2027-01-10'), true);
    assert.equal(isNewcomer('2027-01-09', '2027-01-10T12:00:00Z'), false);
    assert.equal(isNewcomer('2027-01-12', ''), false);
    assert.equal(exposure({ mode: 'trial', launchedAt: '' }, profiles.test).groupe, 'habituee');
    assert.equal(exposure({ mode: 'bogus' }, profiles.test).groupe, 'aucun');
    assert.equal(exposure({ mode: 'trial', launchedAt: L }, { identBirth: '2027-01-12', age: '30' }).groupe, 'temoin');
});

// ---- draw ----
const ALPHA = 'abcdefghijklmnopqrstuvwxyz0123456789';
function ident() { let s = ''; for (let i = 0; i < 11; i++) s += ALPHA[Math.floor(Math.random() * ALPHA.length)]; return s; }
check('10 000 draws: test between 49 and 51 %', () => {
    let t = 0; for (let i = 0; i < 10000; i++) if (draw(ident(), 'safe_space_1', 0.5) === 'test') t++;
    console.log('   test share:', (t / 100).toFixed(2), '%');
    assert.ok(t >= 4900 && t <= 5100);
});
check('same ident, same bet, same half; another bet draws again', () => {
    const id = 'abcdefghijk';
    assert.equal(draw(id, 'safe_space_1', 0.5), draw(id, 'safe_space_1', 0.5));
    let diff = 0; for (let i = 0; i < 2000; i++) { const x = ident(); if (draw(x, 'safe_space_1', 0.5) !== draw(x, 'safe_space_dry', 0.5)) diff++; }
    assert.ok(diff > 800 && diff < 1200, 'bets independent: ' + diff);
});
check('bets format', () => {
    assert.deepEqual(parseBets('safe_space_1:test+safe_space_dry:temoin'), { safe_space_1: 'test', safe_space_dry: 'temoin' });
    assert.deepEqual(parseBets('x:maybe+:test+bad-key:test'), {});
    assert.equal(formatBets({ a: 'test', b: 'temoin' }), 'a:test+b:temoin');
});

// ---- ident record keeps the half ----
const meta = await import(SRC + '/parcours/identMeta.js');
{
    const id = 'zzzzzzzzzz1';
    await meta.storeIdentBirth(id, '2027-01-12');
    let m = await meta.loadIdentMeta(id);
    const half = await assignmentOf(id, m, { id: 'safe_space_1', split: 0.5 });
    assert.ok(half === 'test' || half === 'temoin');
    // A writer that does not know about bets (returns.js) keeps them.
    await meta.storeIdentMeta(id, { born: '2027-01-12', sent: 'n', last: '2027-01-12', days: 1 });
    assert.match(ls.get('irc_ident_meta'), /\|safe_space_1:(test|temoin)$/);
    // localStorage cleared: the cookie tier gives the record back, with its half.
    ls.delete('irc_ident_meta');
    m = await meta.loadIdentMeta(id);
    assert.equal(parseBets(m.bets).safe_space_1, half);
    assert.equal(await assignmentOf(id, m, { id: 'safe_space_1', split: 0.5 }), half);
    // An old 5-field record reads with no bets.
    ls.set('irc_ident_meta', 'yyyyyyyyyy2|2026-10-01|n|2026-12-01|3');
    m = await meta.loadIdentMeta('yyyyyyyyyy2');
    assert.equal(m.bets, ''); assert.equal(m.days, 3);
    assert.equal(await assignmentOf('x', null, { id: 'safe_space_1' }), null, 'undated: never drawn');
    n++;
}

// ---- rules ----
check('crude list', () => {
    const c = compileCrude(['suce*', 'gros seins', 'bite']);
    assert.equal(c.test('tu me suces ?'), true);
    assert.equal(c.test('SUCER'), true);
    assert.equal(c.test('Gros   Seins'), true);
    assert.equal(c.test('\x02bîte\x02'), true);
    assert.equal(c.test("j'te suce"), true);
    assert.equal(c.test('bonjour, ça va ?'), false);
    assert.equal(c.test('habite à Lyon'), false, 'whole words only');
    assert.equal(c.test('une bitecoin'), false);
    assert.equal(compileCrude([]).test('bite'), false);
    assert.equal(compileCrude(['a.b']).test('axb'), false, 'escaped');
});
const urlRegex = /(([A-Za-z][A-Za-z0-9-]*:\/\/)|(www\.))([\w.-]+\.[a-zA-Z]{2,63}|localhost)(:[0-9]+)?(\/[\w!:.?$'()[\]*,;~+=&%@!\-/]*)?(#.*)?/i;
check('links', () => {
    assert.equal(hasLink('regarde https://gateway.europnet.org/files/abc.jpg', urlRegex), true);
    assert.equal(hasLink('www.site.fr', urlRegex), true);
    assert.equal(hasLink('site.fr sans protocole', urlRegex), false, 'not a link for Kiwi either');
    assert.equal(hasLink('rien', urlRegex), false);
});
check('opening', () => {
    const msgs = (t, m) => [...Array(t)].map(() => ({ type: 'privmsg', nick: 'him' })).concat([...Array(m)].map(() => ({ type: 'privmsg', nick: 'me' })));
    const th = (x) => x.nick === 'him'; const mi = (x) => x.nick === 'me';
    assert.equal(inOpening(msgs(3, 2), th, mi), true);
    assert.equal(inOpening(msgs(3, 3), th, mi), false);
    assert.equal(inOpening(msgs(5, 0), th, mi), true);
    assert.equal(inOpening([...msgs(3, 3).map((x) => ({ ...x, type: 'notice' }))], th, mi), true);
});

// ---- lot 4: synchronous record, settings, server modes, refusals ----
{
    const id = 'syncsync001';
    await meta.storeIdentMeta(id, { born: '2027-01-12', bets: 'safe_space_1:temoin' });
    const m = meta.readIdentMetaNow(id);
    assert.equal(m.born, '2027-01-12'); assert.equal(parseBets(m.bets).safe_space_1, 'temoin');
    assert.equal(meta.readIdentMetaNow('otherother1'), null, 'another ident: not ours');
    ls.delete('irc_ident_meta');
    assert.equal(meta.readIdentMetaNow(id).born, '2027-01-12', 'cookie tier answers at once');
    const half = assignmentOf('freshfresh1', { born: '2027-01-12', bets: '' }, { id: 'safe_space_1', split: 0.5 });
    assert.ok(half === 'test' || half === 'temoin', 'drawn synchronously');
    n++;
}
const settings = await import(SRC + '/safespace/settings.js');
const { wantedModes, modeChange, refusalOf } = await import(SRC + '/safespace/serverModes.js');
check('settings: chosen wins, the rest follows the preset', () => {
    const st = new Map();
    settings.useStore({ get: (k) => st.get(k), set: (k, v) => st.set(k, v) });
    assert.equal(settings.get('salons', 'habituee'), true);
    assert.equal(settings.get('salons', null), false, 'no preset: nothing on');
    assert.equal(settings.get('sexuel', 'test'), 'sauf_salon_sexe');
    assert.equal(settings.get('enreg', 'test'), false);
    settings.choose('liens', false);
    assert.equal(settings.get('liens', 'habituee'), false, 'a later preset never touches a choice');
    assert.equal(settings.isChosen('liens'), true); assert.equal(settings.isChosen('salons'), false);
    settings.choose('nope', true); assert.equal(st.has('nope'), false);
});
check('server modes', () => {
    const g = (o) => (k) => !!o[k];
    assert.equal(wantedModes(g({ salons: true }), false), 'c');
    assert.equal(wantedModes(g({ salons: true, enreg: true, hide: true }), true), 'cRI');
    assert.equal(wantedModes(g({ hide: true }), false), '', '+I for women only');
    assert.equal(modeChange('', 'cR'), '+cR');
    assert.equal(modeChange('cR', 'c'), '-R');
    assert.equal(modeChange('c', 'cI'), '+I');
    assert.equal(modeChange('cR', 'cR'), '');
    assert.equal(modeChange('c', ''), '-c');
});
check('refusal numerics', () => {
    const isChan = (n) => n[0] === '#';
    const c = refusalOf('531', ['Kevin', 'Lea', 'You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.'], isChan);
    assert.deepEqual(c, { target: 'Lea', mode: 'c' });
    const r = refusalOf('477', ['Kevin', 'Lea', 'You need to be identified to a registered account to message this user'], isChan);
    assert.deepEqual(r, { target: 'Lea', mode: 'R' });
    assert.equal(refusalOf('477', ['Kevin', '#salon', 'Cannot join channel (+R)'], isChan), null, 'a channel');
    assert.equal(refusalOf('531', ['Kevin', 'Lea', 'You cannot send invites to this user whilst they have the +c (deaf_commonchan) mode set.'], isChan), null, 'an invite (v4)');
    assert.equal(refusalOf('531', ['Kevin', 'Lea', 'You cannot send messages to this user (+g)'], isChan), null, 'another mode');
    assert.equal(refusalOf('531', ['Kevin', 'Lea'], isChan), null);
});

console.log(`OK — ${n} checks`);
