import './env.mjs';
import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;

// PRD 032-04: the profile is read from Kiwi's state as it is now; a WHO only for a stranger
// the state does not know and who shares no channel with her.
const { senderProfile, confirmOperator, useWhois } = await import(SRC + '/profile.js');
const { createGate, createCounters } = await import(SRC + '/rules/index.js');

let n = 0;
async function check(name, fn) {
    try { await fn(); n++; } catch (e) { console.error('FAIL', name); throw e; }
}

// A user as Kiwi holds it: plugin-asl sets `asl` once it has read the realname (JOIN, WHO, WHOIS).
function user(nick, o = {}) {
    const u = { nick, realname: o.realname || '', account: o.account || '', hasWhoFlags: !!o.hasWhoFlags, operator: false };
    u.whoFlags = Object.assign({ bot: null, operator: null, registered: null, secure: null }, o.flags);
    if ('asl' in o) u.asl = o.asl;
    return u;
}

const users = new Map();
kiwi.state.getUser = (netId, nick) => users.get(nick.toLowerCase()) || null;

function channel(name, nicks) {
    const set = new Set(nicks.map((x) => x.toLowerCase()));
    return { name, joined: true, users: Object.fromEntries(nicks.map((x) => [x, {}])), isChannel: () => true, hasNick: (x) => set.has(x.toLowerCase()) };
}

