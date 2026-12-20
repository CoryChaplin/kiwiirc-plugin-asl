/* global kiwi:true */

/**
 * Inside an open private conversation (spec 02.2 §4.9, §4.10, §4.12): what reaches her is shown,
 * but folded behind a chip until she asks for it.
 *
 * - Links and photos, until each side has written 3 messages: the link becomes « Lien masqué ·
 *   afficher » (« Photo masquée » for an image or a file of our gateway), and no preview or embed
 *   is loaded while it is masked. Showing it offers « Toujours autoriser ses liens ».
 * - A crude message, in the same opening and while the crude filter is on: « Message masqué ».
 * - One of her masked words, at any time; with « Masquer et bloquer », the sender is blocked
 *   through the usual block (toast with Undo), once.
 * Operators (as the lock knows them) are never masked; her own messages neither.
 *
 * Kiwi builds a message's blocks when it first draws it (message.blocks, before any HTML and
 * before an embed loads): there a masked link block becomes a private-use marker, which
 * message.poststyle turns into the chip. The body's box is not touched. Each message is judged
 * once, on what came before it in the conversation, so it reads the same after a reload.
 */

import { inOpening } from './opening.js';
import { hasLink } from './links.js';
import { hash } from './counters.js';

const PM = ['privmsg', 'action'];
const MARKER = /\uE000([flp])(\d+)\uE001/g;
const PHOTO = /\.(jpe?g|png|gif|webp|avif|heic|bmp)(?:[?#]|$)/i;
const GATEWAY = /^https?:\/\/gateway\.europnet\.org\/files\//i;
const ALLOWED_KEY = 'plugin-asl.safespace.liens_ok';
const ALLOWED_MAX = 300;
const LIVE_MS = 10000; // older: history put back at the connection, measured already
const CHIPS = {
    l: { icon: 'link', key: 'ss_ret_link' },
    p: { icon: 'image', key: 'ss_ret_photo' },
    f: { icon: 'eye-slash', key: 'ss_ret_message' },
};

export function isPhoto(url) {
    return GATEWAY.test(url) || PHOTO.test(url);
}

/**
 * f: { mots, sexuel } matchers (null when off), liens: boolean
 * m: { text, opening, exempt, allowed, hasLinks }
 * → null, or { fold: 'mots' | 'sexuel' | null, links: boolean }
 */
export function maskOf(f, m) {
    if (m.exempt) return null;
    let fold = null;
    if (f.mots && f.mots.test(m.text)) fold = 'mots';
    else if (m.opening && f.sexuel && f.sexuel.test(m.text)) fold = 'sexuel';
    let links = !!(m.opening && f.liens && m.hasLinks && !m.allowed);
    return fold || links ? { fold: fold, links: links } : null;
}

function same(a, b) {
    return String(a || '').toLowerCase() === String(b || '').toLowerCase();
}

function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
}

const allowedStore = {
    read() {
        try {
            return JSON.parse(window.localStorage.getItem(ALLOWED_KEY) || '[]');
        } catch (e) {
            return [];
        }
    },
    write(list) {
        try {
            window.localStorage.setItem(ALLOWED_KEY, JSON.stringify(list.slice(-ALLOWED_MAX)));
        } catch (e) { /* unavailable: allowed for this page only */ }
    },
};

/**
 * filters() → { mots, sexuel } from the gate; o: { active(), ours(net), settings() → { liens,
 * motsAction } };
 * k: { emit(name), removeMessage(buffer, message) }, handed over by the main bundle: imported
 * from here, its modules could no longer be merged there, and it would grow.
 * The note's component comes in the UI chunk, loaded the first time a link is shown.
 */
export function installMasks(filters, o, k) {
    let TextFormatting = kiwi.require('helpers/TextFormatting');
    let t = (key, opts) => TextFormatting.t('plugin-asl:' + key, opts);
    let judged = new WeakMap(); // message → mask | null
    let byToken = new Map(); // token → { message, buffer }
    let offered = new Set(); // conversations where « Toujours autoriser » was offered
    let allowed = new Set(allowedStore.read());
    let nextToken = 1;

    let convKey = (net, nick) => hash(net.name + '|' + String(nick).toLowerCase());

    function judge(message, buffer) {
        if (judged.has(message)) return judged.get(message);
        let net = buffer.getNetwork();
        // Not remembered: a message drawn before the network was decided is judged again later.
        if (!o.ours(net)) return null;
        let mask = null;
        if (PM.indexOf(message.type) !== -1 && buffer.isQuery() && net && !same(message.nick, net.nick)) {
            let all = buffer.getMessages();
            let at = all.indexOf(message);
            let opening = inOpening(at === -1 ? all : all.slice(0, at),
                (m) => same(m.nick, buffer.name), (m) => same(m.nick, net.nick));
            let f = filters();
            let s = o.settings();
            mask = maskOf({ mots: f.mots, sexuel: f.sexuel, liens: s.liens }, {
                text: message.message,
                opening: opening,
                exempt: net.isNickExemptFromPmBlocks(message.nick) === true,
                allowed: allowed.has(convKey(net, buffer.name)),
                hasLinks: hasLink(message.message, TextFormatting.urlRegex),
            });
            if (mask) {
                mask.token = nextToken++;
                byToken.set(mask.token, { message: message, buffer: buffer });
                if (Date.now() - message.time < LIVE_MS) arrived(mask, message, net, s);
            }
        }
        judged.set(message, mask);
        return mask;
    }

    function arrived(mask, message, net, s) {
        if (mask.fold === 'sexuel') k.emit('message_masque');
        if (mask.links && !mask.fold) k.emit('lien_masque');
        if (mask.fold === 'mots' && s.motsAction === 'bloquer') {
            let user = kiwi.state.getUser(net.id, message.nick) || kiwi.state.addUser(net, { nick: message.nick });
            if (!user.ignore) kiwi.emit('asl.protect.block', { network: net, user: user, origin: 'mots' });
        }
    }

    function marker(kind, token) {
        return { type: 'text', content: '\uE000' + kind + token + '\uE001', styles: {}, meta: {} };
    }

    function chip(kind, token) {
        let c = CHIPS[kind];
        return '<a class="chip ret-link" role="button" tabindex="0" data-ss-ret="' + token + '" aria-label="' +
            escapeHtml(t(c.key + '_aria')) + '"><i class="fa fa-' + c.icon + '" aria-hidden="true"></i> ' +
            escapeHtml(t(c.key)) + '</a>';
    }

    function redraw(message) {
        message.hasRendered = false;
        message.html = ''; // reactive: the list draws the message again, through message.blocks
    }

    function allow(net, buffer, note) {
        let key = convKey(net, buffer.name);
        if (!allowed.has(key)) {
            allowed.add(key);
            allowedStore.write(Array.from(allowed));
            k.emit('liens_autorises');
        }
        buffer.getMessages().forEach((m) => {
            let mask = judged.get(m);
            if (mask && mask.links && !mask.linksShown) {
                mask.linksShown = true;
                redraw(m);
            }
        });
        if (note) k.removeMessage(buffer, note);
    }

    function offer(buffer, message) {
        let net = buffer.getNetwork();
        let key = convKey(net, buffer.name);
        if (offered.has(key) || allowed.has(key)) return;
        offered.add(key);
        // The nick goes in bold in the middle of the sentence: placed after escaping.
        let html = escapeHtml(t('ss_links_offer', { nick: '\u0001' }))
            .replace('\u0001', '<b>' + escapeHtml(buffer.name) + '</b>');
        import(/* webpackChunkName: "safespace-ui" */ '../ui/ActionNote.vue').then((mod) => {
            let note = null;
            note = kiwi.state.addMessage(buffer, {
                time: message.time,
                nick: '',
                message: '',
                type: 'safespace_note',
                template: kiwi.Vue.extend(mod.default),
                templateProps: {
                    icon: 'link',
                    html: html,
                    act: t('ss_links_allow'),
                    run: () => allow(net, buffer, note),
                },
            });
        }).catch(() => offered.delete(key));
    }

    function reveal(token) {
        let entry = byToken.get(token);
        let mask = entry && judged.get(entry.message);
        if (!mask) return;
        if (mask.fold && !mask.foldShown) {
            mask.foldShown = true;
            if (mask.fold === 'sexuel') k.emit('message_affiche');
        } else if (mask.links && !mask.linksShown) {
            mask.linksShown = true;
            k.emit('lien_affiche');
            offer(entry.buffer, entry.message);
        } else {
            return;
        }
        redraw(entry.message);
    }

    kiwi.on('message.new', (event) => {
        if (event && event.message && event.buffer && o.active()) judge(event.message, event.buffer);
    });

    kiwi.on('message.blocks', (event) => {
        let message = event.message;
        if (!o.active()) return;
        let mask = judged.get(message);
        if (mask === undefined) {
            let buffer = kiwi.state.getActiveBuffer();
            if (!buffer || buffer.getMessages().indexOf(message) === -1) return;
            mask = judge(message, buffer);
        }
        if (!mask) return;
        let blocks = event.blocks;
        let hide = false;
        if (mask.fold && !mask.foldShown) {
            blocks.splice(0, blocks.length, marker('f', mask.token));
            hide = true;
        } else if (mask.links && !mask.linksShown) {
            blocks.forEach((block, i) => {
                if (block.type !== 'url') return;
                blocks[i] = marker(isPhoto(block.meta.url) ? 'p' : 'l', mask.token);
                hide = true;
            });
        }
        if (hide) {
            message.mentioned_urls = [];
            message.embed.payload = null;
        }
    });

    kiwi.on('message.poststyle', (event) => {
        let message = event.message;
        if (message.html && message.html.indexOf('\uE000') !== -1) {
            message.html = message.html.replace(MARKER, (all, kind, token) => chip(kind, token));
        }
    });

    function onActivate(event) {
        let el = event.target && event.target.closest && event.target.closest('[data-ss-ret]');
        if (!el) return;
        if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        reveal(parseInt(el.getAttribute('data-ss-ret'), 10));
    }
    document.addEventListener('click', onActivate);
    document.addEventListener('keydown', onActivate);
}
