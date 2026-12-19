/**
 * Who gets what of the Safe place: the one place where the mode, the launch date, the draw and
 * the declared age are read together. Every other module reads `caps`, never the mode, so none
 * of them knows a test is running.
 *
 *   exposure({ mode, launchedAt, allowForce }, { identBirth, age, assignment, forced })
 *     → { groupe, caps }
 *
 * groupe: aucun | temoin | test | habituee | mineur | equipe
 * caps:   view, rail, preset ('test' | 'habituee' | null), card, announce, browserFilters,
 *         serverModes, contentMasks, minorRules, measure, senderNotes,
 *         rulesSimulated
 *
 * - A declared age under 18 makes a minor, whatever the draw or the ident: protection is not
 *   drawn for minors.
 * - An ident born on or after launchedAt is a newcomer, drawn into test or temoin; any other
 *   ident (born before, or undated) is a regular.
 * - Sender notes (a server refusal explained) are not part of the test: everyone gets them
 *   once the Safe place is live (trial, all).
 * - dry shows nothing to anyone, notes included; those who would have default filters have
 *   them simulated.
 * - all gives the view to everyone and the newcomers' preset to every newcomer.
 */

export const MODES = ['off', 'dry', 'trial', 'all'];
export const FORCEABLE = ['test', 'habituee'];

const NO_CAPS = Object.freeze({
    view: false,
    rail: false,
    preset: null,
    card: false,
    announce: false,
    browserFilters: false,
    serverModes: false,
    contentMasks: false,
    minorRules: false,
    measure: false,
    senderNotes: false,
    rulesSimulated: false,
});

// What each kind of person sees once the Safe place is live.
const VISIBLE = {
    test: { view: true, rail: true, preset: 'test', card: true },
    habituee: { view: true, rail: true, preset: 'habituee', announce: true },
    // Minors get the protective preset of the newcomers on top of their fixed rules.
    mineur: { view: true, rail: true, preset: 'test', minorRules: true },
    temoin: {},
};
const FILTERS = { browserFilters: true, serverModes: true, contentMasks: true };

function dateOf(value) {
    let match = typeof value === 'string' && value.match(/^\d{4}-\d{2}-\d{2}/);
    return match ? match[0] : null;
}

// Born on or after the launch day. Without a launch date, or without a birth date, nobody is.
export function isNewcomer(identBirth, launchedAt) {
    let born = dateOf(identBirth);
    let launched = dateOf(launchedAt);
    return !!(born && launched && born >= launched);
}

export function isMinor(age) {
    let years = parseInt(age, 10);
    return years > 0 && years < 18;
}

function profileOf(groupe, forced) {
    if (groupe === 'equipe') return forced;
    return groupe;
}

export function exposure(config, person) {
    let cfg = config || {};
    let who = person || {};
    let mode = MODES.indexOf(cfg.mode) === -1 ? 'off' : cfg.mode;
    if (mode === 'off') {
        return { groupe: 'aucun', caps: Object.assign({}, NO_CAPS) };
    }

    let forced = cfg.allowForce && FORCEABLE.indexOf(who.forced) !== -1 ? who.forced : null;
    let groupe;
    if (isMinor(who.age)) {
        groupe = 'mineur';
    } else if (forced) {
        groupe = 'equipe';
    } else if (isNewcomer(who.identBirth, cfg.launchedAt)) {
        // A newcomer whose draw could not be stored stays out of the test: nothing changes.
        groupe = mode === 'all' ? 'test' : (who.assignment === 'test' ? 'test' : 'temoin');
    } else {
        groupe = 'habituee';
    }

    let profile = profileOf(groupe, forced);
    let visible = VISIBLE[profile];
    let filtered = profile !== 'temoin';
    let caps = Object.assign({}, NO_CAPS, { measure: true });
    if (mode === 'dry') {
        caps.rulesSimulated = filtered;
    } else {
        // For everyone, whatever their half: the notes explain a refusal from the server.
        Object.assign(caps, visible, filtered ? FILTERS : {}, { senderNotes: true });
    }
    return { groupe: groupe, caps: caps };
}
