/* global kiwi:true */

/**
 * The dry run: nothing shows, nothing is held or filtered, no server mode is set. Each private
 * message she receives is judged after the fact by the default filters that need no profile of
 * the sender, and what they would have done is counted with simule = 1:
 *
 *   pv_ecarte { filtre: 'sexuel', simule: 1 }  a new conversation opened by a crude message,
 *                                              while the filter would be on (no adult channel
 *                                              open, or always for a minor); once per sender
 *   lien_masque { simule: 1 }                  a message with a link in the opening of a
 *                                              conversation (both sides under 3 messages)
 *
 * What would be kept out anyway (blocked sender, new messages locked) is not counted, nor what
 * always passes (services, bots, known operators). Operators not yet known would cost a WHOIS:
 * the dry run asks nothing, so they count like anyone.
 *
 * The rules arrive in a chunk of their own, loaded after the connection.
 */

import * as measure from './measure.js';
import * as utils from '../utils.js';

const HISTORY_SLACK_MS = 5000;

let rules = null;
let loading = null;
let registeredAt = 0;
let installed = false;

function loadRules(lists) {
    loading = loading || import(/* webpackChunkName: "safespace-rules" */ './rules/index.js')
        .then((mod) => {
            rules = {
                crude: mod.compileCrude(lists && lists.sexuel),
                hasLink: mod.hasLink,
                inOpening: mod.inOpening,
            };
        })
        .catch(() => {
            loading = null; // try again at the next connection
        });
    return loading;
}

function isBlocked(net, nick) {
    let lower = String(nick).toLowerCase();
    return (net.ignored_list || []).some((n) => String(n).toLowerCase() === lower);
}

function alwaysPasses(net, event, exempt) {
    let nick = event.nick.toLowerCase();
    let tags = event.tags || {};
    return exempt.indexOf(nick) !== -1 ||
        tags.bot !== undefined || tags['draft/bot'] !== undefined ||
        utils.isExemptHost(event.hostname) ||
        net.isNickExemptFromPmBlocks(event.nick) === true;
}

/**
 * ctx: { active() → whether the dry run applies to her now, ours(net) → whether net is the Safe
 *        place's network, net() → that network, minor() → whether she is a minor, lists, exempt }
 */
export function start(ctx) {
    registeredAt = Date.now();
    loadRules(ctx.lists);
    if (installed) return;
    installed = true;

    let exempt = (ctx.exempt || []).map((n) => String(n).toLowerCase());
    let urlRegex = kiwi.require('helpers/TextFormatting').urlRegex;

    // By default the crude filter follows her channels: on with no adult channel open, off as
    // soon as one is. A minor has it always on.
    function crudeOn() {
        return ctx.minor() || kiwi.state.pluginASL.universe(ctx.net()) !== 'sexe';
    }

    kiwi.on('irc.message', (event, net) => {
        if (!rules || !ctx.active() || !ctx.ours(net)) return;
        if (event.type !== 'privmsg' && event.type !== 'action') return;
        let client = net.ircClient;
        if (event.from_server || !event.nick || !event.target) return;
        if (!client.caseCompare(event.target, net.nick) || client.caseCompare(event.nick, net.nick)) return;
        if (event.batch || (event.time && event.time < registeredAt - HISTORY_SLACK_MS)) return;
        if (isBlocked(net, event.nick) || alwaysPasses(net, event, exempt)) return;

        let buffer = kiwi.state.getBufferByName(net.id, event.nick);
        if (!buffer) {
            if (kiwi.state.setting('buffers.block_pms')) return; // the lock keeps it out already
            if (crudeOn() && rules.crude.test(event.message)) {
                measure.emitOncePerSender('pv_ecarte', { filtre: 'sexuel', simule: 1 }, event.nick);
            }
        }
        if (rules.hasLink(event.message, urlRegex)) {
            let opening = !buffer || rules.inOpening(
                buffer.getMessages(),
                (m) => client.caseCompare(m.nick || '', event.nick),
                (m) => client.caseCompare(m.nick || '', net.nick)
            );
            if (opening) measure.emit('lien_masque', { simule: 1 });
        }
    });
}
