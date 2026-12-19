import json, sys, re, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL, SHOTS

# usage: probe4.py MODE [forced]
MODE = sys.argv[1]
FORCED = sys.argv[2] if len(sys.argv) > 2 else ''
SHOWBUF = 'Inconnu'
today = datetime.date.today().isoformat()

JS = r'''async ({ forced, show }) => {
    const SHOW = show;
    const res = {};
    const seen = [];
    kiwi.on('asl.parcours', (d) => seen.push(d.name + ' ' + JSON.stringify(d.props)));
    const mine = (name, mark) => kiwi.listeners(name).filter((fn) => String(fn).includes(mark));
    const onRegistered = mine('irc.registered', 'e&&e.username;return n&&11===n.length');
    const onRaw = mine('irc.raw', 'deaf_com');
    res.listeners = { registered: onRegistered.length, raw: onRaw.length };

    // A real network in Kiwi's state, never connected: its client's sends are recorded.
    function makeNet(name, ident, gecos, born) {
        localStorage.setItem('irc_ident_meta', ident + '|' + born + '|||0');
        const net = kiwi.state.addNetwork(name, 'Moi', { server: '127.0.0.1', port: 1, tls: false });
        net.username = ident;
        net.nick = 'Moi';
        net.gecos = gecos;
        const c = net.ircClient;
        net.sent = [];
        c.raw = (...a) => net.sent.push(a.join(' '));
        c.say = (t, m) => net.sent.push('PRIVMSG ' + t + ' :' + m);
        c.tagmsg = (t) => net.sent.push('TAGMSG ' + t);
        c.network.cap.isEnabled = (cap) => cap === 'echo-message';
        return net;
    }
    function register(net) {
        onRegistered.forEach((fn) => fn({ nick: 'Moi' }, net));
        return net.sent.slice(); // what left synchronously
    }

    const old = '2020-01-01';
    const nets = {
        femme_habituee: makeNet('P1', 'zprobehab01', '30 F Lyon', old),
        homme_habitue: makeNet('P2', 'zprobehab02', '30 H Lyon', old),
        femme_nouvelle: makeNet('P3', 'zprobenew03', '30 F Lyon', today()),
    };
    function today() { return new Date().toISOString().slice(0, 10); }
    res.modesAtRegistration = {};
    for (const [k, net] of Object.entries(nets)) {
        res.modesAtRegistration[k] = { sync: register(net), groupe: kiwi.state.pluginASL.safeSpace.groupe() };
    }
    res.newcomers = [];
    for (let i = 10; i < 18; i++) {
        const n = makeNet('N' + i, 'zprobenew' + i, '25 F Paris', today());
        res.newcomers.push(kiwi.state.pluginASL.safeSpace.groupe === undefined ? null : [register(n), kiwi.state.pluginASL.safeSpace.groupe()]);
    }
    await new Promise((r) => setTimeout(r, 300));

    // /mode +I typed by a man, then by a woman (the last registered network decides the caps).
    function typed(net, line) {
        const buffer = net.serverBuffer();
        const before = net.sent.length;
        const msgsBefore = buffer.getMessages().length;
        kiwi.state.$emit('input.raw', line, { network: net, buffer });
        return { sent: net.sent.slice(before), notices: buffer.getMessages().slice(msgsBefore).map((m) => m.type + ': ' + m.message) };
    }
    register(nets.homme_habitue);
    res.hideGuard = {
        homme_plus_I: typed(nets.homme_habitue, '/mode Moi +I'),
        homme_minus_I: typed(nets.homme_habitue, '/mode Moi -I'),
        homme_other_nick: typed(nets.homme_habitue, '/mode Autre +I'),
        homme_quote: typed(nets.homme_habitue, '/quote MODE Moi +I'),
        homme_raw: typed(nets.homme_habitue, '/raw mode moi +iI'),
        homme_server_tab_text: typed(nets.homme_habitue, 'mode Moi +I'),
    };
    register(nets.femme_habituee);
    res.hideGuard.femme_plus_I = typed(nets.femme_habituee, '/mode Moi +I');

    // The refusal flow: three PMs to Inconnu refused by +c, one typing TAGMSG refused too.
    const net = nets.homme_habitue;
    register(net);
    const buf = kiwi.state.getOrAddBufferByName(net.id, 'Inconnu');
    const pm = net.pendingMessages;
    const refuse = (num, text) => {
        const ev = { params: num === '531' ? ['Moi', 'Inconnu', text] : ['Moi', 'Inconnu', text], handled: false };
        onRaw.forEach((fn) => fn(num, ev, net));
        return ev.handled;
    };
    const msgs = [];
    const handled = [];
    for (const t of ['salut', 'ça va ?', 'tu es là ?']) {
        msgs.push(pm.sendAndTrack(buf, t));
        handled.push(refuse('531', 'You must share a channel with this user to message them (deaf_commonchan)'));
        await new Promise((r) => setTimeout(r, 400)); // let the UI chunk come
    }
    handled.push(refuse('531', 'You must share a channel with this user to message them (deaf_commonchan)')); // typing
    await new Promise((r) => setTimeout(r, 300));
    res.refusal = {
        handled,
        messages: msgs.map((m) => ({ text: m.message, pending: m.pending, failed: m.send_failed, refused: m.send_refused })),
        notes: buf.getMessages().filter((m) => m.type === 'safespace_note').map((m) => m.templateProps),
        lastType: buf.getMessages().slice(-1)[0].type,
        pendingLeft: pm.entries.length,
        invite: refuse('531', 'You must share a channel to invite (invite)'),
    };
    // The core's 'You cannot send' error must not be in the buffer.
    res.refusal.errors = buf.getMessages().filter((m) => m.type === 'error').length;

    // 477 to another nick (+R).
    const buf2 = kiwi.state.getOrAddBufferByName(net.id, 'Fermee');
    pm.sendAndTrack(buf2, 'bonsoir');
    onRaw.forEach((fn) => fn('477', { params: ['Moi', 'Fermee', 'You need a registered nick to message this user'], handled: false }, net));
    await new Promise((r) => setTimeout(r, 200));
    res.refusalR = buf2.getMessages().filter((m) => m.type === 'safespace_note').map((m) => m.templateProps);

    const buf3 = kiwi.state.getOrAddBufferByName(net.id, 'Ancienne');
    kiwi.state.addMessage(buf3, { time: Date.now() - 60000, nick: 'Ancienne', message: 'coucou', type: 'privmsg' });
    pm.sendAndTrack(buf3, 'tu pars ?');
    onRaw.forEach((fn) => fn('531', { params: ['Moi', 'Ancienne', 'You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.'], handled: false }, net));
    await new Promise((r) => setTimeout(r, 200));
    res.cut = buf3.getMessages().filter((m) => m.type === 'safespace_note').map((m) => m.templateProps);
    kiwi.state.setActiveBuffer(net.id, SHOW);
    kiwi.emit('active.component', null);
    const root = document.querySelector('.kiwi-wrap').__vue__;
    const app = [root].concat(root.$children).find((vm) => vm.$data && 'hasStarted' in vm.$data);
    if (app) app.hasStarted = true;
    res.started = !!app;
    await new Promise((r) => setTimeout(r, 300));
    kiwi.state.setActiveBuffer(net.id, SHOW);
    // A message from the past so the cut case can also be seen: not here, the series is 'c'.
    await new Promise((r) => setTimeout(r, 500));
    await new Promise((r) => setTimeout(r, 300));
    const btn = document.querySelector('.kiwi-asl-ss-note button');
    res.registerButton = btn ? btn.innerText : null;
    let shown = null;
    kiwi.on('mediaviewer.show', (o) => { shown = o && o.component && (o.component.name || 'component'); });
    if (btn && !forced) btn.click();
    await new Promise((r) => setTimeout(r, 300));
    res.registerOpened = shown;
    res.events = seen;
    res.theme = kiwi.themes && kiwi.themes.currentTheme ? kiwi.themes.currentTheme().name : null;
    res.rows = [...document.querySelectorAll('.kiwi-messagelist-message')].map((el) => {
        const body = el.querySelector('.kiwi-messagelist-body');
        return { cls: el.className.split(' ').filter((c) => /send|refused|safespace|note/.test(c)), color: body ? getComputedStyle(body).color : null, text: el.innerText.slice(0, 40) };
    });
    const other = document.querySelector('.kiwi-messagelist-message:not(.kiwi-messagelist-message--send-refused) .kiwi-messagelist-body');
    res.normalColor = other ? getComputedStyle(other).color : null;
    return res;
}'''


