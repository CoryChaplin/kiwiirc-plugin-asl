/* global kiwi:true */

/**
 * The sender's side of a server setting. When the server refuses a private message because of a
 * user mode of the person written to (+c: share a channel, +R: registered nicks), the sender
 * learns it in the conversation, in the voice of the place, instead of a raw server error:
 *
 * - the messages refused are settled at once as refused (the core's send_refused), faded, with
 *   no "not sent, resend": resending would be refused again;
 * - ONE note follows the series, however many messages it holds, and moves to its end;
 * - every other refusal for the same person (a keystroke's TAGMSG, a repeat) is absorbed.
 *
 * The series ends when a message goes through again either way. pv_refuse goes out once per
 * series, without nick. A refusal about an invite or a channel is not ours and is left to Kiwi.
 *
 * The refusal is settled and absorbed at once; the note's component comes in the Safe place's UI
 * chunk, loaded at the first refusal, so the note of a first series shows a moment later.
 */

import * as measure from './measure.js';
import { refusalOf } from './serverModes.js';

const RAISON = { c: 'salons_communs', R: 'enregistres' };
const PM_TYPES = ['privmsg', 'action'];

let NoteComponent = null;
let loadingNote = null;
let series = new Map();

function same(a, b) {
    return String(a || '').toLowerCase() === String(b || '').toLowerCase();
}

function keyOf(net, nick) {
    return net.id + '|' + String(nick).toLowerCase();
}

// Whether the conversation already went through before: a cut, not a first contact.
function wasOpen(buffer, net, target) {
    return buffer.getMessages().some((m) => PM_TYPES.indexOf(m.type) !== -1 && (
        same(m.nick, target) ||
        (same(m.nick, net.nick) && !m.pending && !m.send_failed && !m.send_refused)
    ));
}

/**
 * Settle at once, as refused, the messages to `target` still waiting for their echo (the core's
 * refuse): no "not sent, resend" 30 s later, resending would be refused again. Returns the
 * private messages settled, or null when Kiwi cannot tell which were refused (no echo).
 */
function settleRefused(net, target) {
    let pending = net.pendingMessages;
    if (!pending || typeof pending.refuse !== 'function' || !pending.isEchoEnabled()) return null;
    return pending.refuse(target).filter((m) => PM_TYPES.indexOf(m.type) !== -1);
}

export function removeMessage(buffer, message) {
    let obj = buffer.messagesObj;
    let idx = obj.messages.indexOf(message);
    if (idx === -1) return;
    obj.messages.splice(idx, 1);
    delete obj.messageIds[message.id];
    buffer.message_count++;
}

function canRegister() {
    return typeof kiwi.listeners === 'function' && kiwi.listeners('account.register.show').length > 0;
}

function showNote(net, buffer, target, mode, refusedCount) {
    let key = keyOf(net, target);
    let current = series.get(key);
    if (current) {
        removeMessage(buffer, current.note);
    } else {
        current = { count: 0, kind: mode === 'R' ? 'R' : (wasOpen(buffer, net, target) ? 'cut' : 'c') };
        measure.emit('pv_refuse', { raison: RAISON[mode] });
    }
    current.count += refusedCount;
    current.note = kiwi.state.addMessage(buffer, {
        time: Date.now(),
        nick: '',
        message: '',
        type: 'safespace_note',
        template: NoteComponent,
        templateProps: {
            nick: target,
            kind: current.kind,
            count: current.count,
            register: current.kind === 'R' && canRegister(),
        },
    });
    series.set(key, current);
}

function loadNote() {
    loadingNote = loadingNote || import(/* webpackChunkName: "safespace-ui" */ './ui/SenderNote.vue')
        .then((mod) => {
            NoteComponent = kiwi.Vue.extend(mod.default);
        })
        .catch(() => {
            loadingNote = null; // try again at the next refusal
        });
    return loadingNote;
}

// ours(net): whether net is the Safe place's network.
export function install(active, ours) {
    kiwi.on('irc.raw', (command, event, net) => {
        if ((command !== '531' && command !== '477') || !net || !active() || !ours(net)) return;
        let refusal = refusalOf(command, event.params, (name) => net.isChannelName(name));
        if (!refusal) return;

        // Without the echo, Kiwi cannot tell which messages were refused: leave it the error.
        let refused = settleRefused(net, refusal.target);
        if (!refused) return;

        event.handled = true;
        let buffer = refused.length && kiwi.state.getBufferByName(net.id, refusal.target);
        if (!buffer) return;
        if (NoteComponent) {
            showNote(net, buffer, refusal.target, refusal.mode, refused.length);
            return;
        }
        loadNote().then(() => {
            if (NoteComponent) showNote(net, buffer, refusal.target, refusal.mode, refused.length);
        });
    });

    // A message that goes through, either way, ends the series: the next refusal opens a new one.
    kiwi.on('irc.message', (event, net) => {
        if (!event || !net || series.size === 0) return;
        let other = same(event.nick, net.nick) ? event.target : (same(event.target, net.nick) ? event.nick : null);
        if (other) series.delete(keyOf(net, other));
    });
}
