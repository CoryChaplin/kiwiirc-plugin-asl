/**
 * The settings the server enforces, set as her own user modes (InspIRCd):
 *
 *   +c  salons  deaf_commonchan: only people sharing a channel with her can PM her
 *   +R  enreg   only registered nicks can PM her
 *   +I  hide    her channels stay out of her WHOIS
 *
 * They are sent from the irc.registered listener, before Kiwi joins its channels: plugin
 * listeners run before the core's own handling of that event, which is where the JOINs go out.
 * A user mode lasts as long as the connection, so it is set again at each one.
 *
 * +I is offered to women only, in the view: the Safe place never sets it for anyone else. A mode
 * typed by hand is not ours to refuse (Cory, 19/12).
 */

const MODE_OF = { salons: 'c', enreg: 'R', hide: 'I' };

// What has been sent on each connection, by network id.
let sentByNetwork = {};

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
export function modeChange(sent, wanted) {
    let add = wanted.split('').filter((m) => sent.indexOf(m) === -1).join('');
    let remove = sent.split('').filter((m) => wanted.indexOf(m) === -1).join('');
    return (add ? '+' + add : '') + (remove ? '-' + remove : '');
}

// A new connection starts with none of our modes.
export function connected(net) {
    sentByNetwork[net.id] = '';
}

export function apply(net, wanted, nick) {
    let sent = sentByNetwork[net.id] || '';
    let change = modeChange(sent, wanted);
    if (!change || !net.ircClient || !nick) return;
    net.ircClient.raw('MODE ' + nick + ' ' + change);
    sentByNetwork[net.id] = wanted;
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
