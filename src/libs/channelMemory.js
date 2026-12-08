/**
 * Remember the channels the user leaves or takes back once connected, so
 * irception stops recommending a channel she left — on the welcome screen
 * and on the irception form of www.europnet.org alike.
 *
 * - She leaves a channel (/part, closing its tab…): our own PART comes back
 *   from the server → irception /remove + local removedChannels.
 * - She joins a channel herself (/join, a link, the channel list…): our own
 *   JOIN → irception /unremove + local removedChannels.
 *
 * The channels Kiwi rejoins by itself on (re)connection are not her doing:
 * they are noted when the network registers and their JOIN is skipped,
 * otherwise reconnecting would take back a channel she removed on the
 * irception form. Kicks are not PARTs and are left alone. Behind a bouncer
 * the JOINs are replayed, so nothing is recorded there.
 */

/* global kiwi:true */

import * as irceptionApi from './irceptionApi.js';
import { setChannelRemoved } from './welcomeStorage.js';

// network id → lowercased names of the channels it rejoined by itself
const autoJoined = new Map();

function isSelf(net, nick) {
    return !!nick && !!net.nick && net.ircClient.caseCompare(nick, net.nick);
}

function isTracked(net, event) {
    return !net.is_bnc && !net.connection.bncnetid
        && !!event.channel && isSelf(net, event.nick);
}

export function install() {
    kiwi.on('irc.registered', (event, net) => {
        let names = new Set();
        net.buffers.forEach((buffer) => {
            if (buffer.isChannel() && buffer.enabled) {
                names.add(buffer.name.toLowerCase());
            }
        });
        autoJoined.set(net.id, names);
    });

    kiwi.on('irc.part', (event, net) => {
        if (!isTracked(net, event)) return;
        let names = autoJoined.get(net.id);
        if (names) names.delete(event.channel.toLowerCase());
        setChannelRemoved(net, event.channel, true);
        irceptionApi.removeChannel(event.channel);
    });

    kiwi.on('irc.join', (event, net) => {
        if (!isTracked(net, event)) return;
        let lower = event.channel.toLowerCase();
        let names = autoJoined.get(net.id);
        if (!names) {
            names = new Set();
            autoJoined.set(net.id, names);
        }
        if (names.has(lower)) return;
        // From now on a JOIN for it (rejoin after a kick…) is not news
        names.add(lower);
        setChannelRemoved(net, event.channel, false);
        irceptionApi.unremoveChannel(event.channel);
    });
}
