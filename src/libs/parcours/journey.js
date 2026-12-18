/* global kiwi:true */

/**
 * The first steps of a session, as anonymous events: who wrote to her, how it ended, where she
 * spoke, whether anyone answered, whom and where she found again.
 *
 *   pv_inconnu_recu        someone she has not exchanged with opens a private conversation
 *                          (minutes, salon_commun, expediteur_enregistre: oui | non | inconnu,
 *                          rang_10min)
 *   pv_issue               how that conversation ended (closed tab, or page left):
 *                          bloque > signale > echange > bref > sans_reponse (issue, rang_10min)
 *   salon_prise_de_parole  her first message in a channel this session (salon_vivant, minutes)
 *   salon_reponse          someone mentions her in that channel within REPLY_WINDOW_MIN
 *   premier_echange        her first exchange this session (lieu: prive | salon)
 *   salon_retrouve         she speaks again in a channel she spoke in on another day
 *   relation               a private exchange with someone met on another day
 *
 * rang_10min is how many strangers' conversations reached her in the 10 minutes up to this one,
 * this one included; a conversation keeps the rank it had when it opened. A conversation that a
 * filter keeps from opening never reaches this module, so it is counted after the filters.
 *
 * A stranger's first private message, when she shares no channel with the sender, costs one WHO,
 * to leave bots out (see askSender).
 *
 * Every event goes out as `asl.parcours` { name, props }; the analytics plugin relays it. No
 * nick, channel name or message ever goes into the props.
 *
 * This module listens (and asks one WHO per stranger without a shared channel): nothing
 * elsewhere in the plugin calls it. A block is read from the live ignore state when the
 * conversation ends (whatever the way in: button, card, report, undo, /ignore). A report is
 * the report cooldown starting on that nick, since it only starts once a report has actually
 * gone out.
 *
 * The session starts at the first registration of the page: a reconnection does not start a
 * new one, so the first-of-session events are not sent twice. After each registration, messages
 * are handled only once the WHO burst is over (settle.js), so that shared channels, bots and
 * accounts are known; their times are those of reception.
 */

import * as contacts from './contacts.js';
import { localDate, daysBetween, isDate } from '../activity.js';
import * as utils from '../utils.js';
import * as reportCooldown from '../reportCooldown.js';
import { waitSettled } from './settle.js';

export const EXCHANGE_MIN = 3; // messages from each side (private), from her (channel)
export const REPLY_WINDOW_MIN = 5;
export const LIVE_WINDOW_MIN = 10; // a live channel: LIVE_MIN_SPEAKERS other people spoke
export const LIVE_MIN_SPEAKERS = 5; // in it during the last LIVE_WINDOW_MIN minutes
export const RANK_WINDOW_MIN = 10;
const SALONS_KEY = 'asl_salons';
const SALONS_RETENTION_DAYS = 30;
const MINUTE = 60000;

/**
 * Notes that she spoke in `salon` today, in localStorage { salon: [days] } kept 30 days.
 * Returns true when she had spoken there on an earlier day and not yet today.
 */
export function spokeInSalon(salon, now) {
    let today = localDate(now || new Date());
    let name = String(salon).toLowerCase();
    let salons = {};
    try {
        let raw = JSON.parse(window.localStorage.getItem(SALONS_KEY) || '{}');
        Object.keys(raw || {}).forEach((key) => {
            let days = (Array.isArray(raw[key]) ? raw[key] : []).filter((day) => {
                let age = isDate(day) ? daysBetween(day, today) : -1;
                return age >= 0 && age < SALONS_RETENTION_DAYS;
            });
            if (days.length) salons[key] = days;
        });
    } catch (e) { /* unavailable or corrupt: start over */ }
    let days = salons[name] || [];
    if (days.indexOf(today) !== -1) return false;
    let found = days.some((day) => day < today);
    salons[name] = days.concat(today);
    try {
        window.localStorage.setItem(SALONS_KEY, JSON.stringify(salons));
    } catch (e) {
        return false; // nothing remembered: claim nothing
    }
    return found;
}

// A message field given as a value, or as a function read when the message is handled.
function val(field) {
    return typeof field === 'function' ? field() : field;
}

function issueOf(conv, blocked) {
    if (blocked) return 'bloque';
    if (conv.reported) return 'signale';
    if (conv.exchanged) return 'echange';
    if (conv.outCount > 0) return 'bref';
    return 'sans_reponse';
}

/**
 * The tracker, free of Kiwi. `deps`: emit(name, props), now() in ms, contacts { isKnown,
 * recordExchange }, spokeInSalon(name, date), isBlocked(nick). Conversations are keyed by the other person's
 * lowercased nick, channels by their lowercased name. Messages are handled one after the other
 * (the fingerprints are async); `idle()` resolves once the queue is empty.
 */