def run():
    with sync_playwright() as p:
        b = p.chromium.launch(chromium_sandbox=False)
        page = b.new_page(viewport={'width': 1100, 'height': 760})
        errors, requests = [], []
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url))

        def patch(route):
            resp = route.fetch()
            body = resp.text()
            body = body.replace('"safeSpace"', '"safeSpace_local"')  # the local key would win
            ss = json.dumps({'mode': MODE, 'launchedAt': today, 'allowForce': True,
                             'trial': {'id': 'probe_trial', 'split': 0.5},
                             'lists': {'sexuel': ['testcru']}})
            body, n = re.subn(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
            assert n == 1
            route.fulfill(response=resp, body=body)
        page.route('**/static/config.json*', patch)
        url = KIWI_URL + ('?safespace=' + FORCED if FORCED else '')
        page.goto(url, wait_until='load')
        page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL && kiwi.state.pluginASL.safeSpace', timeout=20000)
        out = page.evaluate(JS, {'forced': FORCED, 'show': SHOWBUF})
        out['chunks'] = sorted({u.rsplit('/', 1)[-1] for u in requests if 'safespace-' in u})
        out['errors'] = errors
        page.wait_for_timeout(800)
        el = page.query_selector('.kiwi-messagelist')
        if el: el.screenshot(path=SHOTS + 'lot4-note.png')
        page.screenshot(path=SHOTS + 'lot4-' + MODE + (FORCED or '') + '.png')
        print(json.dumps(out, indent=1, ensure_ascii=False))
        b.close()
run()
