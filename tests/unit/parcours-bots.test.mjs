import './env.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const J = await import(new URL('../../src/libs/parcours/journey.js', import.meta.url).href);

test('isBotSender: tag or WHO flag', () => {
    assert.equal(J.isBotSender(null, { bot: '' }), true);
    assert.equal(J.isBotSender(null, { 'inspircd.org/bot': true }), true);
    assert.equal(J.isBotSender({ hasWhoFlags: true, whoFlags: { bot: true } }, {}), true);
    assert.equal(J.isBotSender({ hasWhoFlags: false, whoFlags: { bot: null } }, {}), false);
    assert.equal(J.isBotSender(null, { account: 'x' }), false);
    assert.equal(J.isBotSender(undefined, undefined), false);
});

test('wiring: a bot\'s private message is not tracked, a person\'s is', async() => {
    const sent = [];
    kiwi.on('asl.parcours', (e) => sent.push(e));
    const users = {
        flagbot: { hasWhoFlags: true, whoFlags: { bot: true } },
        dora: { hasWhoFlags: true, whoFlags: { bot: false, registered: true } },
    };
    const whoCalls = [];
    const whoDb = {
        paul: [{ nick: 'Paul', account: 'paul', bot: false }],
        lonebot: [{ nick: 'LoneBot', account: '', bot: true }],
        anne: [{ nick: 'Anne', account: '', bot: false }],
    };
    const net = {
        id: 1,
        nick: 'Me',
        buffers: [{
            name: '#accueil',
            joined: true,
            isChannel: () => true,
            users: { CLAIRE: {}, DORA: {}, ME: {} },
            hasNick: (n) => ['claire', 'dora', 'me'].includes(n.toLowerCase()),
        }],
        ircClient: {
            caseCompare: (a, b) => a.toLowerCase() === b.toLowerCase(),
            network: { cap: { isEnabled: () => false } },
            // As in the app, Kiwi and plugin.js put the answer in the state before the callback.
            who: (nick, cb) => {
                whoCalls.push(nick);
                setTimeout(() => {
                    const found = whoDb[nick.toLowerCase()] || [];
                    found.forEach((u) => {
                        users[u.nick.toLowerCase()] = { account: u.account, asl: null, hasWhoFlags: true, whoFlags: { bot: u.bot, registered: !!u.account } };
                    });
                    cb({ users: found });
                }, 1);
            },
        },
    };
    kiwi.state.getUser = (id, nick) => users[nick.toLowerCase()] || null;
    kiwi.state.getSetting = () => null;
    kiwi.state.networks = [net];
    const q = (name) => ({ name, isChannel: () => false, isQuery: () => true, getNetwork: () => net });
    const msg = (nick, tags) => { const m = { nick, type: 'privmsg', time: Date.now() }; Object.defineProperty(m, 'tags', { value: tags }); return m; };
    J.install();
    kiwi.emit('irc.registered', {}, net);
    await new Promise((resolve) => setTimeout(resolve, 5));
    kiwi.emit('message.new', { message: msg('TagBot', { bot: '' }), buffer: q('TagBot') });
    kiwi.emit('message.new', { message: msg('Me', {}), buffer: q('TagBot') }); // her answer: still a bot
    kiwi.emit('message.new', { message: msg('FlagBot', {}), buffer: q('FlagBot') });
    kiwi.emit('message.new', { message: msg('Paul', {}), buffer: q('Paul') });
    kiwi.emit('message.new', { message: msg('LoneBot', {}), buffer: q('LoneBot') }); // bot known only by WHO
    kiwi.emit('message.new', { message: msg('LoneBot', {}), buffer: q('LoneBot') });
    kiwi.emit('message.new', { message: msg('Anne', {}), buffer: q('Anne') });
    kiwi.emit('message.new', { message: msg('Claire', {}), buffer: q('Claire') }); // shared channel, flags later
    kiwi.emit('message.new', { message: msg('Dora', {}), buffer: q('Dora') }); // shared channel, flags there
    setTimeout(() => { users.claire = { hasWhoFlags: true, whoFlags: { bot: true, registered: false } }; }, 300);
    await new Promise((resolve) => setTimeout(resolve, 700));
    kiwi.emit('buffer.close', { buffer: q('LoneBot') });
    kiwi.emit('buffer.close', { buffer: q('Claire') });
    kiwi.emit('buffer.close', { buffer: q('Anne') });
    await new Promise((resolve) => setTimeout(resolve, 20));
    const pv = sent.filter((e) => e.name === 'pv_inconnu_recu');
    assert.deepEqual(pv.map((e) => [e.props.salon_commun, e.props.expediteur_enregistre]),
        [['non', 'oui'], ['non', 'non'], ['oui', 'oui']], JSON.stringify(sent));
    const issues = sent.filter((e) => e.name === 'pv_issue');
    assert.equal(issues.length, 1, 'only Anne\'s conversation ends in the counts');
    assert.deepEqual(whoCalls, ['Paul', 'LoneBot', 'Anne'], 'WHO only without a shared channel');
});

test('tracker: no answer from WHO, the stranger counts as a person', async() => {
    const sent = [];
    const j = J.createJourney({
        emit: (n, p) => sent.push([n, p]),
        now: () => 0,
        contacts: { isKnown: async() => false, recordExchange: async() => null },
        spokeInSalon: () => false,
        isBlocked: () => false,
    });
    j.registered();
    await j.message({
        kind: 'query',
        key: 'z',
        nick: 'Z',
        self: false,
        time: 0,
        highlight: false,
        expediteurEnregistre: 'inconnu',
        who: async() => null,
    });
    assert.equal(sent[0][0], 'pv_inconnu_recu');
    assert.equal(sent[0][1].expediteur_enregistre, 'inconnu');
});