export function createJourney(deps) {
    let startedAt = null;
    let convs = new Map();
    let unknownSeen = new Set(); // a stranger counts once per session, however many tabs
    let unknownTimes = []; // when each stranger's conversation reached her, oldest first
    let speakers = new Map(); // channel → Map(other nick → last time)
    let herCount = new Map(); // channel → her messages this session
    let salonsToday = new Set();
    let firstSpeech = null;
    let firstExchange = false;
    let queue = Promise.resolve();

    function emit(name, props) {
        deps.emit(name, props || {});
    }
    function minutes(time) {
        return Math.max(0, Math.floor((time - startedAt) / MINUTE));
    }
    function exchangeOnce(lieu) {
        if (firstExchange) return;
        firstExchange = true;
        emit('premier_echange', { lieu: lieu });
    }
    function rankOf(time) {
        unknownTimes = unknownTimes.filter((t) => time - t < RANK_WINDOW_MIN * MINUTE);
        unknownTimes.push(time);
        return unknownTimes.length;
    }
    function liveSpeakers(channel, time) {
        let seen = speakers.get(channel);
        if (!seen) return 0;
        let count = 0;
        seen.forEach((last) => {
            if (time - last <= LIVE_WINDOW_MIN * MINUTE) count++;
        });
        return count;
    }

    function onChannel(m) {
        let channel = m.key;
        if (!m.self && val(m.bot)) return;
        if (!m.self) {
            let seen = speakers.get(channel) || new Map();
            seen.set(m.nick.toLowerCase(), m.time);
            speakers.set(channel, seen);
            if (m.time < startedAt) return; // history: only tells how live the channel is
            if (firstSpeech && !firstSpeech.replied && firstSpeech.channel === channel &&
                m.highlight && m.time - firstSpeech.time <= REPLY_WINDOW_MIN * MINUTE) {
                firstSpeech.replied = true;
                emit('salon_reponse');
            }
            return;
        }
        if (m.time < startedAt) return;
        if (!firstSpeech) {
            firstSpeech = { channel: channel, time: m.time, replied: false };
            emit('salon_prise_de_parole', {
                salon_vivant: liveSpeakers(channel, m.time) >= LIVE_MIN_SPEAKERS ? 'oui' : 'non',
                minutes: minutes(m.time),
            });
        }
        let count = (herCount.get(channel) || 0) + 1;
        herCount.set(channel, count);
        if (count === EXCHANGE_MIN) exchangeOnce('salon');
        if (!salonsToday.has(channel)) {
            salonsToday.add(channel);
            if (deps.spokeInSalon(channel, new Date(m.time))) emit('salon_retrouve');
        }
    }

    async function onQuery(m) {
        if (m.time < startedAt) return;
        let conv = convs.get(m.key);
        if (conv && conv.bot) return;
        if (val(m.bot)) {
            if (conv) conv.bot = true;
            return;
        }
        if (!conv) {
            conv = {
                nick: m.nick,
                unknown: false,
                inCount: 0,
                outCount: 0,
                exchanged: false,
                reported: false,
            };
            convs.set(m.key, conv);
            if (!m.self && !unknownSeen.has(m.key)) {
                let known = await deps.contacts.isKnown(m.nick, new Date(m.time));
                if (!known && convs.get(m.key) === conv) {
                    // A stranger: ask the server who it is (a bot is nobody's journey).
                    let commun = val(m.salonCommun) || 'inconnu';
                    let who = m.who ? await m.who(commun) : null;
                    if (convs.get(m.key) !== conv) return;
                    if (who && who.bot) {
                        conv.bot = true;
                        return;
                    }
                    let enregistre = val(m.expediteurEnregistre) || 'inconnu';
                    if (enregistre === 'inconnu' && who && who.enregistre) enregistre = who.enregistre;
                    conv.unknown = true;
                    conv.rank = rankOf(m.time);
                    unknownSeen.add(m.key);
                    emit('pv_inconnu_recu', {
                        minutes: minutes(m.time),
                        salon_commun: commun,
                        expediteur_enregistre: enregistre,
                        rang_10min: conv.rank,
                    });
                }
            }
        }
        if (m.self) conv.outCount++; else conv.inCount++;
        if (!conv.exchanged && !deps.isBlocked(m.nick) &&
            conv.inCount >= EXCHANGE_MIN && conv.outCount >= EXCHANGE_MIN) {
            conv.exchanged = true;
            exchangeOnce('prive');
            let before = await deps.contacts.recordExchange(m.nick, new Date(m.time));
            if (before && before.anotherDay && before.firstToday) emit('relation');
        }
    }

    function close(key) {
        let conv = convs.get(key);
        if (!conv) return;
        convs.delete(key);
        if (conv.unknown) {
            emit('pv_issue', { issue: issueOf(conv, deps.isBlocked(conv.nick)), rang_10min: conv.rank });
        }
    }

    function enqueue(fn) {
        queue = queue.then(fn).catch(() => { /* one bad message must not stop the rest */ });
        return queue;
    }

    return {
        registered() {
            if (startedAt === null) startedAt = deps.now();
        },
        // m: { kind: 'channel' | 'query', key, nick, self, time, highlight, bot }, plus for a
        // query from someone else: salonCommun, expediteurEnregistre ('oui' | 'non' | 'inconnu')
        // and who(commun), a promise of { bot, enregistre } or null, called only for a stranger.
        // bot, salonCommun and expediteurEnregistre may be functions, read when the message is
        // handled: after hold(), what the WHO burst brought is known.
        message(m) {
            if (startedAt === null) return queue;
            return enqueue(() => (m.kind === 'channel' ? onChannel(m) : onQuery(m)));
        },
        // Messages wait behind `promise` (the end of the WHO burst), in their order.
        hold(promise) {
            return enqueue(() => promise);
        },
        reported(nick) {
            return enqueue(() => {
                let conv = convs.get(String(nick).toLowerCase());
                if (conv) conv.reported = true;
            });
        },
        close(key) {
            return enqueue(() => close(key));
        },
        // the page is going away: settle every open conversation now, synchronously
        flush() {
            Array.from(convs.keys()).forEach(close);
        },
        idle() {
            return queue;
        },
    };
}

