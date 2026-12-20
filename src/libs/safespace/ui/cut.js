/* global kiwi:true */

/**
 * The conversation cut, on her side (spec 02.2 §5.5). With « only people who share a channel »
 * on (+c), a person she has a PM open with can no longer answer once their last shared channel
 * is gone: he left it, was kicked, or she left it. A note says so in the conversation, and goes
 * when a shared channel comes back. Nothing when he quit: Kiwi says it already.
 *
 * Shared channels are read from the clients' member lists: no request. While a joined channel's
 * list is still unknown, nothing is said. When a game with him is paused by the same cut, the
 * games say it (plugin-kiwi-games.pause): one message is enough, this note steps aside.
 */

import { shared, t, escapeHtml } from './shared.js';
import { openView } from './view.js';
import ActionNote from './ActionNote.vue';

let Note = null;
let notes = new Map(); // net.id|nick → note message
let paused = new Set(); // net.id|nick of a game paused by the cut

function same(a, b) {
    return String(a || '').toLowerCase() === String(b || '').toLowerCase();
}

function channels(net) {
    return net.buffers.filter((b) => b.isChannel() && b.joined);
}

function plusC() {
    let caps = shared.api.caps();
    return !!(caps && caps.serverModes && shared.api.shown('salons'));
}

function check(net, nick) {
    if (!shared.api.ours(net)) return;
    let buffer = kiwi.state.getBufferByName(net.id, nick);
    if (!buffer || !buffer.isQuery()) return;
    let key = net.id + '|' + nick.toLowerCase();
    let joined = channels(net);
    let note = notes.get(key);
    if (joined.some((b) => b.hasNick(nick)) || paused.has(key)) {
        if (note) {
            notes.delete(key);
            shared.api.removeMessage(buffer, note);
        }
        return;
    }
    let user = kiwi.state.getUser(net.id, nick);
    if (note || !plusC() || !user || joined.some((b) => !Object.keys(b.users).length)) return;
    Note = Note || kiwi.Vue.extend(ActionNote);
    let html = '<b>' + escapeHtml(t('ss_v_cut', { nick: buffer.name })) + '</b> ' + escapeHtml(t('ss_v_cut_rule'));
    notes.set(key, kiwi.state.addMessage(buffer, {
        time: Date.now(),
        nick: '',
        message: '',
        type: 'safespace_note',
        template: Note,
        templateProps: { icon: 'shield', html: html, act: t('ss_v_regler'), run: () => openView('note') },
    }));
}

function checkAll(net) {
    net.buffers.filter((b) => b.isQuery()).forEach((b) => check(net, b.name));
}

// After Kiwi has updated its member lists.
function later(net, nick) {
    setTimeout(() => (same(nick, net.nick) ? checkAll(net) : check(net, nick)), 0);
}

export function install() {
    kiwi.on('irc.part', (event, net) => event && net && later(net, event.nick));
    kiwi.on('irc.kick', (event, net) => event && net && later(net, event.kicked));
    kiwi.on('irc.join', (event, net) => event && net && later(net, event.nick));
    kiwi.on('irc.userlist', (event, net) => net && setTimeout(() => checkAll(net), 0));
    kiwi.on('plugin-kiwi-games.pause', (event) => {
        if (!event || !event.network || !event.nick) return;
        let key = event.network.id + '|' + String(event.nick).toLowerCase();
        if (event.paused) paused.add(key);
        else paused.delete(key);
        check(event.network, event.nick);
    });
}
