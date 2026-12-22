import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;

const { verdict, compileCrude, createGate, createCounters } = await import(SRC + '/rules/index.js');
const { personFilters, needsProfile, genreOf, ageOf, universeOfChannels } = await import(SRC + '/rules/verdict.js');
const { withTime } = await import(SRC + '/rules/gate.js');
const { fromWhois } = await import(SRC + '/rules/whois.js');

let n = 0;
async function check(name, fn) {
    try { await fn(); n++; } catch (e) { console.error('FAIL', name); throw e; }
}

const ALL = { femmes: true, hommes: true, autres: true };
const crude = compileCrude(['suce*', 'pv sexe', 'bite']);
const base = { genres: ALL, age: null, univers: false, universEnreg: false, mots: null, sexuel: null, minor: false };
const f = (o) => Object.assign({}, base, o);
const s = (o) => Object.assign({ gender: 'hommes', age: 30, universe: 'autre', registered: false, operator: false }, o);

// ---- verdict: one case per filter, then missing information (spec §3.1) ----
await check('genre', () => {
    assert.equal(verdict(f({ genres: { femmes: true, hommes: false, autres: true } }), s(), 'salut'), 'ecarte:genre');
    assert.equal(verdict(f({ genres: { femmes: true, hommes: false, autres: true } }), s({ gender: 'femmes' }), 'salut'), 'passe');
});
await check('genre absent counts as Autres', () => {
    assert.equal(genreOf(null), 'autres');
    assert.equal(genreOf('_other'), 'autres');
    assert.equal(verdict(f({ genres: { femmes: true, hommes: true, autres: false } }), s({ gender: genreOf(undefined) }), 'x'), 'ecarte:genre');
    assert.equal(verdict(f(), s({ gender: 'autres' }), 'x'), 'passe', 'filter off: missing info ignored');
});
await check('age, bounds included, missing age passes', () => {
    let g = f({ age: [25, 40] });
    assert.equal(verdict(g, s({ age: 24 }), 'x'), 'ecarte:age');
    assert.equal(verdict(g, s({ age: 25 }), 'x'), 'passe');
    assert.equal(verdict(g, s({ age: 40 }), 'x'), 'passe');
    assert.equal(verdict(g, s({ age: 41 }), 'x'), 'ecarte:age');
    assert.equal(verdict(g, s({ age: null }), 'x'), 'passe');
    assert.equal(ageOf(''), null); assert.equal(ageOf('34'), 34);
});
await check('univers: adult channel now, unreadable passes, registered exception', () => {
    let g = f({ univers: true });
    assert.equal(verdict(g, s({ universe: 'sexe' }), 'x'), 'ecarte:univers');
    assert.equal(verdict(g, s({ universe: 'autre' }), 'x'), 'passe', 'left its adult channels: passes');
    assert.equal(verdict(g, s({ universe: null }), 'x'), 'passe', 'hidden channels');
    assert.equal(verdict(f({ univers: true, universEnreg: true }), s({ universe: 'sexe', registered: true }), 'x'), 'passe');
    const hot = (c) => c === '#sexe';
    assert.equal(universeOfChannels(['#lyon', '#sexe'], hot), 'sexe');
    assert.equal(universeOfChannels(['#lyon'], hot), 'autre');
    assert.equal(universeOfChannels(null, hot), null);
});
await check('mots, then sexuel, on the opening text only', () => {
    let words = compileCrude(['banane']);
    assert.equal(verdict(f({ mots: words }), s(), 'une Banane ?'), 'ecarte:mots');
    assert.equal(verdict(f({ mots: words, sexuel: crude }), s(), 'banane bite'), 'ecarte:mots', 'order');
    assert.equal(verdict(f({ sexuel: crude }), s(), 'tu suces ?'), 'ecarte:sexuel');
    assert.equal(verdict(f({ sexuel: crude }), s(), 'habite à Lyon'), 'passe', 'inside another word');
    assert.equal(verdict(f({ sexuel: null }), s(), 'bite'), 'passe', 'filter off right now');
    assert.equal(verdict(f({ sexuel: crude }), null, 'bite'), 'ecarte:sexuel', 'no profile needed');
    assert.equal(verdict(f({ sexuel: crude }), s(), null), 'passe', 'an invitation has no text');
});
await check('operator always passes', () => {
    assert.equal(verdict(f({ sexuel: crude, univers: true }), s({ operator: true, universe: 'sexe' }), 'bite'), 'passe');
});
await check('minor: adult or no age may not open; univers forced; text first', () => {
    let m = f({ minor: true, sexuel: crude });
    assert.equal(verdict(m, s({ age: 30 }), 'salut'), 'ecarte:mineur');
    assert.equal(verdict(m, s({ age: null }), 'salut'), 'ecarte:mineur', 'missing age never passes for a minor');
    assert.equal(verdict(m, s({ age: 16 }), 'salut'), 'passe');
    assert.equal(verdict(m, s({ age: 16, universe: 'sexe' }), 'salut'), 'ecarte:univers');
    assert.equal(verdict(f({ minor: true, universEnreg: true }), s({ age: 16, universe: 'sexe', registered: true }), 'x'), 'ecarte:univers', 'no exception for minors');
    assert.ok(personFilters(m).univers && !personFilters(f({ minor: true, age: [20, 30] })).age);
});
await check('needsProfile', () => {
    assert.equal(needsProfile(f({ sexuel: crude })), false);
    assert.equal(needsProfile(f({ genres: { femmes: false, hommes: true, autres: true } })), true);
    assert.equal(needsProfile(f({ minor: true })), true);
});

