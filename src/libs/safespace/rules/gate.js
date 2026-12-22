/**
 * The gate's engine: for a stranger who opens a conversation with her, pass at once, or hold the
 * message (no buffer, no sound, no unread count) until a verdict, then put it back or drop it.
 *
 * It sees what the gate's listener let through (safespace/gate.js): a private line to her, from
 * someone with no open conversation, the lock open. It lets pass, untouched: services and exempt
 * nicks, declared bots, exempt hosts, a blocked person (Kiwi's ignore list drops it, uncounted),
 * operators Kiwi already knows, CTCP other than ACTION.
 *
 *   line(command, event, net) → true when the line is held or dropped (mark it handled)
 *   queued(command, event, net, raw, at)  a line held by the listener before the chunk came
 *   history(net, name, lines, limit) → Promise<'passe' | 'ecarte:<filtre>'>  a conversation a
 *       bouncer kept while she was away (safespace/catchup.js)
 *
 * - A sender already kept out this session (by nick, by account when registered, or by ident
 *   when it is an irception ident: a /nick does not get it through) is dropped. The account comes
 *   from the message's account tag when the server sends it, else from the profile asked.
 * - Lines that come while a verdict is awaited are held with the first; a keystroke is dropped.
 * - No filter needs the profile and the text passes: pass, without asking anything.
 * - Otherwise one profile is asked (safespace/profile.js). Unanswered within the timeout: pass;
 *   that is a failure to read, not an empty profile.
 * - A sender to keep out whose operator status is unknown (the state knows him from a JOIN
 *   only) is confirmed by one WHO first (PRD 032-04 REQ-041): an operator passes.
 *
 * A conversation kept by a bouncer (PRD 032-01 REQ-029) is judged as an opening when its history
 * reaches its start and holds nothing from her: on the stranger's first line, the profile asked
 * now. He is often gone by then: an unread profile judges the text alone, which never needed it.
 * A sender kept out, live or so, has his conversation deleted on the bouncer (ctx.dropBuffer).
 *
 * The verdict is rules/verdict.js. A passed sender is not remembered: its conversation is open,
 * the gate no longer sees it. When the crude filter turns on or off (she opens her first adult
 * channel, leaves her last one) or she changes a setting, the senders kept out are judged again
 * at their next message; what was dropped stays dropped.
 *
 * ctx: { settings() → { genres, age, univers, universEnreg, mots: [], motsAction, sexuelOn,
 *        minor }, crudeList, exempt, kiwi, profile(net, nick, needs) → Promise,
 *        confirmOperator(net, nick) → Promise<true | false | null>,
 *        isExemptHost(host), release(net, { nick, line }),
 *        pvEcarte(filtre, nick), forget(filtre | null), dropBuffer(net, nick), timeoutMs,
 *        urlRegex, sharesChannel(net, nick, channel) → boolean, counters (tests) }
 *
 * The links filter (PRD 032-02) judges the opening text for a given sender, since a channel only
 * counts when she does not share it with him: filters(net, nick) brings it, filters() does not.
 */

import { compileCrude } from './crude.js';
import { verdict, textVerdict, needsProfile, personFilters, genreOf, ageOf, universeOfChannels } from './verdict.js';
import { opensWithLink } from './links.js';
import { createCounters } from './counters.js';

const IDENT_LENGTH = 11;
const BOT_TAGS = ['bot', 'draft/bot', 'inspircd.org/bot'];

function same(a, b) {
    return String(a || '').toLowerCase() === String(b || '').toLowerCase();
}

// A game's TAGMSG carries its state in a client tag (`+kiwiirc.com/<game>`) as JSON.
function isInvite(tags) {
    return Object.keys(tags).some((t) => t.indexOf('+kiwiirc.com/') === 0 && String(tags[t]).charAt(0) === '{');
}

// Put back with the time it arrived, so the conversation shows it at its first hour.
export function withTime(raw, at) {
    if (/^@(?:[^ ]*;)?time=/.test(raw)) return raw;
    let stamp = 'time=' + new Date(at).toISOString();
    return raw.charAt(0) === '@' ? '@' + stamp + ';' + raw.slice(1) : '@' + stamp + ' ' + raw;
}

function accountKey(net, account) {
    return typeof account === 'string' && account && account !== '*' ? net.id + '|' + account.toLowerCase() : null;
}

function identKey(net, ident) {
    let clean = String(ident || '').replace(/^~/, '');
    return clean.length === IDENT_LENGTH ? net.id + '|' + clean : null;
}

