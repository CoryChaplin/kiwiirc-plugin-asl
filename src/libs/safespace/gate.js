/* global kiwi:true */

/**
 * The gate on private messages that open a conversation (spec 02.2 §3, PRD 032 REQ-012): the
 * listener only. It sits on irc.raw, before Kiwi and the other plugins (games included); a line
 * marked handled goes no further, so a stranger's message can be held without a buffer, a sound or
 * an unread count, then put back through Kiwi's path or dropped (rules/gate.js, in the rules
 * chunk, loaded after the connection for those who have filters).
 *
 * Until the chunk has arrived, a line that may open a conversation is held here as it came; the
 * engine sorts the queue when it arrives, or the queue is put back if it cannot within TIMEOUT_MS.
 * Lines put back carry a token, so they are not held again.
 *
 * The chunk also brings the masks inside an open conversation (rules/masks.js), installed with it.
 */

import * as measure from './measure.js';
import * as utils from '../utils.js';
import { senderProfile, useWhois, TIMEOUT_MS } from './profile.js';
import { removeMessage } from './senderNotes.js';
import { dropOnBouncer } from './catchup.js';

let opts = null;
let engine = null;
let reader = null; // the history of a bouncer's conversations (rules/history.js)
let loading = null;
let queue = [];
let tokens = new Map(); // net.id|nick → lines put back and not seen again yet

function keyOf(net, nick) {
    return net.id + '|' + String(nick).toLowerCase();
}

// The lines the engine judges: private, to her, from someone else, outside any open conversation
// and history, the lock open. The engine sorts out the rest (exemptions, CTCP, keystrokes).
function mayOpen(command, event, net) {
    let params = event.params || [];
    let client = net.ircClient;
    return (command === 'PRIVMSG' || command === 'NOTICE' || command === 'TAGMSG') &&
        event.nick && params[0] && net.nick &&
        client.caseCompare(params[0], net.nick) && !client.caseCompare(event.nick, net.nick) &&
        !(event.tags && event.tags.batch) &&
        !kiwi.state.getBufferByName(net.id, event.nick) &&
        !kiwi.state.setting('buffers.block_pms');
}

function release(net, raw) {
    let key = keyOf(net, raw.nick);
    tokens.set(key, (tokens.get(key) || 0) + 1);
    net.ircClient.connection.addReadBuffer(raw.line);
}

function flush(judge) {
    queue.splice(0).forEach((q) => judge(q));
}

export function load() {
    if (loading) return loading;
    let putBack = (q) => release(q.net, { nick: q.event.nick, line: q.line });
    let giveUp = setTimeout(() => flush(putBack), TIMEOUT_MS);
    loading = import(/* webpackChunkName: "safespace-rules" */ './rules/index.js')
        .then((mod) => {
            clearTimeout(giveUp);
            useWhois(mod.whoisProfile);
            engine = mod.createGate({
                settings: opts.settings,
                crudeList: opts.lists && opts.lists.sexuel,
                exempt: opts.exempt || [],
                kiwi: kiwi,
                profile: senderProfile,
                aslOf: (realname) => (realname ? utils.parseGecos(realname).asl : null),
                isExemptHost: utils.isExemptHost,
                release: release,
                pvEcarte: (filtre, nick) => {
                    measure.emitOncePerSender('pv_ecarte', { filtre: filtre }, nick);
                    kiwi.emit('safespace.ecarte'); // the view's counters, measured or not
                },
                forget: (filtre) => measure.forgetVerdicts('pv_ecarte', filtre),
                dropBuffer: dropOnBouncer,
                timeoutMs: TIMEOUT_MS,
                urlRegex: kiwi.require('helpers/TextFormatting').urlRegex,
                // A channel named in an opening counts as a link unless she has it open with him.
                sharesChannel: (net, nick, channel) => {
                    let buffer = kiwi.state.getBufferByName(net.id, channel);
                    return !!(buffer && buffer.isChannel() && buffer.joined && buffer.hasNick(nick));
                },
            });
            reader = mod.createHistory(engine.history);
            mod.installMasks(engine.filters, opts, { emit: measure.emit, removeMessage: removeMessage });
            flush((q) => engine.queued(q.command, q.event, q.net, q.line, q.at));
        })
        .catch(() => {
            clearTimeout(giveUp);
            loading = null;
            flush(putBack);
        });
    return loading;
}

/**
 * o: { active() → whether her filters apply now, ours(net) → whether net is the Safe place's
 *      network, settings() → what the engine judges with, lists, exempt }
 */
export function install(o) {
    opts = o;
    kiwi.on('irc.raw', (command, event, net) => {
        if (!net || !event || !event.nick) return;
        let key = keyOf(net, event.nick);
        let pending = tokens.get(key);
        if (pending) {
            if (pending > 1) tokens.set(key, pending - 1);
            else tokens.delete(key);
            return;
        }
        if (!opts.active() || !opts.ours(net) || !mayOpen(command, event, net)) return;
        if (engine) {
            if (engine.line(command, event, net)) event.handled = true;
            return;
        }
        event.handled = true;
        queue.push({ command: command, event: event, net: net, line: event.raw, at: Date.now() });
        load();
    });
}

// The network turned out not to be ours: what waits for the rules goes back as it came.
export function releaseNet(net) {
    queue = queue.filter((q) => {
        if (q.net !== net) return true;
        release(q.net, { nick: q.event.nick, line: q.line });
        return false;
    });
}

// A conversation a bouncer kept while she was away (catchup.js): its history asked, then judged.
export function history(net, name) {
    return load().then(() => (reader ? reader.judge(net, name) : 'passe'));
}

// A line of a history asked for that: kept from Kiwi.
export function historyLine(net, command, event) {
    return !!reader && reader.line(net, command, event);
}

export function reset() {
    if (engine) engine.reset();
}

// Today's counter of each filter, for the view: {} until the rules have arrived.
export function counts() {
    return engine ? engine.counts() : {};
}