// ---- counters ----
await check('counters: distinct senders, per day, persisted', () => {
    let saved = null;
    const store = { read: () => saved, write: (v) => { saved = JSON.parse(JSON.stringify(v)); } };
    let day = new Date(2026, 11, 19, 23, 0);
    let c = createCounters(store, () => day);
    assert.equal(c.count('sexuel', 'Kevin'), true);
    assert.equal(c.count('sexuel', 'kevin'), false, 'same sender counts once');
    c.count('genre', 'Kevin'); c.count('sexuel', 'Marc');
    assert.deepEqual(c.counts(), { sexuel: 2, genre: 1 });
    assert.ok(!JSON.stringify(saved).includes('evin'), 'no nick stored');
    assert.deepEqual(createCounters(store, () => day).counts(), { sexuel: 2, genre: 1 }, 'reload');
    day = new Date(2026, 11, 20, 0, 1);
    assert.deepEqual(c.counts(), {}, 'midnight');
});

// ---- whois profile, time tag ----
await check('whois profile', () => {
    let p = fromWhois({ real_name: '30 H Lyon', account: '', channels: '@#lyon +#Sexe #a', operator: '' });
    assert.deepEqual(p.channels, ['#lyon', '#Sexe', '#a']);
    assert.equal(p.registered, false); assert.equal(p.operator, false);
    assert.equal(fromWhois({ channels: '' }).channels, null);
    assert.equal(fromWhois({ account: 'kev' }).registered, true);
});
await check('time tag kept or added', () => {
    assert.equal(withTime('@time=X :a PRIVMSG b :c', 0), '@time=X :a PRIVMSG b :c');
    assert.equal(withTime('@msgid=1 :a PRIVMSG b :c', 0), '@time=1970-01-01T00:00:00.000Z;msgid=1 :a PRIVMSG b :c');
    assert.equal(withTime(':a PRIVMSG b :c', 0), '@time=1970-01-01T00:00:00.000Z :a PRIVMSG b :c');
});

