/* global kiwi:true */

/**
 * The newcomers' journey, measured from the outside of the plugin.
 *
 * Everything here listens to events (Kiwi's own, and those the plugin already emits) and sends
 * anonymous `asl.parcours` events for the analytics plugin to relay. Nothing else in the plugin
 * calls into this folder; plugin.js only installs it. The one event raised for it elsewhere is
 * `asl.ident.created`, a plain fact the welcome screen states when it creates an ident: only
 * it can tell a new ident from one restored by irception.
 *
 *   identMeta.js  the ident's birth date and marks, stored next to it
 *   identAges.js  the age of the two identifiers (irception ident, `_ga` cookie)
 *   presence.js   her gestures on this device: when a stretch of presence began
 *   returns.js    nouvelle, retour_j1_7, retour_j1_30, retour_2j_14
 *   contacts.js   the people she exchanged with, as salted fingerprints
 *   journey.js    the first steps of a session (private messages, channels, exchanges)
 */

import { localDate } from '../activity.js';
import { storeIdentBirth } from './identMeta.js';
import * as returns from './returns.js';
import * as journey from './journey.js';

export function install() {
    kiwi.on('asl.ident.created', (payload) => {
        if (payload && payload.ident) {
            storeIdentBirth(payload.ident, localDate(new Date())).catch(() => {});
        }
    });
    returns.install();
    journey.install();
}
