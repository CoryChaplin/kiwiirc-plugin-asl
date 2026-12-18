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
 */

import * as config from '../../config.js';
import { ownAsl } from '../stateApi.js';
import { loadIdentMeta } from '../parcours/identMeta.js';
import { exposure, isNewcomer, isMinor, MODES } from './exposure.js';
import { assignmentOf } from './assignment.js';
import * as measure from './measure.js';
import * as dry from './dry.js';

// The dry run draws under a bet of its own, so the real draw starts from scratch.
export const DRY_BET = 'safe_space_dry';

function identOf(net) {
    let ident = net && net.username;
    return (ident && ident.length === 11) ? ident : null;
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
    let settings = { mode: cfg.mode, launchedAt: cfg.launchedAt, allowForce: !!cfg.allowForce };
    let forced = cfg.allowForce ? forcedFromUrl() : null;
    let current = { groupe: null, caps: null, minor: false };

    measure.install(() => current.groupe);

    // Read again at each registration: the declared age is only known once connected, and a
    // reconnection may come with another profile.
    kiwi.on('irc.registered', async(event, net) => {
        let ident = identOf(net);
        let meta = ident ? await loadIdentMeta(ident).catch(() => null) : null;
        let born = meta ? meta.born : null;
        let asl = ownAsl(net);
        let age = asl ? asl.a : null;
        let assignment = null;
        if (cfg.mode !== 'all' && !isMinor(age) && isNewcomer(born, cfg.launchedAt)) {
            assignment = await assignmentOf(ident, meta, trial);
        }
        let result = exposure(settings, { identBirth: born, age: age, assignment: assignment, forced: forced });
        current = { groupe: result.groupe, caps: result.caps, minor: result.groupe === 'mineur' };

        if (current.caps.rulesSimulated) {
            dry.start({
                active: () => !!(current.caps && current.caps.rulesSimulated),
                minor: () => current.minor,
                lists: cfg.lists,
                exempt: cfg.exempt,
            });
        }
    });
}
