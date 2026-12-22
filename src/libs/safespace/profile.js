/* global kiwi:true */

/**
 * What can be known about a stranger who writes to her, asked once and shared: the newcomers'
 * journey (is it a bot, is it registered) and the Safe place's gate (age, gender, operator, the
 * channels it is in) read the same answer.
 *
 *   senderProfile(net, nick, { channels }) → Promise<profile | null>
 *   profile: { asl, realname, account, registered, bot, operator, channels }
 *     asl         plugin-asl's reading of the realname ({ a, s, l }), or null when it has none
 *     account     string ('' when logged out), or null when the server did not say
 *     registered  true / false, or null when unknown
 *     operator    true / false, or null when unknown (no WHO nor WHOIS on him yet: a JOIN does not say)
 *     channels    the channel names it is in, or null when not asked or not visible
 *
 * The profile is read from Kiwi's state as it is now, without a request. A user is known once
 * plugin-asl has read its realname (user.asl, set at JOIN with extended-join, at WHO and WHOIS)
 * or its WHO flags are in; operator, bot and registered are put on the user at the source
 * (plugin.js). Sharing a channel with her but not known yet (her own burst, before the channel
 * WHO answers): awaited. Not in a shared channel and not known: one WHO fills the state, then it
 * is read. A WHOIS only when the channels are needed (the universe filter); it comes with the
 * rules chunk (rules/whois.js, useWhois), since only the gate asks for it. Unanswered within
 * TIMEOUT_MS: null, which is a failure to read, not an empty profile.
 *
 * A request in flight or answered less than REUSE_MS ago is reused: the gate asks first (before
 * the message is shown), the journey asks again once it is.
 */

export const TIMEOUT_MS = 5000;
const POLL_MS = 250;
const REUSE_MS = 60000;

let asked = new Map(); // net.id|nick → { at, channels, promise }
let whois = null; // (net, nick, request) → Promise: brought by the rules chunk, the only one to need it

// Does the sender share a channel with her right now? What the server's `+c` (commonchans)
// checks. 'inconnu' while a channel she is in has no user list yet (the NAMES burst is running).
export function salonCommun(net, nick) {
    let channels = net.buffers.filter((b) => b.isChannel() && b.joined);
    if (channels.some((b) => b.hasNick(nick))) return 'oui';
    return channels.some((b) => Object.keys(b.users).length === 0) ? 'inconnu' : 'non';
}

function sharedChannels(net, nick) {
    return net.buffers.filter((b) => b.isChannel() && b.joined && b.hasNick(nick)).map((b) => b.name);
}

// plugin-asl has read its realname (the key is set, its value may be null), or a WHO answered.
function isKnown(user) {
    return !!user && (Object.prototype.hasOwnProperty.call(user, 'asl') || user.hasWhoFlags === true);
}

// Kiwi keeps the WHOIS's operator line in user.whois; user.operator is never set by the core.
function operatorOf(user) {
    let flags = user.whoFlags || {};
    let whoisSays = !!(user.hasWhois && user.whois && user.whois.operator);
    if (flags.operator === true || whoisSays || user.operator) return true;
    return (typeof flags.operator === 'boolean' || user.hasWhois) ? false : null;
}

function fromState(user, channels) {
    let flags = user.whoFlags || {};
    let account = typeof user.account === 'string' && user.account ? user.account : null;
    return {
        asl: user.asl || null,
        realname: user.realname || '',
        account: account,
        registered: account ? true : (typeof flags.registered === 'boolean' ? flags.registered : null),
        bot: flags.bot === true,
        operator: operatorOf(user),
        channels: channels || null,
    };
}

export function request(send, parse) {
    return new Promise((resolve) => {
        let timer = setTimeout(() => resolve(null), TIMEOUT_MS);
        try {
            send((event) => {
                clearTimeout(timer);
                resolve(parse(event));
            });
        } catch (e) {
            clearTimeout(timer);
            resolve(null);
        }
    });
}

function userOf(net, nick) {
    return kiwi.state.getUser(net.id, nick);
}

// Not in the state: a WHO fills it (Kiwi and plugin.js handle the answer before its callback).
function who(net, nick) {
    let same = (a, b) => net.ircClient.caseCompare(a, b);
    return request((done) => net.ircClient.who(nick, done), (event) => {
        let answered = ((event && event.users) || []).some((u) => u && u.nick && same(u.nick, nick));
        let user = answered && userOf(net, nick);
        return isKnown(user) ? fromState(user, null) : null;
    });
}

function waitKnown(net, nick, channels) {
    return new Promise((resolve) => {
        let waited = 0;
        (function poll() {
            let user = userOf(net, nick);
            if (isKnown(user)) {
                resolve(fromState(user, channels));
            } else if (waited >= TIMEOUT_MS) {
                resolve(null);
            } else {
                waited += POLL_MS;
                setTimeout(poll, POLL_MS);
            }
        })();
    });
}

// `isHot(channelName)`: when given, a shared adult channel answers the universe without a WHOIS.
function ask(net, nick, needs) {
    let shared = salonCommun(net, nick) === 'oui' ? sharedChannels(net, nick) : null;
    let hotShared = !!(shared && needs.isHot && shared.some(needs.isHot));
    if (needs.channels && !hotShared && whois) {
        // The WHOIS answers the channels and the flags; age and gender are read in the state it filled.
        return whois(net, nick, request).then((profile) => {
            let user = profile && userOf(net, nick);
            return profile && Object.assign(profile, { asl: (user && user.asl) || null });
        });
    }
    let channels = needs.channels && hotShared ? shared : null;
    let user = userOf(net, nick);
    if (isKnown(user)) return Promise.resolve(fromState(user, channels));
    return shared ? waitKnown(net, nick, channels) : who(net, nick);
}

/**
 * Is he an operator? Asked by the gate before keeping out someone the state knows without
 * knowing that (he came after her channel's WHO): one WHO, then the state. true / false, or null
 * without an answer.
 */
export function confirmOperator(net, nick) {
    return who(net, nick).then((profile) => (profile ? profile.operator === true : null));
}

export function useWhois(fn) {
    whois = fn;
}

export function senderProfile(net, nick, needs) {
    let wants = needs || {};
    let key = net.id + '|' + String(nick).toLowerCase();
    let now = Date.now();
    let known = asked.get(key);
    if (known && now - known.at < REUSE_MS && (known.channels || !wants.channels)) {
        return known.promise;
    }
    let promise = ask(net, nick, wants);
    asked.set(key, { at: now, channels: !!(wants.channels && whois), promise: promise });
    // A failure is not kept: the next message asks again.
    promise.then((profile) => {
        if (!profile && asked.get(key) && asked.get(key).promise === promise) asked.delete(key);
    });
    return promise;
}
