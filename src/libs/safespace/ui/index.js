/* global kiwi:true */

/**
 * The Safe place's surfaces, a chunk loaded for those who see it (caps.rail): the entry at the
 * head of her private messages, the view, the discovery card at the head of a PM, the note of a
 * conversation cut. The main bundle hands over what they read and write (api).
 */

import { shared, flag } from './shared.js';
import RailEntry from './RailEntry.vue';
import DiscoveryCard from './DiscoveryCard.vue';
import * as cut from './cut.js';

let installed = false;

export function install(api) {
    shared.api = api;
    if (installed) return;
    installed = true;

    kiwi.addUi('browser_queries', RailEntry);
    let caps = api.caps();
    if ((caps.card || caps.announce) && !flag('decouverte')) kiwi.addUi('buffer_top', DiscoveryCard);
    cut.install();

    // The counters are not reactive: move the tick when a filter keeps someone out.
    kiwi.on('asl.parcours', (event) => {
        if (event && event.name === 'pv_ecarte') setTimeout(() => { shared.tick++; }, 0);
    });
}
