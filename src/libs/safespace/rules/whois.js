/**
 * A stranger's profile from a WHOIS, for the universe filter (the only one that needs the
 * channels it is in). Lives in the rules chunk; safespace/profile.js asks it through useWhois.
 */

const PREFIXES = /^[~&@%+]+/;

export function fromWhois(event) {
    let account = typeof event.account === 'string' ? event.account : null;
    let channels = String(event.channels || '').split(/\s+/).filter(Boolean)
        .map((name) => name.replace(PREFIXES, ''));
    return {
        realname: event.real_name || '',
        account: account,
        registered: account === null ? null : account !== '',
        bot: !!event.bot,
        operator: !!event.operator,
        channels: channels.length ? channels : null,
    };
}

// request(send, parse): profile.js's, with its timeout.
export function whoisProfile(net, nick, request) {
    return request((done) => net.ircClient.whois(nick, done), (event) => {
        return event && !event.error ? fromWhois(event) : null;
    });
}
