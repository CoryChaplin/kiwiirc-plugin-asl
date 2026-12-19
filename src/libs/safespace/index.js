/* global kiwi:true */

/**
 * The Safe place: protection of private messages, behind a single switch (safeSpace.mode in the
 * plugin config). plugin.js only calls installSafeSpace(kiwi); with the mode off it returns at
 * once, with no listener and nothing mounted.
 *
 *   exposure.js    who gets what: the group and the capabilities (the only reader of the mode)
 *   assignment.js  the half each newcomer is drawn into, stored next to the ident
 *   measure.js     the events, and the group the analytics relay adds to them
 *   dry.js         the dry run: the default filters judged after the fact, counted, not applied
 *   rules/         the rules, a chunk loaded on demand
 *   settings.js    her settings: what she chose, else the preset of her group
 *   serverModes.js the settings the server enforces (+c, +R, +I), set at each connection
 *   senderNotes.js the sender's side of a server refusal, one note per series
 */

import * as config from '../../config.js';
import { ownAsl } from '../stateApi.js';
import { loadIdentMeta, readIdentMetaNow } from '../parcours/identMeta.js';
import { exposure, isNewcomer, isMinor, MODES } from './exposure.js';
import { assignmentOf } from './assignment.js';
import * as measure from './measure.js';
import * as dry from './dry.js';
import * as settings from './settings.js';
import * as serverModes from './serverModes.js';
import * as senderNotes from './senderNotes.js';

// The dry run draws under a bet of its own, so the real draw starts from scratch.
export const DRY_BET = 'safe_space_dry';

function identOf(net) {
    let ident = net && net.username;
    return (ident && ident.length === 11) ? ident : null;
}

function isWoman(net) {
    let asl = ownAsl(net);
    return !!(asl && asl.s === '_female');
}

function forcedFromUrl() {
    try {
        return new URLSearchParams(window.location.search).get('safespace');
    } catch (e) {
        return null;
    }
}

export function installSafeSpace() {
    let cfg = config.getSetting('safeSpace') || {};
    if (MODES.indexOf(cfg.mode) < 1) return; // off, missing or unknown

    let trial = {
        id: cfg.mode === 'dry' ? DRY_BET : ((cfg.trial && cfg.trial.id) || ''),
        split: cfg.trial && cfg.trial.split,
    };
    let switches = { mode: cfg.mode, launchedAt: cfg.launchedAt, allowForce: !!cfg.allowForce };
    let forced = cfg.allowForce ? forcedFromUrl() : null;
    let current = { groupe: null, caps: null, minor: false };

    measure.install(() => current.groupe);
    senderNotes.install(() => !!(current.caps && current.caps.senderNotes));

    // `nick`: at registration Kiwi has not stored our nick on the network yet.
    function decide(net, ident, meta, nick) {
        let born = meta ? meta.born : null;
        let asl = ownAsl(net);
        let age = asl ? asl.a : null;
        let assignment = null;
        if (cfg.mode !== 'all' && !isMinor(age) && isNewcomer(born, cfg.launchedAt)) {
            assignment = assignmentOf(ident, meta, trial);
        }
        let result = exposure(switches, { identBirth: born, age: age, assignment: assignment, forced: forced });
        current = { groupe: result.groupe, caps: result.caps, minor: result.groupe === 'mineur' };

        let get = (key) => settings.get(key, current.caps.preset);
        let wanted = current.caps.serverModes ? serverModes.wantedModes(get, isWoman(net)) : '';
        serverModes.apply(net, wanted, nick || net.nick);

        if (current.caps.rulesSimulated) {
            dry.start({
                active: () => !!(current.caps && current.caps.rulesSimulated),
                minor: () => current.minor,
                lists: cfg.lists,
                exempt: cfg.exempt,
            });
        }
    }

    // Read again at each registration: the declared age is only known once connected, and a
    // reconnection may come with another profile. Everything up to the server modes runs before
    // the first await, so the modes leave before Kiwi joins its channels. The record is read from
    // the tiers that answer at once; only when they have lost it are the slower ones awaited, and
    // the decision taken again with what they hold.
    kiwi.on('irc.registered', (event, net) => {
        let ident = identOf(net);
        let meta = ident ? readIdentMetaNow(ident) : null;
        serverModes.connected(net);
        decide(net, ident, meta, event.nick);
        if (ident && !meta) {
            loadIdentMeta(ident)
                .then((found) => found && decide(net, ident, found))
                .catch(() => {});
        }
    });
}
