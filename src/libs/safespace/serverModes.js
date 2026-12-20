/**
 * The settings the server enforces, set as her own user modes (InspIRCd):
 *
 *   +c  salons  deaf_commonchan: only people sharing a channel with her can PM her
 *   +R  enreg   only registered nicks can PM her
 *   +I  hide    her channels stay out of her WHOIS
 *
 * They are sent from the irc.registered listener, before Kiwi joins its channels: plugin
 * listeners run before the core's own handling of that event, which is where the JOINs go out.
 * A user mode lasts as long as the connection, so it is set again at each one. Behind a bouncer
 * the connection outlives the clients: the modes are reconciled once the account's settings
 * are read, then only the mode of a setting that changed is touched, so two clients never undo
 * each other's change.
 *
 * +I is offered to women only, in the view: the Safe place never sets it for anyone else. A mode
 * typed by hand is not ours to refuse (Cory, 19/12).
 */

export const MODE_OF = { salons: 'c', enreg: 'R', hide: 'I' };
const OURS = 'cRI';

// The modes of ours the server has set, by network id: from what we send, and from every MODE
// for us (the server's echo, another client's change relayed by a bouncer, the bouncer's replay
// of its modes when a client attaches). The server is the reference (PRD 032-01 REQ-027).
// Replaced, never mutated: an observable from the view sees each change.
let state = { actual: {} };

export function useObservable(observable) {
    state = observable({ actual: {} });
}

function setActual(net, letters) {
    let sorted = OURS.split('').filter((m) => letters.indexOf(m) !== -1).join('');
    state.actual = Object.assign({}, state.actual, { [net.id]: sorted });
}

export function actualModes(net) {
    return (net && state.actual[net.id]) || '';
}

/**
 * The user modes wanted, as a string of letters ('cR'). `get(key)` reads a setting; `woman`
 * says whether +I may be set.
 */
export function wantedModes(get, woman) {
    return Object.keys(MODE_OF)
        .filter((key) => !!get(key) && (key !== 'hide' || woman))
        .map((key) => MODE_OF[key])
        .join('');
}

// The MODE string that takes the connection from `sent` to `wanted`, or '' when nothing changes.
// `only`, when given, limits the change to those letters.
export function modeChange(sent, wanted, only) {
    let mine = (m) => only === undefined || only.indexOf(m) !== -1;
    let add = wanted.split('').filter((m) => mine(m) && sent.indexOf(m) === -1).join('');
    let remove = sent.split('').filter((m) => mine(m) && wanted.indexOf(m) === -1).join('');
    return (add ? '+' + add : '') + (remove ? '-' + remove : '');
}

// A new connection starts with none of our modes; behind a bouncer, its replay follows.
export function connected(net) {
    setActual(net, '');
}

// A MODE whose target is us. `modes`: irc-framework's [{ mode: '+c' }, ...].
export function onMode(net, modes) {
    let letters = actualModes(net);
    (modes || []).forEach((m) => {
        let text = String(m.mode || '');
        let adding = text.charAt(0) !== '-';
        text.replace(/^[+-]/, '').split('').forEach((letter) => {
            if (OURS.indexOf(letter) === -1) return;
            letters = letters.replace(letter, '');
            if (adding) letters += letter;
        });
    });
    setActual(net, letters);
}

export function apply(net, wanted, nick, only) {
    let actual = actualModes(net);
    let change = modeChange(actual, wanted, only);
    if (!change || !net.ircClient || !nick) return;
    net.ircClient.raw('MODE ' + nick + ' ' + change);
    let kept = actual.split('').filter((m) => only !== undefined && only.indexOf(m) === -1);
    let set = wanted.split('').filter((m) => only === undefined || only.indexOf(m) !== -1);
    setActual(net, kept.concat(set).join(''));
}

/**
 * The user mode behind a refusal numeric ({ target, mode: 'c' | 'R' }), or null when it is not
 * about a private message to a user. 531 is shared by several modes: +c is told by its name.
 */
export function refusalOf(command, params, isChannel) {
    if (!params || params.length < 3) return null;
    let target = params[1];
    let text = String(params[params.length - 1] || '');
    if (!target || isChannel(target)) return null;
    if (command === '531' && /deaf_commonchan/i.test(text) && !/invite/i.test(text)) {
        return { target: target, mode: 'c' };
    }
    if (command === '477') {
        return { target: target, mode: 'R' };
    }
    return null;
}
