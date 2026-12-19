import json, re, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL, SHOTS
today = datetime.date.today().isoformat()

SETUP = r'''async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__seen = [];
    kiwi.on('asl.parcours', (d) => window.__seen.push(d.name + ' ' + JSON.stringify(d.props)));
    localStorage.setItem('irc_ident_meta', 'zprobehab01|2020-01-01|||0');
    const net = kiwi.state.addNetwork('EuropNet', 'Moi', { server: '127.0.0.1', port: 1, tls: false });
    net.nick = 'Moi'; net.username = 'zprobehab01'; net.gecos = '30 F Lyon';
    const c = net.ircClient;
    c.user.nick = 'Moi';
    window.__out = [];
    c.connection.write = (l) => { window.__out.push(String(l)); };
    c.connection.connected = true;
    net.state = 'connected';
    const feed = (line) => c.connection.addReadBuffer(line);
    feed(':Moi!zprobehab01@h JOIN #france');
    feed(':srv 353 Moi = #france :Moi Marc Nina');
    feed(':srv 366 Moi #france :End of /NAMES list.');
    kiwi.listeners('irc.registered').filter((fn) => String(fn).includes('e&&e.username;return n&&11===n.length')).forEach((fn) => fn({ nick: 'Moi' }, net));
    await wait(900);
    kiwi.state.setActiveBuffer(net.id, '#france');
    kiwi.emit('active.component', null);
    const root = document.querySelector('.kiwi-wrap').__vue__;
    const app = [root].concat(root.$children).find((vm) => vm.$data && 'hasStarted' in vm.$data);
    if (app) app.hasStarted = true;
    await wait(400);
    kiwi.state.setActiveBuffer(net.id, '#france');
    await wait(300);
    window.__p = { net, feed, wait };
    return { groupe: kiwi.state.pluginASL.safeSpace.groupe(), listener: kiwi.listeners('safespace.open').length };
}'''

H = r'''() => {
  window.__h = {
    w: (ms) => new Promise((r) => setTimeout(r, ms)),
    texts: (name) => { const b = kiwi.state.getBufferByName(window.__p.net.id, name); return b ? b.getMessages().map((m) => (m.message || '') + (m.templateProps && m.templateProps.html ? '[note] ' + m.templateProps.html.replace(/<[^>]+>/g, '') + (m.templateProps.act ? ' {' + m.templateProps.act + '}' : '') : '')) : []; },
    tag: (to) => window.__out.filter((l) => l.indexOf('TAGMSG ' + to) !== -1),
    invite: (game, nick) => { const net = window.__p.net; const buffer = kiwi.state.getOrAddBufferByName(net.id, nick);
        kiwi.emit('input.command.' + game, { handled: false, params: [nick] }, game, nick, { network: net, buffer: buffer }); },
  };
}'''