function network(chans, onWho) {
    const sent = [];
    return {
        id: 1,
        sent,
        buffers: chans,
        ircClient: {
            caseCompare: (a, b) => a.toLowerCase() === b.toLowerCase(),
            who: (target, done) => { sent.push('WHO ' + target); if (onWho) onWho(target, done); },
        },
    };
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

await check('joined a shared channel after her: read from the state at once, no request', async() => {
    users.set('ahmed', user('Ahmed', { realname: '20 H France', account: 'ahmed', asl: { a: '20', s: '_male', l: 'France' } }));
    const net = network([channel('#BDSM', ['Moi', 'Ahmed'])]);
    const p = await senderProfile(net, 'Ahmed', {});
    assert.deepEqual(p.asl, { a: '20', s: '_male', l: 'France' });
    assert.equal(p.registered, true);
    assert.equal(p.operator, null, 'a JOIN does not say whether he is an operator');
    assert.deepEqual(net.sent, []);
});

await check('logged out at JOIN: registered false from the flag set at the source', async() => {
    users.set('kev', user('Kev', { asl: { a: '30', s: '_male', l: '' }, flags: { registered: false } }));
    const p = await senderProfile(network([channel('#lyon', ['Moi', 'Kev'])]), 'Kev', {});
    assert.equal(p.registered, false);
});

await check('known with an unreadable realname: asl null, still read at once', async() => {
    users.set('anon', user('Anon', { realname: 'coucou', asl: null }));
    const net = network([channel('#lyon', ['Moi', 'Anon'])]);
    const p = await senderProfile(net, 'Anon', {});
    assert.equal(p.asl, null);
    assert.deepEqual(net.sent, []);
});

await check('her own burst: shared but not read yet, awaited until plugin-asl reads it', async() => {
    users.set('lea', user('Lea'));
    const net = network([channel('#lyon', ['Moi', 'Lea'])]);
    const pending = senderProfile(net, 'Lea', {});
    await tick(300);
    users.get('lea').asl = { a: '40', s: '_female', l: '' };
    users.get('lea').hasWhoFlags = true;
    const p = await pending;
    assert.equal(p.asl.a, '40');
    assert.deepEqual(net.sent, []);
});

await check('not in the state, no shared channel: one WHO fills it, then the state is read', async() => {
    const net = network([channel('#lyon', ['Moi'])], (target, done) => {
        // Kiwi and plugin.js handle the answer before its callback.
        users.set('ircop', user('IrcOp', { asl: { a: '50', s: '_male', l: '' }, hasWhoFlags: true, flags: { operator: true } }));
        setTimeout(() => done({ users: [{ nick: 'IrcOp' }] }), 5);
    });
    const p = await senderProfile(net, 'IrcOp', {});
    assert.deepEqual(net.sent, ['WHO IrcOp']);
    assert.equal(p.operator, true);
    assert.equal(p.asl.a, '50');
});

await check('WHO without him (gone): unreadable', async() => {
    const net = network([channel('#lyon', ['Moi'])], (target, done) => setTimeout(() => done({ users: [] }), 5));
    assert.equal(await senderProfile(net, 'Parti', {}), null);
});

await check('universe needed, no adult channel shared: WHOIS, age and gender from the state', async() => {
    useWhois((net, nick) => {
        users.set('voyageur', user('Voyageur', { asl: { a: '25', s: '_male', l: '' } }));
        return Promise.resolve({ realname: '25 H', account: null, registered: null, bot: false, operator: false, channels: ['#sexe'] });
    });
    const net = network([channel('#lyon', ['Moi'])]);
    const p = await senderProfile(net, 'Voyageur', { channels: true, isHot: (c) => c === '#sexe' });
    assert.deepEqual(p.channels, ['#sexe']);
    assert.equal(p.asl.a, '25');
    assert.deepEqual(net.sent, []);
});

await check('universe needed, adult channel shared: the state answers, no WHOIS', async() => {
    let asked = false;
    useWhois(() => { asked = true; return Promise.resolve(null); });
    users.set('chaud', user('Chaud', { asl: { a: '33', s: '_male', l: '' } }));
    const p = await senderProfile(network([channel('#sexe', ['Moi', 'Chaud'])]), 'Chaud', { channels: true, isHot: (c) => c === '#sexe' });
    assert.equal(asked, false);
    assert.deepEqual(p.channels, ['#sexe']);
});

function gateFor(net) {
    const out = { released: [], ecarte: [] };
    let saved = null;
    const gate = createGate({
        settings: () => ({ genres: { femmes: true, hommes: true, autres: true }, age: [35, 50], univers: false, universEnreg: false, mots: [], motsAction: 'masquer', sexuelOn: false, minor: false }),
        crudeList: [],
        exempt: [],
        kiwi: { state: { pluginASL: { hotChannels: new Set() }, setting: () => undefined } },
        profile: senderProfile,
        confirmOperator,
        isExemptHost: () => false,
        release: (n2, info) => out.released.push(info.line),
        pvEcarte: (filtre, nick) => out.ecarte.push(filtre + ':' + nick),
        forget: () => {},
        timeoutMs: 5000,
        urlRegex: /^https?:\/\/\S+$/i,
        sharesChannel: () => false,
        counters: createCounters({ read: () => saved, write: (v) => { saved = v; } }),
    });
    Object.assign(net, { ignored_list: [], isNickExemptFromPmBlocks: () => null });
    const ev = (nick) => ({ nick, ident: '~' + nick.toLowerCase(), hostname: 'h.example', params: ['Moi', 'salut'], tags: {}, raw: ':' + nick + ' PRIVMSG Moi :salut' });
    return { gate, out, ev };
}

// The WHO answer as Kiwi and plugin.js put it in the state, before the callback.
function whoSays(operator) {
    return (target, done) => {
        const u = users.get(target.toLowerCase());
        u.hasWhoFlags = true;
        u.whoFlags.operator = operator;
        setTimeout(() => done({ users: [{ nick: target }] }), 5);
    };
}

await check('the case of 23/12: 20 years old, joined after her, 35-50 range: kept out after one WHO', async() => {
    users.set('ahmed2', user('Ahmed2', { account: 'ahmed2', asl: { a: '20', s: '_male', l: 'France' } }));
    const net = network([channel('#BDSM', ['Moi', 'Ahmed2'])], whoSays(false));
    const g = gateFor(net);
    assert.equal(g.gate.line('PRIVMSG', g.ev('Ahmed2'), net), true);
    await tick(30);
    assert.deepEqual(g.out.ecarte, ['age:Ahmed2']);
    assert.deepEqual(g.out.released, []);
    assert.deepEqual(net.sent, ['WHO Ahmed2'], 'operator unknown: confirmed before keeping out');
});

await check('an operator who joined after her, out of her range: the WHO lets him through', async() => {
    users.set('lateop', user('LateOp', { asl: { a: '22', s: '_male', l: '' } }));
    const net = network([channel('#lyon', ['Moi', 'LateOp'])], whoSays(true));
    const g = gateFor(net);
    assert.equal(g.gate.line('PRIVMSG', g.ev('LateOp'), net), true);
    await tick(30);
    assert.deepEqual(g.out.ecarte, []);
    assert.equal(g.out.released.length, 1);
});

await check('no WHO when he passes, nor when his operator status is known', async() => {
    users.set('fine', user('Fine', { asl: { a: '40', s: '_male', l: '' } }));
    users.set('known', user('Known', { asl: { a: '20', s: '_male', l: '' }, hasWhoFlags: true, flags: { operator: false } }));
    const net = network([channel('#lyon', ['Moi', 'Fine', 'Known'])], whoSays(true));
    const g = gateFor(net);
    g.gate.line('PRIVMSG', g.ev('Fine'), net);
    g.gate.line('PRIVMSG', g.ev('Known'), net);
    await tick(30);
    assert.equal(g.out.released.length, 1);
    assert.deepEqual(g.out.ecarte, ['age:Known']);
    assert.deepEqual(net.sent, []);
});

await check('operator from a WHOIS already in the state: known', async() => {
    const u = user('Oper', { asl: { a: '20', s: '_male', l: '' } });
    u.hasWhois = true;
    u.whois = { operator: 'is an IRC operator' };
    users.set('oper', u);
    const p = await senderProfile(network([channel('#lyon', ['Moi', 'Oper'])]), 'Oper', {});
    assert.equal(p.operator, true);
});

console.log('safespace-profile: ' + n + ' checks OK');
