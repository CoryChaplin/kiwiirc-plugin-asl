/* global kiwi:true */

/**
 * Behind a bouncer (PRD 032-01 REQ-029): the private conversations it kept while she was away go
 * through the gate before they are shown, and those kept out leave the bouncer.
 *
 * Kiwi opens a conversation for each entry of the bouncer's list (BOUNCER listbuffers), then
 * fetches its history. An entry for a private conversation this page does not hold is taken out of
 * the list (marked handled, before Kiwi and the KiwiBNC plugin see it) and judged: its history is
 * asked and read in the rules chunk (rules/history.js, through opts.judge and opts.line), judged by
 * the gate's engine. Passed: the list is asked again and lets it through, so Kiwi opens it with
 * its unread count. Kept out: the engine deleted it on the bouncer (dropOnBouncer), and later
 * lists leave it out.
 *
 * Behind KiwiBNC the account's settings are read at the same moment as the list: the judging
 * waits for them (opts.ready, settingsReady), or READY_MS.
 *
 * dropOnBouncer(net, nick): a sender kept out, live or so, has his conversation deleted on the
 * bouncer, so no other client of hers shows it. One delbuffer per sender and DROP_MS.
 */

const READY_MS = 5000;
const RELIST_MS = 300;
const DROP_MS = 1000;

let opts = null;
let nets = {}; // net.id → state, below
let waiting = []; // judgings waiting for the account's settings

function stateOf(net) {
    nets[net.id] = nets[net.id] || {
        netid: null, // the bouncer's id for this network, from its list
        held: new Set(), // names taken out, awaiting a verdict
        cleared: new Set(), // passed
        gone: new Set(), // kept out: left out of later lists
        relist: null,
        drops: new Set(),
    };
    return nets[net.id];
}

function lower(name) {
    return String(name || '').toLowerCase();
}

// The buffer named in a BOUNCER listbuffers tag string (IRCv3 escaping).
function bufferOf(tags) {
    let m = /(?:^|;)buffer=([^;]*)/.exec(tags);
    return m ? m[1].replace(/\\(.)/g, (s, c) => ({ ':': ';', s: ' ' }[c] || c)) : '';
}

function relist(net, s) {
    clearTimeout(s.relist);
    s.relist = setTimeout(() => {
        if (net.state === 'connected') net.ircClient.raw('BOUNCER listbuffers ' + s.netid);
    }, RELIST_MS);
}

function settle(net, s, key, result) {
    s.held.delete(key);
    if (result !== 'passe') {
        s.gone.add(key);
        return;
    }
    s.cleared.add(key);
    relist(net, s);
}

function judge(net, s, name) {
    let key = lower(name);
    let started = false;
    let go = () => {
        if (started) return;
        started = true;
        if (!opts.active() || !opts.ours(net) || kiwi.state.setting('buffers.block_pms')) {
            settle(net, s, key, 'passe');
            return;
        }
        opts.judge(net, name).then((r) => settle(net, s, key, r), () => settle(net, s, key, 'passe'));
    };
    if (opts.ready(net)) {
        go();
        return;
    }
    waiting.push(go);
    setTimeout(go, READY_MS);
}

// An entry of the bouncer's list: true when it is taken out.
function onListEntry(net, params) {
    let tags = params[2];
    if (!tags || tags === 'RPL_OK' || tags === 'end') return false;
    let name = bufferOf(tags);
    if (!name || name.charAt(0) === '*' || net.isChannelName(name)) return false;
    let s = stateOf(net);
    s.netid = params[1] || s.netid;
    let key = lower(name);
    if (kiwi.state.getBufferByName(net.id, name)) {
        s.cleared.add(key);
        return false;
    }
    if (s.cleared.has(key)) return false;
    if (s.gone.has(key) || s.held.has(key)) return true;
    if (!opts.active() || kiwi.state.setting('buffers.block_pms')) return false;
    s.held.add(key);
    judge(net, s, name);
    return true;
}

/**
 * o: { active() → whether her filters apply now, ours(net), ready(net) → whether the settings to
 *      judge with are there, judge(net, name) → Promise<verdict>, line(net, command, event) →
 *      true when the line belongs to a history asked for the judging }
 */
export function install(o) {
    opts = o;
    kiwi.on('irc.raw', (command, event, net) => {
        if (!net || !event || !opts.ours(net)) return;
        let params = event.params || [];
        let taken = command === 'BOUNCER' && params[0] === 'listbuffers' ?
            onListEntry(net, params) :
            opts.line(net, command, event);
        if (taken) event.handled = true;
    });
}

// The account's settings are read: the judgings that waited for them start.
export function settingsReady() {
    waiting.splice(0).forEach((go) => go());
}

// Not before the list is read, nor for a conversation it let through: a line kept out before Kiwi
// opened a conversation she has with him must not delete it. Kept out before the list, the
// conversation is judged when it comes, its history at hand.
export function dropOnBouncer(net, nick) {
    let s = net && nets[net.id];
    let key = lower(nick);
    if (!s || !s.netid || !nick || s.cleared.has(key)) return;
    let netid = s.netid;
    s.gone.add(key);
    if (s.drops.has(key)) return;
    s.drops.add(key);
    setTimeout(() => {
        s.drops.delete(key);
        if (net.state === 'connected') net.ircClient.raw('BOUNCER delbuffer ' + netid + ' ' + nick);
    }, DROP_MS);
}