with sync_playwright() as p:
    b = p.chromium.launch(chromium_sandbox=False)
    page = b.new_page(viewport={'width': 1280, 'height': 860})
    errors = []
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    def patch(route):
        resp = route.fetch(); body = resp.text().replace('"safeSpace"', '"safeSpace_local"')
        ss = json.dumps({'mode': 'trial', 'launchedAt': today, 'allowForce': True, 'trial': {'id': 'probe_trial'}, 'lists': {'sexuel': ['suce*']}})
        body = re.sub(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
        route.fulfill(response=resp, body=body)
    page.route('**/static/config.json*', patch)
    page.goto(KIWI_URL + '?safespace=test')
    page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL && kiwi.state.pluginASL.safeSpace', timeout=20000)
    R = {'setup': page.evaluate(SETUP)}
    page.evaluate(H)
    R['A'] = page.evaluate("""async () => { const { w, texts, tag, invite } = window.__h; const { feed } = window.__p;
        invite('connectfour', 'Nina'); await w(2500);
        const sent = tag('Nina').length;
        feed(':srv 531 Moi Nina :You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.');
        await w(7000);
        return { sent, texts: texts('Nina') }; }""")
    R['B'] = page.evaluate("""async () => { const { w, texts, invite } = window.__h; const { feed } = window.__p;
        invite('connectfour', 'Zoe'); await w(400);
        feed(':srv 477 Moi Zoe :You need to be identified to a registered account to message this user');
        await w(6500);
        return texts('Zoe'); }""")
    R['C'] = page.evaluate("""async () => { const { w, texts, tag, invite } = window.__h; const { feed } = window.__p;
        feed(':Moi!zprobehab01@h MODE Moi :+c'); await w(200);
        invite('connectfour', 'Paul'); await w(500);
        return { modes: Array.from(window.__p.net.ircClient.user.modes), sent: tag('Paul').length, texts: texts('Paul') }; }""")
    page.evaluate("kiwi.state.setActiveBuffer(window.__p.net.id, 'Paul')"); page.wait_for_timeout(400)
    page.screenshot(path=SHOTS + 'lot8-mine.png')
    btn = page.query_selector('.kiwi-games-note__act')
    if btn: btn.click()
    page.wait_for_timeout(500)
    R['C_view'] = page.evaluate("!!document.querySelector('.kiwi-asl-ss-view .modal')")
    page.keyboard.press('Escape'); page.wait_for_timeout(300)
    R['D1'] = page.evaluate("""async () => { const { w, tag, invite } = window.__h; const { feed, net } = window.__p;
        invite('connectfour', 'Marc'); await w(400);
        feed('@+kiwiirc.com/c4={"cmd":"invite_received","_s":"mx:1"} :Marc!zid@h TAGMSG Moi');
        feed('@+kiwiirc.com/c4={"cmd":"invite_accepted","startPlayer":"Moi","_s":"mx:2"} :Marc!zid@h TAGMSG Moi');
        await w(300); kiwi.state.setActiveBuffer(net.id, 'Marc'); await w(800);
        return { invite: tag('Marc'), board: !!document.querySelector('.cf-board') }; }""")
    page.click('.cf-board__col >> nth=0'); page.wait_for_timeout(300)
    R['D2'] = page.evaluate("""async () => { const { w, tag, texts } = window.__h; const { feed } = window.__p;
        const afterMove = tag('Marc').slice(-1);
        feed('@+kiwiirc.com/c4={"cmd":"action","column":1,"turn":2,"_s":"mx:3"} :Marc!zid@h TAGMSG Moi'); await w(200);
        feed('@+kiwiirc.com/c4={"cmd":"action","column":1,"turn":2,"_s":"mx:3"} :Marc!zid@h TAGMSG Moi'); await w(300);
        const status = (document.querySelector('.cf-status__text') || {}).innerText;
        const errs = tag('Marc').filter((l) => l.indexOf('error') !== -1).length;
        feed(':Marc!zid@h PART #france'); await w(400);
        return { afterMove, status, errs, pauseSent: tag('Marc').slice(-1), texts: texts('Marc').slice(-3) }; }""")
    page.screenshot(path=SHOTS + 'lot8-pause.png')
    n0 = page.evaluate("window.__h.tag('Marc').length")
    page.click('.cf-board__col >> nth=2'); page.wait_for_timeout(300)
    R['D3'] = page.evaluate("""async (n0) => { const { w, tag, texts } = window.__h; const { feed } = window.__p;
        const queuedNotSent = tag('Marc').length === n0;
        feed(':Marc!zid@h JOIN #france'); await w(500);
        return { queuedNotSent, afterRejoin: tag('Marc').slice(n0), texts: texts('Marc').slice(-3) }; }""", n0)
    page.screenshot(path=SHOTS + 'lot8-resume.png')
    R['E'] = page.evaluate("""async () => { const { w, tag, texts } = window.__h; const { feed } = window.__p;
        feed(':Moi!zprobehab01@h MODE Moi :-c'); await w(100);
        feed('@+kiwiirc.com/c4={"cmd":"action","column":3,"turn":4,"_s":"mx:4"} :Marc!zid@h TAGMSG Moi'); await w(200);
        feed(':Marc!zid@h PART #france'); await w(300);
        return { last: texts('Marc').slice(-1), status: (document.querySelector('.cf-status__text') || {}).innerText }; }""")
    n1 = page.evaluate("window.__h.tag('Marc').length")
    page.click('.cf-board__col >> nth=4'); page.wait_for_timeout(300)
    R['E2'] = page.evaluate("""async (n1) => { const { w, tag, texts } = window.__h; const { feed } = window.__p;
        const moveSent = tag('Marc').slice(n1);
        feed(':srv 531 Moi Marc :You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.'); await w(300);
        const paused = texts('Marc').slice(-1)[0];
        feed(':Marc!zid@h JOIN #france'); await w(400);
        return { moveSent, paused, afterRejoin: tag('Marc').slice(n1 + 1), last: texts('Marc').slice(-1) }; }""", n1)
    R['F'] = page.evaluate("""async () => { const { w, texts } = window.__h; const { feed } = window.__p;
        feed('@+kiwiirc.com/c4={"cmd":"_pause"} :Marc!zid@h TAGMSG Moi'); await w(300);
        const a = texts('Marc').slice(-1)[0];
        feed('@+kiwiirc.com/c4={"cmd":"_resume"} :Marc!zid@h TAGMSG Moi'); await w(300);
        return { a, b: texts('Marc').slice(-1)[0] }; }""")
    R['events'] = page.evaluate("window.__seen.filter((s) => s.indexOf('safe_space_ouvert') === 0)")
    R['errors'] = [e for e in errors if 'customise' not in e and '404' not in e]
    print(json.dumps(R, ensure_ascii=False, indent=1))
