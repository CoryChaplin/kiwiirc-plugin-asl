// PRD 032-01 REQ-027: the server modes start from what the server has; behind KiwiBNC, they wait
// for the account's settings, then only the mode of a setting that moved is touched.
import './env.mjs';
import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;
const M = await import(SRC + '/serverModes.js');

let n = 0;
const check = async(name, fn) => { await fn(); n++; console.log('ok', name); };

await check('modeChange limited to some letters', () => {
    assert.equal(M.modeChange('cR', '', 'R'), '-R');
    assert.equal(M.modeChange('', 'cR', 'c'), '+c');
    assert.equal(M.modeChange('c', 'R', ''), '');
});
await check('a MODE for us updates what the server has, our letters only', () => {
    const net = { id: 'm1' };
    M.connected(net);
    M.onMode(net, [{ mode: '+c' }, { mode: '+i' }, { mode: '+R' }]);
    assert.equal(M.actualModes(net), 'cR');
    M.onMode(net, [{ mode: '-c' }]);
    assert.equal(M.actualModes(net), 'R');
    M.onMode(net, [{ mode: '+cI' }]);
    assert.equal(M.actualModes(net), 'cRI');
});

// ---- the flow ----
const store = {};
kiwi.state.getSetting = (name) => ({
    'settings.plugin-asl.safeSpace': { mode: 'all', network: 'EuropNet', lists: {}, exempt: [] },
    'settings.plugin-asl.allowedAge': { min: 15 },
}[name]);
kiwi.state.setting = (key, value) => {
    if (value === undefined) return store[key];
    store[key] = value;
    return value;
};
kiwi.state.networks = [];
kiwi.state.getBufferByName = () => null;
kiwi.state.pluginASL.universe = () => 'generaliste';
kiwi.require = () => ({ urlRegex: /https?:\/\/\S+/ });

function makeNet(id, o = {}) {
    const raws = [];
    return {
        id,
        name: 'x',
        nick: null,
        username: 'abcdefghijk',
        connection: {},
        buffers: [],
        ignored_list: [],
        raws,
        isChannelName: (s) => s[0] === '#',
        ircClient: {
            network: { name: o.declared || 'Network', cap: { isEnabled: () => false, available: new Map(o.bnc ? [['bouncer', '']] : []) } },
            raw: (line) => raws.push(line),
            caseCompare: (a, b) => String(a).toLowerCase() === String(b).toLowerCase(),
            user: {},
        },
    };
}
const sent = (net) => net.raws.filter((l) => l.indexOf('MODE ') === 0);
const attach = (net, replay) => {
    kiwi.emit('irc.registered', { nick: 'lea' }, net);
    net.nick = 'lea';
    net.ircClient.network.name = 'EuropNet';
    kiwi.emit('irc.server options', {}, net);
    if (replay) kiwi.emit('irc.mode', { target: 'lea', modes: [{ mode: replay }] }, net);
};

const { installSafeSpace } = await import(SRC + '/index.js');
const settings = await import(SRC + '/settings.js');
installSafeSpace();

const bnc = makeNet(1, { bnc: true });
await check('bouncer: nothing before the account settings are read', () => {
    attach(bnc, '+R'); // another client set +R; her preset asks for +c
    assert.deepEqual(sent(bnc), []);
});
await check('bouncer: reconciled once read, both ways', () => {
    kiwi.emit('kiwibnc.clientconfig.loaded');
    assert.deepEqual(sent(bnc), ['MODE lea +c-R']);
    assert.equal(M.actualModes(bnc), 'c');
});
await check('a MODE from another client is shown, never answered', () => {
    kiwi.emit('irc.mode', { target: 'LEA', modes: [{ mode: '-c' }] }, bnc);
    assert.equal(M.actualModes(bnc), '');
    assert.deepEqual(sent(bnc), ['MODE lea +c-R']);
});
await check('settings changed elsewhere on another key: the modes are left alone', () => {
    store['font_size'] = 'large';
    kiwi.emit('kiwibnc.clientconfig.changed');
    assert.deepEqual(sent(bnc), ['MODE lea +c-R'], 'the other client removed +c: not put back');
});
await check('settings changed elsewhere on a server setting: that mode follows', () => {
    store['plugin-asl.safespace.enreg'] = true;
    kiwi.emit('kiwibnc.clientconfig.changed');
    assert.deepEqual(sent(bnc).slice(-1), ['MODE lea +R']);
});
await check('a choice here touches its own mode only', () => {
    settings.choose('hide', false); // not a woman: no +I either way
    settings.choose('enreg', false);
    assert.deepEqual(sent(bnc).slice(-1), ['MODE lea -R']);
    assert.equal(M.actualModes(bnc), '', 'c still as the other client left it');
});
await check('reattach: read again, reconciled again', () => {
    attach(bnc, '+cR');
    assert.equal(sent(bnc).length, 3);
    kiwi.emit('kiwibnc.clientconfig.loaded');
    assert.deepEqual(sent(bnc).slice(-1), ['MODE lea -R'], 'salons from the preset, enreg chosen off');
});
await check('flush asked only when someone listens, and for a server setting only', () => {
    const emitted = [];
    const realEmit = kiwi.emit;
    kiwi.emit = (name, ...args) => { emitted.push(name); return realEmit(name, ...args); };
    kiwi.listenerCount = (name) => (kiwi._listeners[name] || []).length;
    settings.choose('enreg', true);
    assert.ok(!emitted.includes('kiwibnc.clientconfig.flush'), 'no listener: no emit');
    kiwi.on('kiwibnc.clientconfig.flush', () => {});
    settings.choose('liens', true);
    assert.ok(!emitted.includes('kiwibnc.clientconfig.flush'), 'not a server setting');
    settings.choose('enreg', false);
    assert.equal(emitted.filter((e) => e === 'kiwibnc.clientconfig.flush').length, 1);
    kiwi.emit = realEmit;
});
const parcours = [];
kiwi.on('asl.parcours', (e) => parcours.push(e.name));
const measure = await import(SRC + '/measure.js');
await check('bouncer: the Safe place is not measured (REQ-030)', () => {
    measure.emit('safe_space_ouvert', {});
    measure.emitOncePerSender('pv_ecarte', { filtre: 'sexuel' }, 'Kevin');
    assert.deepEqual(parcours, []);
});
await check('direct connection: modes at the 001, as before', () => {
    const net = makeNet(2);
    kiwi.emit('irc.registered', { nick: 'lea' }, net);
    assert.deepEqual(sent(net), ['MODE lea +c']);
});
await check('direct connection: measured, as before', () => {
    measure.emit('safe_space_ouvert', {});
    assert.deepEqual(parcours, ['safe_space_ouvert']);
});

console.log('OK — ' + n + ' checks');
