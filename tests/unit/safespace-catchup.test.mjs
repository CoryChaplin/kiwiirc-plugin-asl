// PRD 032-01 REQ-029: behind a bouncer, the private conversations it kept while she was away go
// through the gate before Kiwi shows them; those kept out leave the bouncer.
import './env.mjs';
import assert from 'node:assert/strict';
const SRC = new URL('../../src/libs/safespace', import.meta.url).href;
const C = await import(SRC + '/catchup.js');
const { createHistory } = await import(SRC + '/rules/history.js');

let n = 0;
const check = async(name, fn) => { await fn(); n++; console.log('ok', name); };
const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- a fake Kiwi and network; the real history reader, a fake engine ----
const buffers = new Set(); // names Kiwi has open
let locked = false;
kiwi.state.getBufferByName = (id, name) => (buffers.has(name.toLowerCase()) ? {} : null);
kiwi.state.setting = (k) => (k === 'buffers.block_pms' ? locked : undefined);

const sent = [];
const net = {
    id: 7,
    state: 'connected',
    connection: { bncnetid: '3' },
    isChannelName: (name) => name.charAt(0) === '#',
    ircClient: { raw: (l) => sent.push(l), network: { supports: (k) => (k === 'CHATHISTORY' ? '50' : false) } },
};
const other = { ...net, id: 8 };

let active = true;
let ready = true;
const verdicts = {}; // name → verdict the fake engine gives
const judged = [];
const reader = createHistory((x, name, lines, limit) => {
    judged.push({ name, lines, limit });
    let v = verdicts[name] || 'passe';
    if (v !== 'passe') C.dropOnBouncer(x, name); // what the engine does
    return Promise.resolve(v);
});
C.install({
    active: () => active,
    ours: (x) => x === net,
    ready: () => ready,
    judge: reader.judge,
    line: reader.line,
});

function raw(command, params, extra, on = net) {
    const event = Object.assign({ params, tags: {}, raw: command + ' ' + params.join(' ') }, extra);
    kiwi.emit('irc.raw', command, event, on);
    return event.handled === true;
}
const entry = (name, more = '') => raw('BOUNCER', ['listbuffers', '3', 'network=EuropNet;buffer=' + name + more]);
function answer(name, lines) {
    const id = 'b' + Math.random().toString(36).slice(2);
    const taken = [raw('BATCH', ['+' + id, 'chathistory', name], { nick: 'bnc' })];
    lines.forEach(([nick, text]) => taken.push(raw('PRIVMSG', ['Moi', text], { nick, ident: '~x', hostname: 'h', tags: { batch: id } })));
    taken.push(raw('BATCH', ['-' + id], { nick: 'bnc' }));
    return taken;
}

await check('channels, specials, open conversations, other networks and the end of the list go through', async() => {
    buffers.add('ami');
    assert.equal(entry('#lyon', ';joined=1'), false);
    assert.equal(entry('*status'), false);
    assert.equal(entry('Ami'), false, 'Kiwi holds it already');
    assert.equal(raw('BOUNCER', ['listbuffers', '3', 'RPL_OK']), false);
    assert.equal(raw('BOUNCER', ['listbuffers', '3', 'network=EuropNet;buffer=Zed'], {}, other), false);
    assert.equal(entry('Kevin'), true, 'a stranger: taken out');
    await tick();
    assert.deepEqual(sent, ['CHATHISTORY LATEST Kevin * 50']);
});

await check('its history is kept from Kiwi, then it passes: the list is asked again and lets it through', async() => {
    assert.equal(entry('Kevin'), true, 'taken again while judged');
    assert.deepEqual(answer('Kevin', [['Kevin', 'salut']]), [true, true, true]);
    await tick();
    assert.equal(judged[0].name, 'Kevin');
    assert.deepEqual(judged[0].lines.map((l) => [l.nick, l.params[1]]), [['Kevin', 'salut']]);
    assert.equal(judged[0].limit, 50);
    await tick(350);
    assert.ok(sent.includes('BOUNCER listbuffers 3'));
    assert.equal(entry('Kevin'), false, 'passed: it goes through now');
    assert.deepEqual(answer('Ami', [['Ami', 'yo']]), [false, false, false], 'a history Kiwi asked: left to Kiwi');
});

await check('kept out: deleted on the bouncer, left out of later lists', async() => {
    verdicts.Bob = 'ecarte:sexuel';
    sent.length = 0;
    assert.equal(entry('Bob'), true);
    await tick();
    answer('Bob', [['Bob', 'bite']]);
    await tick(1100);
    assert.deepEqual(sent, ['CHATHISTORY LATEST Bob * 50', 'BOUNCER delbuffer 3 Bob']);
    assert.equal(entry('Bob'), true, 'still left out');
});

await check('refused history: unreadable', async() => {
    entry('Lent');
    await tick();
    assert.equal(raw('FAIL', ['CHATHISTORY', 'INVALID_TARGET', 'LATEST', 'Lent', 'No such target']), true);
    await tick();
    assert.equal(judged.at(-1).name, 'Lent');
    assert.equal(judged.at(-1).lines, null);
    await tick(350);
});

await check('behind KiwiBNC, the judging waits for the account\'s settings', async() => {
    ready = false;
    sent.length = 0;
    assert.equal(entry('Tom'), true);
    await tick();
    assert.deepEqual(sent, [], 'nothing asked yet');
    C.settingsReady();
    await tick();
    assert.deepEqual(sent, ['CHATHISTORY LATEST Tom * 50']);
    ready = true;
    answer('Tom', []);
    await tick(350);
});

await check('filters off, or the lock on: nothing is taken out', () => {
    active = false;
    assert.equal(entry('Libre'), false);
    active = true;
    locked = true;
    assert.equal(entry('Libre2'), false);
    locked = false;
});

await check('kept out live: one delbuffer per sender, however many lines', async() => {
    sent.length = 0;
    C.dropOnBouncer(net, 'Spam');
    C.dropOnBouncer(net, 'Spam');
    C.dropOnBouncer(net, 'Spam');
    await tick(1100);
    assert.deepEqual(sent, ['BOUNCER delbuffer 3 Spam']);
    assert.equal(entry('Spam'), true, 'left out of the list meanwhile');
    // a conversation the list let through, or a network whose list is not read yet: kept
    C.dropOnBouncer(net, 'Ami');
    C.dropOnBouncer(net, 'Kevin');
    C.dropOnBouncer(other, 'Zed');
    await tick(1100);
    assert.equal(sent.length, 1);
    // a direct connection has no bouncer: nothing sent
    C.dropOnBouncer({ id: 9, connection: {}, ircClient: { raw: (l) => sent.push(l) } }, 'X');
    await tick(1100);
    assert.equal(sent.length, 1);
});

await check('history reader: no CHATHISTORY on the server reads as unreadable, nothing asked', async() => {
    const r = createHistory((x, name, lines, limit) => Promise.resolve({ lines, limit }));
    const asked = [];
    const bare = { id: 10, ircClient: { raw: (l) => asked.push(l), network: { supports: () => false } } };
    assert.deepEqual(await r.judge(bare, 'Kevin'), { lines: null, limit: 50 });
    assert.deepEqual(asked, []);
});

console.log('OK — ' + n + ' checks');
