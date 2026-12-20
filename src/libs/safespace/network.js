/**
 * The network the Safe place lives on (PRD 032-01 REQ-026): safeSpace.network in the config.
 *
 * It is told by the name the SERVER declares (NETWORK in its 005), never by net.name: behind
 * KiwiBNC, net.name is the name the user gave the network in the bouncer, which is free.
 *
 * The 005 comes after the 001, where Kiwi joins its channels and the server modes must already
 * have left. Until the server has declared its name:
 *   - a direct connection counts as ours: the webchat only connects to its own network. The
 *     decision taken then is confirmed or withdrawn when the name arrives;
 *   - a bouncer connection does not: the bouncer has joined the channels already, so waiting
 *     costs nothing.
 */

// irc-framework's name until the server has declared one.
const UNDECLARED = 'Network';

let wanted = '';

export function configure(name) {
    wanted = String(name || '').toLowerCase();
}

// The name the server declared, or null before its 005.
export function declaredName(net) {
    let name = net && net.ircClient && net.ircClient.network && net.ircClient.network.name;
    return name && name !== UNDECLARED ? name : null;
}

/**
 * Whether the connection goes through a bouncer. KiwiBNC's own webchat sets bncnetid at the
 * MOTD only, after the 001: the bouncer capability, offered during CAP negotiation, says it
 * earlier.
 */
export function isBouncer(net) {
    if (!net) return false;
    if (net.is_bnc || (net.connection && net.connection.bncnetid)) return true;
    let cap = net.ircClient && net.ircClient.network && net.ircClient.network.cap;
    return !!(cap && ((cap.isEnabled && cap.isEnabled('bouncer')) ||
        (cap.available && cap.available.has && cap.available.has('bouncer'))));
}

// true: ours · false: another network · null: not known yet (a bouncer before its 005).
export function verdictOf(net) {
    if (!net) return false;
    let name = declaredName(net);
    if (name) return !!wanted && name.toLowerCase() === wanted;
    return isBouncer(net) ? null : true;
}

export function isSafeSpaceNetwork(net) {
    return verdictOf(net) === true;
}
