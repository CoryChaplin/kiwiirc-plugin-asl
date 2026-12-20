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
 *   rules/         the rules, a chunk loaded on demand: the gate's engine, the masks inside an
 *                  open conversation
 *   gate.js        the gate's listener, before Kiwi: PMs that open a conversation
 *   settings.js    her settings: what she chose, else the preset of her group
 *   serverModes.js the settings the server enforces (+c, +R, +I), set at each connection
 *   network.js     the one network it lives on (safeSpace.network), told by the server's name
 *   senderNotes.js the sender's side of a server refusal, one note per series
 *   ui/            her surfaces (rail entry, view, discovery, notes), a chunk loaded for those
 *                  who see the Safe place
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
import * as gate from './gate.js';
import * as network from './network.js';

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

const AGE_TOP = 99;

// The age range she set, or null when it is the full range (from the youngest allowed to 99).
function ageRange(range, youngest) {
    if (!Array.isArray(range) || range.length !== 2) return null;
    return (range[0] <= youngest && range[1] >= AGE_TOP) ? null : range;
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

    let youngest = parseInt((config.getSetting('allowedAge') || {}).min, 10) || 15;
    network.configure(cfg.network);
    // The network the Safe place decided on: every listener acts on it alone.
    let lastNet = null;
    let decidedOn = {}; // net.id → decided on its current connection
    let ours = (net) => !!net && net === lastNet && network.isSafeSpaceNetwork(net);
    let get = (key) => settings.get(key, current.caps && current.caps.preset);

    measure.install(() => current.groupe);

    // What her surfaces read and write, handed to the UI chunk: imported from there, these
    // modules could no longer be merged into the main bundle.
    let surfaces = null;
    let api = {
        caps: () => current.caps,
        minor: () => current.minor,
        net: () => lastNet,
        ours: ours,
        woman: () => isWoman(lastNet),
        youngest: youngest,
        get: get,
        choose: settings.choose,
        anyChosen: settings.anyChosen,
        counts: gate.counts,
        emit: measure.emit,
        removeMessage: senderNotes.removeMessage,
    };
    senderNotes.install(() => !!(current.caps && current.caps.senderNotes), ours);

    // What the gate judges with, read at each message: her settings, and whether the crude filter
    // is on right now (by default it follows her channels: off while an adult one is open).
    gate.install({
        active: () => !!(current.caps && current.caps.browserFilters),
        ours: ours,
        lists: cfg.lists,
        exempt: cfg.exempt,
        settings() {
            let sexuel = get('sexuel');
            return {
                genres: get('genres'),
                age: current.minor ? null : ageRange(get('age'), youngest),
                univers: get('univers'),
                universEnreg: get('univers_enreg'),
                mots: get('mots'),
                motsAction: get('mots_action'),
                liens: current.minor || get('liens'),
                sexuelOn: sexuel === 'toujours' ||
                    (sexuel === 'sauf_salon_sexe' && kiwi.state.pluginASL.universe(lastNet) !== 'sexe'),
                minor: current.minor,
            };
        },
    });

    // A setting changed: the senders kept out are judged again, the server modes follow.
    settings.onChange(() => {
        gate.reset();
        if (lastNet && current.caps && current.caps.serverModes) {
            serverModes.apply(lastNet, serverModes.wantedModes(get, isWoman(lastNet)), lastNet.nick);
        }
    });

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
        lastNet = net;

        let wanted = current.caps.serverModes ? serverModes.wantedModes(get, isWoman(net)) : '';
        serverModes.apply(net, wanted, nick || net.nick);

        if (current.caps.browserFilters) gate.load();
        if (current.caps.rail && !surfaces) {
            surfaces = import(/* webpackChunkName: "safespace-ui" */ './ui/index.js')
                .then((mod) => mod.install(api))
                .catch(() => {
                    surfaces = null; // try again at the next connection
                });
        }
        if (current.caps.rulesSimulated) {
            dry.start({
                active: () => !!(current.caps && current.caps.rulesSimulated),
                ours: ours,
                net: () => lastNet,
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
    function run(net, nick) {
        decidedOn[net.id] = true;
        let ident = identOf(net);
        let meta = ident ? readIdentMetaNow(ident) : null;
        decide(net, ident, meta, nick);
        if (ident && !meta) {
            loadIdentMeta(ident)
                .then((found) => found && decidedOn[net.id] && decide(net, ident, found))
                .catch(() => {});
        }
    }

    // Another network after all (its 005 told so): take back what was set on it.
    function withdraw(net) {
        decidedOn[net.id] = false;
        serverModes.apply(net, '', net.nick);
        gate.releaseNet(net);
        if (lastNet === net) {
            lastNet = null;
            current = { groupe: null, caps: null, minor: false };
        }
    }

    // Behind KiwiBNC, each client that attaches gets a 001 of its own.
    kiwi.on('irc.registered', (event, net) => {
        serverModes.connected(net);
        decidedOn[net.id] = false;
        if (network.verdictOf(net) === true) run(net, event.nick);
    });

    // The server's name, in its 005: decide for a bouncer connection, confirm a direct one.
    kiwi.on('irc.server options', (event, net) => {
        if (!net || !network.declaredName(net) || !net.nick) return;
        let isOurs = network.isSafeSpaceNetwork(net);
        if (isOurs && !decidedOn[net.id]) run(net, net.nick);
        else if (!isOurs && decidedOn[net.id]) withdraw(net);
    });
}
