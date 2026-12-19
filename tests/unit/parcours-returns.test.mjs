import './env.mjs';
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const R = await import(new URL('../../src/libs/parcours/returns.js', import.meta.url).href);
const S = await import(new URL('../../src/libs/parcours/settle.js', import.meta.url).href);

const NOW = new Date('2026-12-16T21:00:00').getTime();
const sent = [];
kiwi.on('asl.parcours', (d) => sent.push(d));
kiwi.state.pluginASL.hotChannels = new Set(['sexe-x']);
mock.timers.enable({ apis: ['setTimeout', 'Date'], now: NOW });
R.install();

const chan = (name, joined) => ({ name, joined, isChannel: () => true });
const query = (name) => ({ name, joined: false, isChannel: () => false });
function reset(gaSeconds) {
    sent.length = 0; localStorage.clear(); __jar.clear();
    document.cookie = '_ga=GA1.1.123456789.' + gaSeconds;
}
const flush = () => new Promise((resolve) => setImmediate(resolve));

test('universeOf: requested channels, aucun when none', () => {
    const hot = new Set(['sexe-x']);
    assert.equal(R.universeOf([], hot), 'aucun');
    assert.equal(R.universeOf(['#Accueil'], hot), 'generaliste');
    assert.equal(R.universeOf(['#accueil', '#SEXE-X'], hot), 'sexe');
});

test('isSettled: channels joined and WHO queue idle', () => {
    const net = (buffers, queue) => ({ buffers, ircClient: { who_queue: queue } });
    const idle = Object.assign([], { is_running: false });
    const busy = Object.assign(['#b'], { is_running: true });
    const running = Object.assign([], { is_running: true });
    assert.equal(S.isSettled(net([], idle), true), false);
    assert.equal(S.isSettled(net([], idle), false), true);
    assert.equal(S.isSettled(net([chan('#a', true), chan('#b', false)], idle), true), false);
    assert.equal(S.isSettled(net([chan('#a', true), chan('#b', true)], busy), true), false);
    assert.equal(S.isSettled(net([chan('#a', true), chan('#b', true)], running), true), false);
    assert.equal(S.isSettled(net([chan('#a', true), chan('#b', true)], idle), true), true);
    assert.equal(S.isSettled(net([chan('#a', true)], undefined), true), true);
});

test('waits for every channel to be joined, then sends with univers', async() => {
    reset(Math.floor(NOW / 1000) - 3600); // _ga born an hour ago: nouvelle
    const queue = Object.assign([], { is_running: false });
    const net = {
        username: 'eabcdefghij',
        buffers: [query('bob'), chan('#accueil', false), chan('#sexe-x', false)],
        ircClient: { who_queue: queue },
    };
    kiwi.emit('irc.registered', {}, net);
    await flush();
    mock.timers.tick(1500);
    assert.equal(sent.length, 0, 'nothing before settled');
    assert.equal(localStorage.getItem('asl_ga_returns'), null, 'no mark before sending');
    net.buffers[1].joined = true; net.buffers[2].joined = true;
    queue.push('#sexe-x'); queue.is_running = true; // WHO burst still running
    mock.timers.tick(1000); await flush();
    assert.equal(sent.length, 0, 'nothing while the WHO burst runs');
    queue.length = 0; queue.is_running = false;
    mock.timers.tick(500);
    await flush();
    assert.deepEqual(sent.map((d) => [d.name, d.props.identifiant, d.props.univers]), [['nouvelle', 'ga', 'sexe']]);
    assert.ok(localStorage.getItem('asl_ga_returns'));
    // reconnection the same day: nothing more
    kiwi.emit('irc.registered', {}, net); mock.timers.tick(500); await flush();
    assert.equal(sent.length, 1);
});

test('sends after SETTLE_MAX_MS when a channel never joins (ban), univers from the request', async() => {
    reset(Math.floor(NOW / 1000) - 60);
    const net = { username: 'x', buffers: [chan('#sexe-x', false)] };
    kiwi.emit('irc.registered', {}, net);
    mock.timers.tick(S.SETTLE_MAX_MS - 500); await flush();
    assert.equal(sent.length, 0);
    mock.timers.tick(500); await flush();
    assert.deepEqual(sent.map((d) => d.props.univers), ['sexe']);
});

test('no channel at all: aucun after the delay', async() => {
    reset(Math.floor(NOW / 1000) - 60);
    kiwi.emit('irc.registered', {}, { username: 'x', buffers: [] });
    mock.timers.tick(S.SETTLE_MAX_MS); await flush();
    assert.deepEqual(sent.map((d) => d.props.univers), ['aucun']);
});

test('leaving the page sends at once', async() => {
    reset(Math.floor(NOW / 1000) - 60);
    kiwi.emit('irc.registered', {}, { username: 'x', buffers: [chan('#accueil', false)] });
    mock.timers.tick(500);
    window.__fire('pagehide');
    assert.deepEqual(sent.map((d) => [d.name, d.props.univers]), [['nouvelle', 'generaliste']]);
    mock.timers.tick(S.SETTLE_MAX_MS); await flush();
    assert.equal(sent.length, 1, 'not sent twice');
});

test('irception ident: return on day 1, sent with its cohort', async() => {
    reset(Math.floor(NOW / 1000) - 86400 * 3); // _ga born 3 days ago: retours ga
    const { storeIdentMeta } = await import(new URL('../../src/libs/parcours/identMeta.js', import.meta.url).href);
    await storeIdentMeta('eabcdefghij', { born: '2026-12-15', sent: 'n', last: '2026-12-15', days: 1 }); // seen on its birth day
    const net = { username: 'eabcdefghij', buffers: [chan('#accueil', true)] };
    document.__fire('pointerdown'); // a return is a gesture after a pause, not a connection
    kiwi.emit('irc.registered', {}, net);
    await flush(); await flush();
    mock.timers.tick(500); await flush(); await flush();
    const got = sent.map((d) => [d.name, d.props.identifiant, d.props.cohorte, d.props.univers]);
    assert.deepEqual(got.filter((g) => g[1] === 'irception'), [
        ['retour_j1_7', 'irception', '2026-12-15', 'generaliste'],
        ['retour_j1_30', 'irception', '2026-12-15', 'generaliste'],
        ['retour_2j_14', 'irception', '2026-12-15', 'generaliste'],
    ]);
    assert.ok(got.some((g) => g[1] === 'ga' && g[0] === 'retour_j1_7'));
});
