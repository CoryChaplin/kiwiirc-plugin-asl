import json, sys, re, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL, SHOTS
today = datetime.date.today().isoformat()

JS = r'''async () => {
    const res = { log: [] };
    const seen = [];
    kiwi.on('asl.parcours', (d) => seen.push(d.name + ' ' + JSON.stringify(d.props)));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    localStorage.setItem('irc_ident_meta', 'zprobehab01|2020-01-01|||0');
    const net = kiwi.state.addNetwork('P', 'Moi', { server: '127.0.0.1', port: 1, tls: false });
    net.nick = 'Moi'; net.username = 'zprobehab01'; net.gecos = '30 F Lyon';
    const c = net.ircClient;
    c.user.nick = 'Moi';
    const sent = [];
    c.connection.write = (data) => { sent.push(String(data).trim()); };
    c.connection.connected = true;
    kiwi.listeners('irc.registered').filter((fn) => String(fn).includes('e&&e.username;return n&&11===n.length')).forEach((fn) => fn({ nick: 'Moi' }, net));
    res.groupe = kiwi.state.pluginASL.safeSpace.groupe();
    await wait(800); // the rules chunk
    const feed = (line) => c.connection.addReadBuffer(line);
    const buf = (n) => kiwi.state.getBufferByName(net.id, n);
    const msgs = (n) => (buf(n) ? buf(n).getMessages().filter((m) => m.type === 'privmsg').map((m) => m.message + ' @' + new Date(m.time).toISOString().slice(11, 19)) : null);
    const who = (nick, gecos) => { feed(':srv 352 Moi * zid h.example srv ' + nick + ' H :0 ' + gecos); feed(':srv 315 Moi ' + nick + ' :End of /WHO list.'); };

    // 1. A clean opening: through at once, no WHO.
    feed(':Marc!zid@h.example PRIVMSG Moi :salut');
    res.clean = { buffer: msgs('Marc'), whoSent: sent.filter((l) => /^WHO /.test(l)) };

    // 2. A crude opening: held (no buffer), one WHO, dropped.
    feed('@time=2026-12-19T10:00:00.000Z :Kevin!zid@h.example PRIVMSG Moi :tu suces ?');
    res.crudeHeld = { buffer: msgs('Kevin'), whoSent: sent.filter((l) => /^WHO Kevin/.test(l)).length };
    await wait(50);
    who('Kevin', '30 M Lyon');
    await wait(50);
    feed(':Kevin!zid@h.example PRIVMSG Moi :et alors');
    res.crudeDropped = { buffer: msgs('Kevin'), whoSent: sent.filter((l) => /^WHO Kevin/.test(l)).length };

    // 3. Genre filter: men off. Two messages from Paul held then dropped; Julie's put back in order.
    kiwi.state.setting('plugin-asl.safespace.genres', { femmes: true, hommes: false, autres: true });
    feed('@time=2026-12-19T10:01:00.000Z :Paul!zid@h.example PRIVMSG Moi :salut');
    feed('@time=2026-12-19T10:01:05.000Z :Paul!zid@h.example PRIVMSG Moi :ça va ?');
    feed(':Julie!zid@h.example PRIVMSG Moi :coucou');
    await wait(1200);
    feed(':Julie!zid@h.example PRIVMSG Moi :tu es là ?');
    res.genreHeld = { paul: msgs('Paul'), julie: msgs('Julie') };
    who('Paul', '30 M Lyon');
    await wait(50);
    res.whoQueue = sent.filter((l) => /^WHO /.test(l));
    who('Julie', '25 F Paris');
    await wait(50);
    res.genreAfter = { paul: msgs('Paul'), julie: msgs('Julie') };

    // 4. No answer: through after 5 s.
    feed(':Lent!zid@h.example PRIVMSG Moi :bonjour');
    await wait(4000);
    res.slowAt4s = msgs('Lent');
    await wait(1500);
    res.slowAt55s = msgs('Lent');

    // 5. The crude filter follows her channels: in an adult channel, the same opening passes.
    kiwi.state.setting('plugin-asl.safespace.genres', null);
    const universe = kiwi.state.pluginASL.universe;
    kiwi.state.pluginASL.universe = () => 'sexe';
    feed(':Kevin!zid@h.example PRIVMSG Moi :tu suces ?');
    res.inAdultChannel = msgs('Kevin');
    kiwi.state.pluginASL.universe = universe;
    feed(':Theo!zid@h.example PRIVMSG Moi :bite');
    res.leftAdultChannel = msgs('Theo');

    res.counts = (await import('/static/plugins/plugin-asl.js').catch(() => null)) ? null : null;
    res.events = seen.filter((e) => /pv_ecarte/.test(e));
    await wait(6000);
    res.whoAll = sent.filter((l) => /^WHO/.test(l));
    res.buffers = net.buffers.map((b) => b.name);
    return res;
}'''

with sync_playwright() as p:
    b = p.chromium.launch(chromium_sandbox=False)
    page = b.new_page()
    errors = []
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    def patch(route):
        resp = route.fetch(); body = resp.text().replace('"safeSpace"', '"safeSpace_local"')
        ss = json.dumps({'mode': 'trial', 'launchedAt': today, 'allowForce': True, 'trial': {'id': 'probe_trial'}, 'lists': {'sexuel': ['suce*', 'bite']}})
        body = re.sub(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
        route.fulfill(response=resp, body=body)
    page.route('**/static/config.json*', patch)
    page.goto(KIWI_URL + '?safespace=habituee')
    page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL && kiwi.state.pluginASL.safeSpace', timeout=20000)
    out = page.evaluate(JS)
    out['errors'] = errors[3:]
    print(json.dumps(out, indent=1, ensure_ascii=False))
    b.close()
