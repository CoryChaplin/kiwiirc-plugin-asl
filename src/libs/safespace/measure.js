/* global kiwi:true */

/**
 * The Safe place's events go out like the newcomers' journey: as `asl.parcours` { name, props },
 * relayed to analytics by the analytics plugin. No nick, ident, channel name or message ever goes
 * into the props.
 *
 * The group is not put on each event here: the analytics relay reads it, once, when it sends any
 * journey or Safe place event, through kiwi.state.pluginASL.safeSpace.groupe(). That getter
 * exists only when the Safe place is installed (mode other than off).
 *
 * `on()`: false where the Safe place is not measured (a connection through a bouncer, PRD 032-01
 * REQ-030: each of her clients would send the same event). Nothing goes out then.
 */

let sent = new Set();
let on = () => true;

export function install(groupeOf, measured) {
    kiwi.state.pluginASL.safeSpace = Object.freeze({ groupe: groupeOf });
    if (measured) on = measured;
}

export function emit(name, props) {
    if (!on()) return;
    kiwi.emit('asl.parcours', { name: name, props: props || {} });
}

// A verdict on a sender is counted once per session, however many messages follow. The nick is
// only a key in this page's memory.
export function emitOncePerSender(name, props, nick) {
    let key = [name, props.filtre || '', String(nick).toLowerCase()].join('|');
    if (sent.has(key)) return;
    sent.add(key);
    emit(name, props);
}

// When a filter's state changes, the senders it kept out are judged again: their next verdict
// counts anew.
export function forgetVerdicts(name, filtre) {
    let prefix = name + '|' + filtre + '|';
    Array.from(sent).forEach((key) => {
        if (key.indexOf(prefix) === 0) sent.delete(key);
    });
}