// a private conversation with a service or the moderation bot is not a person writing to her
function isPerson(buffer, net) {
    let user = kiwi.state.getUser(net.id, buffer.name);
    if (user && utils.isExemptHost(user.host)) return false;
    let bot = kiwi.state.getSetting('settings.plugin-asl.reportBot') || '';
    return !bot || !net.ircClient.caseCompare(bot, buffer.name);
}

// Bots (user mode +B) are nobody's journey: neither their private messages nor their lines in a
// channel count. The server tags their messages (IRCv3 bot mode); in a shared channel WHO flags
// them too, as the user card shows. A nick once tagged stays a bot for the session, since her own
// messages to it carry no tag.
const BOT_TAGS = ['bot', 'draft/bot', 'inspircd.org/bot'];

export function isBotSender(user, tags) {
    if (tags && BOT_TAGS.some((tag) => Object.prototype.hasOwnProperty.call(tags, tag))) return true;
    return !!(user && user.hasWhoFlags && user.whoFlags && user.whoFlags.bot);
}

// Is a stranger who opens a private conversation a bot (WHO flag of +B), and is it logged in to an
// account? Sharing a channel with her, Kiwi's channel WHO already tells (or is about to, during
// the burst): wait for its flags. Otherwise, one WHO on the sender. Unanswered within
// WHO_TIMEOUT_MS: null, and the sender counts as a person.
export const WHO_TIMEOUT_MS = 5000;
const FLAGS_POLL_MS = 250;

export function whoAnswer(users, nick, same) {
    let user = (users || []).find((u) => u && u.nick && same(u.nick, nick));
    if (!user) return null;
    let enregistre = 'inconnu';
    if (typeof user.account === 'string') enregistre = user.account ? 'oui' : 'non';
    else if (typeof user.registered === 'boolean') enregistre = user.registered ? 'oui' : 'non';
    return { bot: user.bot === true, enregistre: enregistre };
}

function flagsAnswer(user) {
    let flags = user.whoFlags || {};
    let enregistre = 'inconnu';
    if (user.account || flags.registered === true) enregistre = 'oui';
    else if (flags.registered === false) enregistre = 'non';
    return { bot: flags.bot === true, enregistre: enregistre };
}

function waitFlags(net, nick) {
    return new Promise((resolve) => {
        let waited = 0;
        (function poll() {
            let user = kiwi.state.getUser(net.id, nick);
            if (user && user.hasWhoFlags) {
                resolve(flagsAnswer(user));
            } else if (waited >= WHO_TIMEOUT_MS) {
                resolve(null);
            } else {
                waited += FLAGS_POLL_MS;
                setTimeout(poll, FLAGS_POLL_MS);
            }
        })();
    });
}

function askSender(net, nick, commun) {
    return commun === 'oui' ? waitFlags(net, nick) : whoSender(net, nick);
}

function whoSender(net, nick) {
    return new Promise((resolve) => {
        let timer = setTimeout(() => resolve(null), WHO_TIMEOUT_MS);
        try {
            net.ircClient.who(nick, (event) => {
                clearTimeout(timer);
                resolve(whoAnswer(event && event.users, nick, (a, b) => net.ircClient.caseCompare(a, b)));
            });
        } catch (e) {
            clearTimeout(timer);
            resolve(null);
        }
    });
}

