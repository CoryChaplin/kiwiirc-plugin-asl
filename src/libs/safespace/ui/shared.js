/* global kiwi:true */

/**
 * What the surfaces of the UI chunk share: the API handed over by the main bundle, a tick that
 * moves when a filter keeps someone out (the counters are not reactive), whether the view is
 * open, and the discovery card claimed this session.
 */

const PREFIX = 'plugin-asl.safespace.';

export const shared = kiwi.Vue.observable({
    api: null,
    tick: 0,
    open: false,
    discovery: { buffer: null, kind: null, closed: false },
});

let TextFormatting = null;

export function t(key, opts) {
    TextFormatting = TextFormatting || kiwi.require('helpers/TextFormatting');
    return TextFormatting.t('plugin-asl:' + key, opts);
}

export function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
}

// A flag kept with her settings (reactive, persisted), outside the settings she chooses.
export function flag(name, value) {
    if (value === undefined) return !!kiwi.state.setting(PREFIX + name);
    kiwi.state.setting(PREFIX + name, value);
    return value;
}

// Her settings as the surfaces read them: reactive, through Kiwi's settings.
export function snapshot() {
    let api = shared.api;
    let minor = api.minor();
    return {
        accept: !kiwi.state.setting('buffers.block_pms'),
        genres: api.get('genres'),
        age: minor ? null : api.get('age'),
        // The three server settings as the server has them (PRD 032-01 REQ-027)
        salons: api.shown('salons'),
        enreg: api.shown('enreg'),
        univers: !minor && api.get('univers'),
        liens: minor || api.get('liens'),
        mots: api.get('mots') || [],
        motsAction: api.get('mots_action'),
        sexuel: api.get('sexuel'),
        hide: api.shown('hide'),
        minor: minor,
        inAdult: kiwi.state.pluginASL.universe(api.net()) === 'sexe',
    };
}

// Today's counters, read again whenever the tick moves.
export function counts() {
    return shared.tick >= 0 ? shared.api.counts() : {};
}