// ---- the gate's engine, with a fake Kiwi ----
// The profile carries plugin-asl's reading (asl) as the state has it; written here as a realname.
function withAsl(p) {
    if (!p) return p;
    const [a, g] = String(p.realname || '').split(' ');
    return Object.assign({ asl: p.realname ? { a, s: g === 'F' ? '_female' : g === 'H' ? '_male' : '_other' } : null }, p);
}
function harness(settingsOver, profileOf, drops) {
    const out = { released: [], ecarte: [], forgot: [], blocked: [], dropped: [] };
    let settings = Object.assign({ genres: ALL, age: null, univers: false, universEnreg: false, mots: [], motsAction: 'masquer', sexuelOn: true, minor: false }, settingsOver);
    const kiwi = {
        state: {
            pluginASL: { hotChannels: new Set(['sexe']) },
            setting: (k) => (k === 'buffers.block_pms_exempt' ? ['NickServ'] : undefined),
            getUser: () => null,
            addUser: (net, u) => u,
        },
        emit: (name, p) => out.blocked.push(p.user.nick),
    };
    let saved = null;
    const gate = createGate({
        settings: () => settings,
        crudeList: ['suce*', 'bite'],
        exempt: ['gamemaster'],
        kiwi,
        profile: (net, nick, needs) => { out.asked = (out.asked || 0) + 1; out.needs = needs; return Promise.resolve(profileOf ? withAsl(profileOf(nick)) : null); },
        isExemptHost: (h) => h === 'staff.example',
        release: (net, info) => out.released.push(info.line),
        pvEcarte: (filtre, nick) => out.ecarte.push(filtre + ':' + nick),
        forget: (filtre) => out.forgot.push(filtre),
        dropBuffer: drops ? (net, nick) => out.dropped.push(nick) : undefined,
        timeoutMs: 60,
        urlRegex: /^(?:https?:\/\/|www\.)\S+$/i,
        sharesChannel: (net, nick, channel) => channel.toLowerCase() === '#accueil',
        counters: createCounters({ read: () => saved, write: (v) => { saved = v; } }),
    });
    const net = { id: 1, ignored_list: ['Bloque'], isNickExemptFromPmBlocks: (n) => (n === 'OpSalon' ? true : null) };
    const ev = (nick, text, extra) => Object.assign({ nick, ident: '~zid' + nick.slice(0, 7).padEnd(7, 'x'), hostname: 'h.example', params: ['Moi', text], tags: {}, raw: ':' + nick + ' PRIVMSG Moi :' + text }, extra);
    return { gate, net, ev, out, set: (o) => Object.assign(settings, o) };
}
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
function harnessDrop(settingsOver, profileOf) {
    return harness(settingsOver, profileOf, true);
}

