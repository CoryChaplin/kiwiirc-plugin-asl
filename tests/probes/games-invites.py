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
    R['games'] = page.evaluate("""async () => { const { w, texts, tag, invite } = window.__h; const { feed } = window.__p;
        const out = {};
        for (const [g, nick] of [['tictactoe', 'Ana'], ['chess', 'Bob'], ['battleship', 'Cyd']]) {
            invite(g, nick); await w(2500);
            out[g] = { sent: tag(nick).map((l) => l.slice(0, 60)) };
            feed(':srv 531 Moi ' + nick + ' :You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.');
        }
        await w(7000);
        for (const [g, nick] of [['tictactoe', 'Ana'], ['chess', 'Bob'], ['battleship', 'Cyd']]) out[g].texts = texts(nick);
        return out; }""")
    R['pict'] = page.evaluate("""async () => { const { w, tag, invite } = window.__h; const { feed, net } = window.__p;
        invite('pictionary', 'Dan'); await w(2500);
        const sent = tag('Dan').map((l) => l.slice(0, 70));
        feed(':srv 531 Moi Dan :You cannot send messages to this user whilst they have the +c (deaf_commonchan) mode set.'); await w(300);
        const room = net.buffers.filter((b) => b.isChannel() && b.name !== '#france').map((b) => b.name)[0];
        const b = kiwi.state.getBufferByName(net.id, room);
        return { sent, room, texts: b ? b.getMessages().map((m) => (m.message || '') + (m.templateProps && m.templateProps.html ? '[note] ' + m.templateProps.html.replace(/<[^>]+>/g, '') : '')) : null }; }""")
    R['errors'] = [e for e in errors if 'customise' not in e and '404' not in e]
    print(json.dumps(R, ensure_ascii=False, indent=1))
