/* global kiwi:true */

/**
 * What can be known about a stranger who writes to her, asked once and shared: the newcomers'
 * journey (is it a bot, is it registered) and the Safe place's gate (age, gender, operator, the
 * channels it is in) read the same answer.
 *
 *   senderProfile(net, nick, { channels }) → Promise<profile | null>
 *   profile: { realname, account, registered, bot, operator, channels }
 *     account     string ('' when logged out), or null when the server did not say
 *     registered  true / false, or null when unknown
 *     channels    the channel names it is in, or null when not asked or not visible
 *
 * Sharing a channel with her, Kiwi's channel WHO already tells (or is about to, during the
 * burst): its flags are awaited, no request is sent. Otherwise one WHO. A WHOIS only when the
 * channels are needed (the universe filter), and it answers everything a WHO would; it comes with
 * the rules chunk (rules/whois.js, useWhois), since only the gate asks for it. Unanswered
 * within TIMEOUT_MS: null, which is a failure to read, not an empty profile.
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

function registeredOf(account, flag) {
    if (typeof account === 'string') return account !== '';
    return typeof flag === 'boolean' ? flag : null;
}

function fromWho(member) {
    let account = typeof member.account === 'string' ? member.account : null;
    return {
        realname: member.real_name || '',
        account: account,
        registered: registeredOf(account, member.registered),
        bot: member.bot === true,
        operator: member.operator === true,
        channels: null,
    };
}

function fromState(user, channels) {
    let flags = user.whoFlags || {};
    let account = typeof user.account === 'string' && user.account ? user.account : null;
    return {
        realname: user.realname || '',
        account: account,
        registered: account ? true : (typeof flags.registered === 'boolean' ? flags.registered : null),
        bot: flags.bot === true,
        operator: flags.operator === true || !!user.operator,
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

function who(net, nick) {
    let same = (a, b) => net.ircClient.caseCompare(a, b);
    return request((done) => net.ircClient.who(nick, done), (event) => {
        let member = ((event && event.users) || []).find((u) => u && u.nick && same(u.nick, nick));
        return member ? fromWho(member) : null;
    });
}

function waitFlags(net, nick, channels) {
    return new Promise((resolve) => {
        let waited = 0;
        (function poll() {
            let user = kiwi.state.getUser(net.id, nick);
            if (user && user.hasWhoFlags) {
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
    if (needs.channels) {
        if (shared && needs.isHot && shared.some(needs.isHot)) return waitFlags(net, nick, shared);
        if (whois) return whois(net, nick, request);
    }
    return shared ? waitFlags(net, nick, null) : who(net, nick);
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