export function createGate(ctx) {
    let kiwi = ctx.kiwi;
    let counters = ctx.counters || createCounters();
    let crude = compileCrude(ctx.crudeList);
    let masked = { source: null, matcher: null };
    let refused = new Map(); // 'n:' + key | 'a:' + account key | 'i:' + ident key → filtre
    let held = new Map(); // key → { lines, timer }
    let crudeWasOn = null;

    // With net and nick, the links filter for that sender; without, the text filters the masks use.
    function filters(net, nick) {
        let s = ctx.settings();
        let words = Array.isArray(s.mots) ? s.mots : [];
        let source = words.join('\n');
        if (source !== masked.source) {
            masked = { source: source, matcher: words.length ? compileCrude(words) : null };
        }
        let crudeOn = !!(s.sexuelOn || s.minor);
        if (crudeWasOn !== null && crudeOn !== crudeWasOn) forget('sexuel');
        crudeWasOn = crudeOn;
        return {
            genres: s.genres,
            age: s.age,
            univers: s.univers,
            universEnreg: s.universEnreg,
            mots: masked.matcher,
            sexuel: crudeOn ? crude : null,
            liens: (s.liens || s.minor) && net ? {
                test: (text) => opensWithLink(text, ctx.urlRegex, (channel) => ctx.sharesChannel(net, nick, channel)),
            } : null,
            minor: !!s.minor,
        };
    }

    function forget(filtre) {
        Array.from(refused.keys()).forEach((k) => {
            if (filtre === null || refused.get(k) === filtre) refused.delete(k);
        });
        ctx.forget(filtre);
    }

    function isHot(name) {
        return kiwi.state.pluginASL.hotChannels.has(String(name).replace(/^#/, '').toLowerCase());
    }

    function passesUntouched(event, net) {
        let tags = event.tags || {};
        let exempt = ctx.exempt.concat(kiwi.state.setting('buffers.block_pms_exempt') || []);
        return event.nick.indexOf('.') !== -1 ||
            exempt.some((n) => same(n, event.nick)) ||
            BOT_TAGS.some((t) => Object.prototype.hasOwnProperty.call(tags, t)) ||
            ctx.isExemptHost(event.hostname) ||
            (net.ignored_list || []).some((n) => same(n, event.nick)) ||
            net.isNickExemptFromPmBlocks(event.nick) === true;
    }

    function infoOf(command, event, net, raw, at) {
        if (passesUntouched(event, net)) return null;
        let text = command === 'TAGMSG' ? null : String((event.params || [])[1] || '');
        if (text && text.charAt(0) === '\x01' && text.indexOf('\x01ACTION ') !== 0) return null;
        let invite = command === 'TAGMSG' && isInvite(event.tags || {});
        return {
            key: net.id + '|' + event.nick.toLowerCase(),
            nick: event.nick,
            ident: event.ident,
            account: (event.tags || {}).account,
            text: text,
            typing: command === 'TAGMSG' && !invite,
            line: withTime(raw, at),
        };
    }

    function dropped(net, info, filtre) {
        if (ctx.dropBuffer) ctx.dropBuffer(net, info.nick);
        ctx.pvEcarte(filtre, info.nick);
        counters.count(filtre, info.nick);
        if (filtre === 'mots' && ctx.settings().motsAction === 'bloquer') {
            let user = kiwi.state.getUser(net.id, info.nick) ||
                kiwi.state.addUser(net, { nick: info.nick, username: info.ident || '' });
            kiwi.emit('asl.protect.block', { network: net, user: user, silent: true });
        }
    }

    function senderOf(profile) {
        let asl = profile.asl; // plugin-asl's reading, from the state (safespace/profile.js)
        return {
            gender: genreOf(asl && asl.s),
            age: ageOf(asl && asl.a),
            universe: universeOfChannels(profile.channels, isHot),
            registered: profile.registered === true,
            operator: !!profile.operator,
        };
    }

    function knownFilter(net, info, account) {
        let ik = identKey(net, info.ident);
        let ak = accountKey(net, account);
        return refused.get('n:' + info.key) || (ak && refused.get('a:' + ak)) || (ik && refused.get('i:' + ik));
    }

    function remember(net, info, account, filtre) {
        refused.set('n:' + info.key, filtre);
        let ak = accountKey(net, account);
        if (ak) refused.set('a:' + ak, filtre);
        let ik = identKey(net, info.ident);
        if (ik) refused.set('i:' + ik, filtre);
    }

    function settle(net, key, result, account) {
        let entry = held.get(key);
        if (!entry) return;
        held.delete(key);
        clearTimeout(entry.timer);
        if (result === 'passe') {
            entry.lines.forEach((info) => !info.history && ctx.release(net, info));
        } else {
            let filtre = result.slice('ecarte:'.length);
            let first = entry.lines[0];
            remember(net, first, account || first.account, filtre);
            dropped(net, first, filtre);
        }
        entry.waiters.forEach((w) => w(result));
    }

    // No profile: a live opening passes; a kept one is judged on its text.
    function unread(net, entry) {
        let first = entry.lines[0];
        return first.history ? verdict(filters(net, first.nick), null, first.text) : 'passe';
    }

    // waiter(result): told the verdict of a held sender ('passe' | 'ecarte:<filtre>').
    function judge(net, info, waiter) {
        let f = filters(net, info.nick);
        let known = knownFilter(net, info, info.account);
        if (known) {
            remember(net, info, info.account, known);
            if (ctx.dropBuffer) ctx.dropBuffer(net, info.nick);
            if (waiter) waiter('ecarte:' + known);
            return 'drop';
        }
        let entry = held.get(info.key);
        if (entry) {
            if (info.typing) return 'drop';
            if (waiter) entry.waiters.push(waiter);
            if (!info.history) entry.lines.push(info);
            return 'hold';
        }
        if (info.typing) return 'pass';

        let needs = needsProfile(f);
        if (!needs && !textVerdict(f, info.text)) return 'pass';

        entry = { lines: [info], timer: null, waiters: waiter ? [waiter] : [] };
        held.set(info.key, entry);
        entry.timer = setTimeout(() => settle(net, info.key, unread(net, entry)), ctx.timeoutMs);
        ctx.profile(net, info.nick, { channels: personFilters(f).univers, isHot: isHot })
            .then((profile) => {
                if (held.get(info.key) !== entry) return;
                if (!profile) {
                    settle(net, info.key, unread(net, entry));
                    return;
                }
                // Kept out under another nick and ident, same account: no new count.
                let known = knownFilter(net, info, profile.account);
                if (known) {
                    held.delete(info.key);
                    clearTimeout(entry.timer);
                    remember(net, info, profile.account, known);
                    if (ctx.dropBuffer) ctx.dropBuffer(net, info.nick);
                    entry.waiters.forEach((w) => w('ecarte:' + known));
                    return;
                }
                // Judged with her settings as they are now, on the opening message.
                let result = verdict(filters(net, info.nick), senderOf(profile), entry.lines[0].text);
                if (result === 'passe' || profile.operator !== null || !ctx.confirmOperator) {
                    settle(net, info.key, result, profile.account);
                    return;
                }
                // Kept out, but whether he is an operator is not known: one WHO before acting.
                ctx.confirmOperator(net, info.nick).then((operator) => {
                    if (held.get(info.key) !== entry) return;
                    settle(net, info.key, operator === true ? 'passe' : result, profile.account);
                }, () => held.get(info.key) === entry && settle(net, info.key, result, profile.account));
            }, () => settle(net, info.key, unread(net, entry)));
        return 'hold';
    }

    // The stranger's first line that says something: a CTCP other than ACTION does not.
    function openingLine(lines) {
        return lines.find((l) => {
            let text = String((l.params || [])[1] || '');
            return l.command === 'PRIVMSG' && (text.charAt(0) !== '\x01' || text.indexOf('\x01ACTION ') === 0);
        }) || lines[0];
    }

    return {
        line(command, event, net) {
            let info = infoOf(command, event, net, event.raw, Date.now());
            return !!info && judge(net, info) !== 'pass';
        },
        queued(command, event, net, raw, at) {
            let info = infoOf(command, event, net, raw, at);
            if (!info || judge(net, info) === 'pass') ctx.release(net, { nick: event.nick, line: raw });
        },
        /**
         * lines: the conversation's history as the bouncer sent it, oldest first (parsed lines:
         * command, nick, ident, hostname, params, tags, raw), or null when it could not be read.
         * Judged only when it goes back to the start (fewer than `limit` lines) and every line is
         * the stranger's: one from anyone else is hers, under a nick she had then.
         */
        history(net, name, lines, limit) {
            if (!lines || !lines.length || lines.length >= limit) return Promise.resolve('passe');
            if (lines.some((l) => !same(l.nick, name))) return Promise.resolve('passe');
            let first = openingLine(lines);
            let info = infoOf(first.command, first, net, first.raw || '', Date.now());
            if (!info) return Promise.resolve('passe');
            info.history = true;
            return new Promise((resolve) => {
                if (judge(net, info, resolve) === 'pass') resolve('passe');
            });
        },
        counts: () => counters.counts(),
        // The text filters as they are now, for the masks inside an open conversation.
        filters: () => filters(),
        // She changed a setting: every sender kept out is judged again.
        reset: () => forget(null),
    };
}