// Does the sender share a channel with her right now? What the server's `+c` (commonchans) checks.
// 'inconnu' while a channel she is in has no user list yet (the NAMES burst is still running).
function salonCommun(net, nick) {
    let channels = net.buffers.filter((b) => b.isChannel() && b.joined);
    if (channels.some((b) => b.hasNick(nick))) return 'oui';
    return channels.some((b) => Object.keys(b.users).length === 0) ? 'inconnu' : 'non';
}

// Is the sender logged in to a services account? What the server's `+R` checks. With account-tag
// every message says it (the tag is there or not); otherwise only a known account can answer.
function expediteurEnregistre(net, nick, tags) {
    let cap = net.ircClient && net.ircClient.network && net.ircClient.network.cap;
    if (cap && cap.isEnabled('account-tag')) {
        return tags && tags.account ? 'oui' : 'non';
    }
    let user = kiwi.state.getUser(net.id, nick);
    return user && user.account ? 'oui' : 'inconnu';
}

function isBlocked(nick) {
    let lower = String(nick).toLowerCase();
    return kiwi.state.networks.some((net) => (net.ignored_list || [])
        .some((n) => String(n).toLowerCase() === lower));
}

// A report request opens the form; the cooldown on that nick starts only once the report has
// gone out. Watch it (read-only) until then, or give up after REPORT_WATCH_MIN.
const REPORT_WATCH_MIN = 30;
let watcher = null;
function watchReport(payload, onReported) {
    let network = payload && payload.network;
    let nick = payload && payload.user && payload.user.nick;
    if (!network || !nick || reportCooldown.isActive(network, nick)) return;
    watcher = watcher || new kiwi.Vue();
    let unwatch = watcher.$watch(() => reportCooldown.isActive(network, nick), (active) => {
        if (!active) return;
        unwatch();
        onReported(nick);
    });
    setTimeout(unwatch, REPORT_WATCH_MIN * MINUTE);
}

export function install() {
    let journey = createJourney({
        emit: (name, props) => kiwi.emit('asl.parcours', { name: name, props: props }),
        now: () => Date.now(),
        contacts: contacts,
        spokeInSalon: spokeInSalon,
        isBlocked: isBlocked,
    });

    kiwi.on('irc.registered', (event, net) => {
        journey.registered();
        journey.hold(waitSettled(net, false));
    });

    let bots = new Set();
    function isBot(net, nick, tags) {
        let key = String(nick).toLowerCase();
        if (bots.has(key)) return true;
        if (!isBotSender(kiwi.state.getUser(net.id, nick), tags)) return false;
        bots.add(key);
        return true;
    }

    kiwi.on('message.new', (payload) => {
        let message = payload && payload.message;
        let buffer = payload && payload.buffer;
        if (!message || !buffer || message.ignore || !message.nick) return;
        if (message.type !== 'privmsg' && message.type !== 'action') return;
        let net = buffer.getNetwork();
        if (!net || !net.nick) return;
        let self = net.ircClient.caseCompare(message.nick, net.nick);
        if (buffer.isChannel()) {
            journey.message({
                kind: 'channel',
                key: buffer.name.toLowerCase(),
                nick: message.nick,
                self: self,
                time: message.time,
                highlight: !!message.isHighlight,
                bot: self ? false : () => isBot(net, message.nick, message.tags),
            });
        } else if (buffer.isQuery() && isPerson(buffer, net) &&
            !net.ircClient.caseCompare(buffer.name, net.nick)) {
            let tags = self ? null : message.tags;
            journey.message({
                kind: 'query',
                key: buffer.name.toLowerCase(),
                nick: buffer.name,
                self: self,
                time: message.time,
                highlight: false,
                bot: () => isBot(net, buffer.name, tags),
                salonCommun: self ? undefined : () => salonCommun(net, message.nick),
                expediteurEnregistre: self ? undefined : () => expediteurEnregistre(net, message.nick, tags),
                who: self ? undefined : (commun) => askSender(net, message.nick, commun).then((who) => {
                    if (who && who.bot) bots.add(message.nick.toLowerCase());
                    return who;
                }),
            });
        }
    });

    kiwi.on('buffer.close', (payload) => {
        let buffer = payload && payload.buffer;
        if (buffer && buffer.isQuery()) journey.close(buffer.name.toLowerCase());
    });

    kiwi.on('asl.protect.report', (payload) => watchReport(payload, journey.reported));

    window.addEventListener('pagehide', () => journey.flush());
}