await check('gate: a clean opening passes without any request', async() => {
    const h = harness();
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'salut'), h.net), false);
    assert.equal(h.out.asked, undefined);
});
await check('gate: crude opening held, operator check, then dropped and counted once', async() => {
    const h = harness({}, () => ({ realname: '30 H', operator: false, registered: false, channels: null }));
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'tu suces ?'), h.net), true);
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'alors ?'), h.net), true, 'held with the first');
    assert.equal(h.gate.line('TAGMSG', h.ev('Kevin', null, { params: ['Moi'] }), h.net), true, 'keystroke dropped while held');
    await tick();
    assert.deepEqual(h.out.ecarte, ['sexuel:Kevin']);
    assert.equal(h.out.released.length, 0);
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'bonjour'), h.net), true, 'kept out for the session');
    assert.deepEqual(h.gate.counts(), { sexuel: 1 });
    assert.equal(h.out.ecarte.length, 1);
});
await check('gate: a /nick with the same irception ident stays out', async() => {
    const h = harness({}, () => ({ realname: '30 H', operator: false, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Kevin', 'bite', { ident: '~zabcdefghij' }), h.net);
    await tick();
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kev2', 'coucou', { ident: '~zabcdefghij' }), h.net), true);
    assert.equal(h.gate.line('PRIVMSG', h.ev('Autre', 'coucou', { ident: '~webchat' }), h.net), false, 'short idents are not used');
});
await check('gate: a registered sender kept out stays out under another nick and ident (account)', async() => {
    const h = harness({ genres: { femmes: true, hommes: false, autres: true } }, (nick) => ({ realname: '30 H', operator: false, registered: true, account: 'KevAcc', channels: null }));
    h.gate.line('PRIVMSG', h.ev('Kevin', 'salut'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, ['genre:Kevin']);
    // account tag on the message: dropped at once, no request
    const asked = h.out.asked;
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kev2', 'coucou', { ident: '~webchat', tags: { account: 'kevacc' } }), h.net), true);
    assert.equal(h.out.asked, asked, 'no request when the tag says it');
    // no tag: the profile tells the account, dropped without a new count
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kev3', 'coucou', { ident: '~webchat' }), h.net), true);
    await tick();
    assert.equal(h.out.released.length, 0);
    assert.deepEqual(h.out.ecarte, ['genre:Kevin'], 'counted once');
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kev3', 're'), h.net), true, 'the new nick is remembered too');
    // a logged-out sender ('*') is not matched on account
    const h2 = harness({ genres: { femmes: true, hommes: false, autres: true } }, () => ({ realname: '30 F', operator: false, registered: false, account: '', channels: null }));
    assert.equal(h2.gate.line('PRIVMSG', h2.ev('Julie', 'salut', { tags: { account: '*' } }), h2.net), true);
    await tick();
    assert.equal(h2.out.released.length, 1);
});
await check('gate: operator found by the profile passes, lines put back in order', async() => {
    const h = harness({}, () => ({ realname: '', operator: true, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Oper', 'bite 1', { raw: '@time=T1 :Oper PRIVMSG Moi :bite 1' }), h.net);
    h.gate.line('PRIVMSG', h.ev('Oper', 'deux', { raw: '@time=T2 :Oper PRIVMSG Moi :deux' }), h.net);
    await tick();
    assert.deepEqual(h.out.released, ['@time=T1 :Oper PRIVMSG Moi :bite 1', '@time=T2 :Oper PRIVMSG Moi :deux']);
});
await check('gate: unanswered profile passes after the timeout', async() => {
    const h = harness({ genres: { femmes: true, hommes: false, autres: true } }, null);
    // profile resolves null: a failure to read
    h.gate.line('PRIVMSG', h.ev('Lent', 'salut'), h.net);
    await tick(5);
    assert.equal(h.out.released.length, 1);
    assert.equal(h.out.ecarte.length, 0);
});
await check('gate: exemptions pass untouched (blocked, services, bots, hosts, ops, CTCP)', async() => {
    const h = harness({ genres: { femmes: true, hommes: false, autres: true } });
    for (const e of [h.ev('Bloque', 'x'), h.ev('NickServ', 'x'), h.ev('gameMaster', 'x'), h.ev('Robot', 'x', { tags: { 'inspircd.org/bot': '' } }),
        h.ev('Staff', 'x', { hostname: 'staff.example' }), h.ev('OpSalon', 'x'), h.ev('Kevin', '\x01VERSION\x01'), h.ev('irc.server.net', 'x')]) {
        assert.equal(h.gate.line('PRIVMSG', e, h.net), false, e.nick);
    }
    assert.equal(h.out.asked, undefined);
});
await check('gate: universe filter asks the channels; game invitation judged on the person', async() => {
    const h = harness({ univers: true }, (nick) => ({ realname: '30 H', operator: false, registered: false, channels: nick === 'Chaud' ? ['#sexe'] : ['#lyon'] }));
    h.gate.line('TAGMSG', h.ev('Chaud', null, { params: ['Moi'], tags: { '+kiwiirc.com/ttt': '{"t":"invite"}' } }), h.net);
    await tick();
    assert.equal(h.out.needs.channels, true);
    assert.deepEqual(h.out.ecarte, ['univers:Chaud']);
    h.gate.line('PRIVMSG', h.ev('Tiede', 'bite'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, ['univers:Chaud', 'sexuel:Tiede']);
});
await check('gate: the crude filter follows her channels; kept-out senders judged again', async() => {
    const h = harness({}, () => ({ realname: '30 H', operator: false, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Kevin', 'bite'), h.net);
    await tick();
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'bite'), h.net), true);
    h.set({ sexuelOn: false }); // she opens an adult channel
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'bite encore'), h.net), false, 'judged again: passes, no question');
    assert.deepEqual(h.out.forgot, ['sexuel']);
    h.set({ sexuelOn: true }); // leaves her last one
    assert.equal(h.gate.line('PRIVMSG', h.ev('Marc', 'bite'), h.net), true, 'kept out again');
});
await check('gate: a setting change judges everyone again', async() => {
    const h = harness({ genres: { femmes: true, hommes: false, autres: true } }, () => ({ realname: '30 H', operator: false, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Kevin', 'salut'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, ['genre:Kevin']);
    h.set({ genres: ALL }); h.gate.reset();
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'salut'), h.net), false);
    assert.deepEqual(h.out.forgot, [null]);
});
await check('gate: masked words with "bloquer" block silently', async() => {
    const h = harness({ mots: ['banane'], motsAction: 'bloquer' }, () => ({ realname: '30 H', operator: false, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Kevin', 'une banane'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, ['mots:Kevin']);
    assert.deepEqual(h.out.blocked, ['Kevin']);
});
await check('gate: queued lines before the chunk', async() => {
    const h = harness({}, () => ({ realname: '30 H', operator: false, channels: null }));
    h.gate.queued('PRIVMSG', h.ev('Kevin', 'salut'), h.net, ':Kevin PRIVMSG Moi :salut', 0);
    assert.deepEqual(h.out.released, [':Kevin PRIVMSG Moi :salut'], 'clean: put back');
    h.gate.queued('PRIVMSG', h.ev('Marc', 'bite'), h.net, ':Marc PRIVMSG Moi :bite', 0);
    await tick();
    assert.deepEqual(h.out.ecarte, ['sexuel:Marc']);
});
await check('gate: minor — an adult opener is kept out', async() => {
    const h = harness({ minor: true, sexuelOn: false }, (nick) => ({ realname: nick === 'Ado' ? '16 H' : '30 H', operator: false, channels: ['#lyon'] }));
    h.gate.line('PRIVMSG', h.ev('Adulte', 'salut'), h.net);
    h.gate.line('PRIVMSG', h.ev('Ado', 'salut'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, ['mineur:Adulte']);
    assert.equal(h.out.released.length, 1);
    h.gate.line('PRIVMSG', h.ev('Ado2', 'bite'), h.net);
    await tick();
    assert.ok(h.out.ecarte.includes('sexuel:Ado2'), 'crude filter on for a minor, even in an adult channel');
});

// ---- a conversation a bouncer kept while she was away (PRD 032-01 REQ-029) ----
function hist(nick, text, extra) {
    return Object.assign({ command: 'PRIVMSG', nick, ident: '~zid' + nick.slice(0, 7).padEnd(7, 'x'), hostname: 'h.example', params: ['Moi', text], tags: { time: 'T' }, raw: '@time=T :' + nick + ' PRIVMSG Moi :' + text }, extra);
}
await check('history: a crude opening with nothing from her is kept out, counted, deleted on the bouncer', async() => {
    const h2 = harnessDrop({}, () => ({ realname: '30 H', operator: false, channels: null }));
    const r = await h2.gate.history(h2.net, 'Kevin', [hist('Kevin', 'tu suces ?'), hist('Kevin', 'alors')], 50);
    assert.equal(r, 'ecarte:sexuel');
    assert.deepEqual(h2.out.ecarte, ['sexuel:Kevin']);
    assert.deepEqual(h2.out.dropped, ['Kevin']);
    assert.equal(h2.out.released.length, 0, 'history lines are never put back');
    assert.equal(h2.gate.line('PRIVMSG', h2.ev('Kevin', 'coucou'), h2.net), true, 'kept out live afterwards');
    assert.deepEqual(h2.out.dropped, ['Kevin', 'Kevin'], 'each new line deletes it again');
});
await check('history: a line from her, or a history that does not reach the start: not judged', async() => {
    const h = harnessDrop({}, () => ({ realname: '30 H', operator: false, channels: null }));
    assert.equal(await h.gate.history(h.net, 'Kevin', [hist('Kevin', 'bite'), hist('Moi', 'non')], 50), 'passe');
    assert.equal(await h.gate.history(h.net, 'Kevin', [hist('Kevin', 'bite'), hist('AncienPseudo', 'non')], 50), 'passe', 'her old nick');
    assert.equal(await h.gate.history(h.net, 'Kevin', Array.from({ length: 50 }, () => hist('Kevin', 'bite')), 50), 'passe');
    assert.equal(await h.gate.history(h.net, 'Kevin', null, 50), 'passe', 'unreadable');
    assert.equal(await h.gate.history(h.net, 'kevin', [hist('Kevin', 'salut')], 50), 'passe', 'clean, case-insensitive name');
    assert.equal(h.out.asked, undefined, 'no profile asked when nothing needs it');
    assert.deepEqual(h.out.dropped, []);
});
await check('history: judged on the first line that says something; a gone sender is judged on the text', async() => {
    const h = harnessDrop({}, () => null);
    const ctcp = hist('Kevin', '\x01VERSION\x01');
    assert.equal(await h.gate.history(h.net, 'Kevin', [ctcp, hist('Kevin', 'bite')], 50), 'ecarte:sexuel', 'no profile: text alone');
    const g = harnessDrop({ genres: { femmes: true, hommes: false, autres: true } }, () => null);
    assert.equal(await g.gate.history(g.net, 'Paul', [hist('Paul', 'salut')], 50), 'passe', 'a filter on the person passes without a profile');
    // live, an unread profile still passes (lot 5 rule unchanged)
    const l = harnessDrop({ genres: { femmes: true, hommes: false, autres: true } }, () => null);
    l.gate.line('PRIVMSG', l.ev('Lent', 'bite'), l.net);
    await tick(5);
    assert.equal(l.out.released.length, 1);
});
await check('history: a sender held live and found in the history gets one verdict', async() => {
    const h = harnessDrop({ genres: { femmes: true, hommes: false, autres: true } }, () => ({ realname: '30 H', operator: false, channels: null }));
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'salut'), h.net), true);
    const r = await h.gate.history(h.net, 'Kevin', [hist('Kevin', 'salut')], 50);
    assert.equal(r, 'ecarte:genre');
    assert.equal(h.out.asked, 1, 'one profile');
    assert.deepEqual(h.out.ecarte, ['genre:Kevin'], 'counted once');
    const p = harnessDrop({}, () => ({ realname: '', operator: true, channels: null }));
    p.set({ genres: { femmes: true, hommes: false, autres: true } });
    p.gate.line('PRIVMSG', p.ev('Oper', 'salut'), p.net);
    assert.equal(await p.gate.history(p.net, 'Oper', [hist('Oper', 'salut')], 50), 'passe');
    assert.equal(p.out.released.length, 1, 'only the live line is put back');
});

// ---- PRD 032-02: an opening with a link, a photo or a channel not shared ----
const { channelsIn, opensWithLink } = await import(SRC + '/rules/links.js');
await check('links: channels named as Kiwi would link them', () => {
    assert.deepEqual(channelsIn('viens sur #autre, ou @#lyon.'), ['#autre', '#lyon']);
    assert.deepEqual(channelsIn('#'), []);
    assert.deepEqual(channelsIn('salut'), []);
    const url = /^(?:https?:\/\/|www\.)\S+$/i;
    const shares = (c) => c === '#accueil';
    assert.equal(opensWithLink('regarde https://x.example/a.jpg', url, shares), true);
    assert.equal(opensWithLink('je t\'ai vue sur #accueil', url, shares), false, 'shared channel');
    assert.equal(opensWithLink('viens sur #autre', url, shares), true, 'channel not shared');
    assert.equal(opensWithLink('salut ça va', url, shares), false);
});
await check('links: verdict order, after mots and sexuel', () => {
    const liens = { test: (t) => /https?:/.test(t) };
    assert.equal(verdict(f({ liens }), s(), 'https://x'), 'ecarte:liens');
    assert.equal(verdict(f({ liens, sexuel: crude }), s(), 'bite https://x'), 'ecarte:sexuel', 'crude counts first');
    assert.equal(verdict(f({ liens }), s({ operator: true }), 'https://x'), 'passe', 'operator');
    assert.equal(verdict(f({ liens: null }), s(), 'https://x'), 'passe', 'filter off');
});
await check('gate: an opening with a link is held, checked, dropped and counted', async() => {
    const h = harness({ liens: true }, () => ({ realname: '30 H', operator: false, channels: null }));
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'https://gateway.example/files/x.jpg'), h.net), true);
    await tick();
    assert.deepEqual(h.out.ecarte, ['liens:Kevin']);
    assert.deepEqual(h.gate.counts(), { liens: 1 });
    assert.equal(h.out.released.length, 0);
});
await check('gate: a shared channel passes, another channel is dropped', async() => {
    const h = harness({ liens: true }, () => ({ realname: '30 H', operator: false, channels: null }));
    assert.equal(h.gate.line('PRIVMSG', h.ev('Kevin', 'je t\'ai vue sur #accueil'), h.net), false);
    assert.equal(h.gate.line('PRIVMSG', h.ev('Spammer', 'viens sur #promo'), h.net), true);
    await tick();
    assert.deepEqual(h.out.ecarte, ['liens:Spammer']);
});
await check('gate: links filter off passes; a minor has it whatever her setting', async() => {
    const off = harness({ liens: false });
    assert.equal(off.gate.line('PRIVMSG', off.ev('Kevin', 'https://x.example'), off.net), false);
    const minor = harness({ liens: false, minor: true, sexuelOn: true }, () => ({ realname: '16 H', operator: false, channels: null }));
    minor.gate.line('PRIVMSG', minor.ev('Kevin', 'https://x.example'), minor.net);
    await tick();
    assert.deepEqual(minor.out.ecarte, ['liens:Kevin']);
});
await check('gate: an operator opening with a link passes', async() => {
    const h = harness({ liens: true }, () => ({ realname: '30 H', operator: true, channels: null }));
    h.gate.line('PRIVMSG', h.ev('Oper', 'https://x.example'), h.net);
    await tick();
    assert.deepEqual(h.out.ecarte, []);
    assert.equal(h.out.released.length, 1);
});
await check('gate: the masks still get the text filters without a links filter', () => {
    const h = harness({ liens: true });
    assert.equal(h.gate.filters().liens, null);
});

console.log('OK — ' + n + ' checks');
