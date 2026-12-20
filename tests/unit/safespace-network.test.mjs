// PRD 032-01 REQ-026: the Safe place lives on the configured network alone.
import './env.mjs';
import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;
const N = await import(SRC + '/network.js');

let n = 0;
const check = async(name, fn) => { await fn(); n++; console.log('ok', name); };

function makeNet(id, o = {}) {
    let raws = [];
    let available = new Map(o.bouncerCap ? [['bouncer', '']] : []);
    return {
        id: id,
        name: o.name || 'Network',
        nick: null,
        username: 'abcdefghijk',
        connection: o.bncnetid ? { bncnetid: o.bncnetid } : {},
        buffers: [],
        ignored_list: [],
        raws: raws,
        isChannelName: (s) => s[0] === '#',
        ircClient: {
            network: { name: o.declared || 'Network', cap: { isEnabled: () => false, available: available } },
            raw: (line) => raws.push(line),
            caseCompare: (a, b) => String(a).toLowerCase() === String(b).toLowerCase(),
            user: {},
        },
    };
}

// ---- the predicate ----
N.configure('EuropNet');

await check('the server-declared name decides, case aside, never net.name', () => {
    assert.equal(N.verdictOf(makeNet(1, { declared: 'europnet', name: 'Libera' })), true);
    assert.equal(N.verdictOf(makeNet(2, { declared: 'Libera.Chat', name: 'EuropNet' })), false);
});
await check('before the 005: a direct connection counts, a bouncer waits', () => {
    assert.equal(N.verdictOf(makeNet(3)), true);
    assert.equal(N.verdictOf(makeNet(4, { bouncerCap: true })), null);
    assert.equal(N.verdictOf(makeNet(5, { bncnetid: '7' })), null);
    assert.equal(N.isSafeSpaceNetwork(makeNet(4, { bouncerCap: true })), false);
});
await check("the bouncer's control connection is not ours", () => {
    assert.equal(N.verdictOf(makeNet(6, { declared: 'bnc', bouncerCap: true })), false);
});
await check('an empty configured name matches nothing once declared', () => {
    N.configure('');
    assert.equal(N.verdictOf(makeNet(7, { declared: 'EuropNet' })), false);
    N.configure('EuropNet');
});

// ---- the flow, through installSafeSpace ----
const settingsStore = {};
kiwi.state.getSetting = (name) => ({
    'settings.plugin-asl.safeSpace': { mode: 'all', network: 'EuropNet', lists: {}, exempt: [] },
    'settings.plugin-asl.allowedAge': { min: 15 },
}[name]);
kiwi.state.setting = (key, value) => {
    if (value === undefined) return settingsStore[key];
    settingsStore[key] = value;
    return value;
};
kiwi.state.networks = [];
kiwi.state.getBufferByName = () => null;
kiwi.state.pluginASL.universe = () => 'generaliste';
kiwi.require = () => ({ urlRegex: /https?:\/\/\S+/ });

const { installSafeSpace } = await import(SRC + '/index.js');
installSafeSpace();

const registered = (net, nick) => {
    kiwi.emit('irc.registered', { nick: nick }, net);
    net.nick = nick;
};
const serverOptions = (net, declared) => {
    net.ircClient.network.name = declared;
    kiwi.emit('irc.server options', {}, net);
};
const modes = (net) => net.raws.filter((l) => l.indexOf('MODE ') === 0);

await check('direct connection: the modes leave at the 001, kept when the 005 confirms', () => {
    let net = makeNet(10);
    registered(net, 'lea');
    assert.deepEqual(modes(net), ['MODE lea +c']);
    serverOptions(net, 'EuropNet');
    assert.deepEqual(modes(net), ['MODE lea +c']);
});
await check('direct connection to another network: taken back at the 005', () => {
    let net = makeNet(11);
    registered(net, 'lea');
    serverOptions(net, 'Libera.Chat');
    assert.deepEqual(modes(net), ['MODE lea +c', 'MODE lea -c']);
});
await check('bouncer: nothing at the 001; decided at the 005 of EuropNet only, modes once the account is read', () => {
    let libera = makeNet(12, { bouncerCap: true, name: 'EuropNet' });
    let europnet = makeNet(13, { bouncerCap: true, name: 'en' });
    registered(libera, 'lea');
    registered(europnet, 'lea');
    assert.deepEqual(modes(libera), []);
    assert.deepEqual(modes(europnet), []);
    serverOptions(libera, 'Libera.Chat');
    serverOptions(europnet, 'EuropNet');
    assert.deepEqual(modes(europnet), [], 'the account settings are not read yet (REQ-027)');
    kiwi.emit('kiwibnc.clientconfig.loaded');
    assert.deepEqual(modes(libera), []);
    assert.deepEqual(modes(europnet), ['MODE lea +c']);
});
await check('several 005 lines decide once', () => {
    let net = makeNet(14, { bouncerCap: true });
    registered(net, 'lea');
    serverOptions(net, 'EuropNet');
    kiwi.emit('irc.server options', {}, net);
    kiwi.emit('kiwibnc.clientconfig.loaded');
    assert.deepEqual(modes(net), ['MODE lea +c']);
});
await check('bouncer reattach with the name known: decided at the 001', () => {
    let net = makeNet(15, { bouncerCap: true, declared: 'EuropNet' });
    registered(net, 'lea');
    kiwi.emit('kiwibnc.clientconfig.loaded');
    assert.deepEqual(modes(net), ['MODE lea +c']);
});
await check('a choice moves the modes of the decided network only', async() => {
    let other = makeNet(16, { bouncerCap: true });
    registered(other, 'lea');
    serverOptions(other, 'Libera.Chat');
    let net = makeNet(17, { declared: 'EuropNet' });
    registered(net, 'lea');
    const settings = await import(SRC + '/settings.js');
    settings.choose('enreg', true);
    assert.deepEqual(modes(net), ['MODE lea +c', 'MODE lea +R']);
    assert.deepEqual(modes(other), []);
});

console.log('OK — ' + n + ' checks');
