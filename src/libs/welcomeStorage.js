/**
 * Read/write the welcome form's per-network state on the Kiwi Network
 * object. Kiwi serialises only a whitelist of network fields, but
 * `network.settings` is cloneDeep'd at export and restored verbatim at
 * import — so it's the canonical extension point for plugin-owned data.
 *
 * State stored under `net.settings.pluginAsl`:
 *   {
 *     topics:          string[],   // selected topic keys (irception)
 *     manualChannels:  string[],   // subset of net.buffers tagged 'manual'
 *     removedChannels: string[],   // explicitly removed, not re-added by /recommend
 *     irc_ident:       string,     // irception ident, Kiwi tier of irceptionIdent.js
 *   }
 *
 * No localStorage key — persistence rides Kiwi's native state save.
 */

/* global kiwi:true */

const SETTINGS_KEY = 'pluginAsl';

function emptyState() {
    return {
        topics: [],
        manualChannels: [],
        removedChannels: [],
    };
}

export function readWelcomeState(net) {
    if (!net || !net.settings) {
        return emptyState();
    }
    let data = net.settings[SETTINGS_KEY] || {};
    return {
        topics: Array.isArray(data.topics) ? data.topics.slice() : [],
        manualChannels: Array.isArray(data.manualChannels) ? data.manualChannels.slice() : [],
        removedChannels: Array.isArray(data.removedChannels) ? data.removedChannels.slice() : [],
    };
}

/**
 * Add or drop one channel in removedChannels, leaving the rest of the stored
 * state alone. Used once connected, when the user leaves or joins a channel.
 */
export function setChannelRemoved(net, channel, removed) {
    if (!net || !channel) return;
    let lower = channel.toLowerCase();
    let list = readWelcomeState(net).removedChannels
        .filter((c) => c.toLowerCase() !== lower);
    if (removed) list.push(channel);

    if (!net.settings) {
        kiwi.Vue.set(net, 'settings', {});
    }
    let data = net.settings[SETTINGS_KEY];
    if (!data) {
        kiwi.Vue.set(net.settings, SETTINGS_KEY, { removedChannels: list });
    } else {
        kiwi.Vue.set(data, 'removedChannels', list);
    }
}

export function writeWelcomeState(net, state) {
    if (!net) return;
    if (!net.settings) {
        kiwi.Vue.set(net, 'settings', {});
    }
    // Merge: other keys live here too (irc_ident, written by CustomWelcome's welcomeStorage)
    kiwi.Vue.set(net.settings, SETTINGS_KEY, {
        ...net.settings[SETTINGS_KEY],
        topics: (state && state.topics) || [],
        manualChannels: (state && state.manualChannels) || [],
        removedChannels: (state && state.removedChannels) || [],
    });
}
