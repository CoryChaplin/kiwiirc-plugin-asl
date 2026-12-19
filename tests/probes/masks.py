import json, re, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL, SHOTS
today = datetime.date.today().isoformat()

JS = r'''async () => {
    const res = {};
    const seen = [];
    kiwi.on('asl.parcours', (d) => seen.push(d.name + (d.props && d.props.filtre ? ':' + d.props.filtre : '')));
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    localStorage.setItem('irc_ident_meta', 'zprobehab01|2020-01-01|||0');
    localStorage.removeItem('plugin-asl.safespace.liens_ok');
    const net = kiwi.state.addNetwork('P', 'Moi', { server: '127.0.0.1', port: 1, tls: false });
    net.nick = 'Moi'; net.username = 'zprobehab01'; net.gecos = '30 F Lyon';
    const c = net.ircClient;
    c.user.nick = 'Moi';
    c.connection.write = () => {};
    c.connection.connected = true;
    kiwi.listeners('irc.registered').filter((fn) => String(fn).includes('e&&e.username;return n&&11===n.length')).forEach((fn) => fn({ nick: 'Moi' }, net));
    kiwi.state.setting('plugin-asl.safespace.mots', ['rdv']);
    await wait(800);
    const feed = (line) => c.connection.addReadBuffer(line);
    const buf = (n) => kiwi.state.getBufferByName(net.id, n);

    feed(':Marc!zid@h.example PRIVMSG Moi :salut');
    kiwi.state.setActiveBuffer(net.id, 'Marc');
    kiwi.emit('active.component', null);
    const root = document.querySelector('.kiwi-wrap').__vue__;
    const app = [root].concat(root.$children).find((vm) => vm.$data && 'hasStarted' in vm.$data);
    if (app) app.hasStarted = true;
    await wait(300);
    kiwi.state.setActiveBuffer(net.id, 'Marc');
    await wait(200);

    feed(':Marc!zid@h.example PRIVMSG Moi :tu connais ce bouchon ? https://lafourchette.com/restaurant/le-bouchon');
    feed(':Marc!zid@h.example PRIVMSG Moi :https://gateway.europnet.org/files/abc123.jpg');
    feed(':Marc!zid@h.example PRIVMSG Moi :tu suces ?');
    feed(':Marc!zid@h.example PRIVMSG Moi :on se fait un rdv');
    await wait(400);
    const bodies = () => Array.from(document.querySelectorAll('.kiwi-messagelist-message')).map((el) => (el.querySelector('.kiwi-messagelist-body') || el).innerText.replace(/\s+/g, ' ').trim()).filter((t) => t && !/^salut$/.test(t)).slice(-6);
    res.masked = bodies();
    res.chips = Array.from(document.querySelectorAll('.chip.ret-link')).map((a) => a.getAttribute('aria-label'));
    res.hrefs = Array.from(document.querySelectorAll('.kiwi-messagelist a[href]')).map((a) => a.getAttribute('href'));
    res.embeds = buf('Marc').getMessages().filter((m) => m.embed && m.embed.payload).length;
    res.eventsAfterArrival = seen.slice();

    window.__probe = { net, feed, buf, bodies, seen, wait };
    return res;
}'''

JSB = r'''async () => {
    const { net, feed, buf, bodies, seen, wait } = window.__probe;
    const res = {};
    // Show the first link: it appears, and the offer to always allow.
    await window.__mark('reveal');
    document.querySelector('.chip.ret-link[aria-label^="Lien"]').click();
    await wait(600);
    res.afterLink = bodies();
    res.note = (document.querySelector('.kiwi-asl-ss-note') || {}).innerText;
    return res;
}'''

JSC = r'''async () => {
    const { net, feed, buf, bodies, seen, wait } = window.__probe;
    const res = {};
    // Show the crude message.
    await wait(300);
    res.afterFold = bodies();
    // Always allow: the photo shows too, the note goes.
    const allow = document.querySelector('.kiwi-asl-ss-note button');
    if (allow) allow.click();
    await wait(300);
    res.afterAllow = bodies();
    res.noteGone = !document.querySelector('.kiwi-asl-ss-note');
    res.allowedStored = JSON.parse(localStorage.getItem('plugin-asl.safespace.liens_ok') || '[]').length;
    await wait(300);
    res.shotReady = true;
    window.__probe = { net, feed, buf, bodies, seen, wait };
    return res;
}'''

JS2 = r'''async () => {
    const { net, feed, buf, bodies, seen, wait } = window.__probe;
    const res = {};
    // A conversation past its opening: 3 messages each, then a link shows at once.
    feed(':Lea!zid@h.example PRIVMSG Moi :coucou');
    kiwi.state.setActiveBuffer(net.id, 'Lea');
    await wait(200);
    for (let i = 1; i <= 3; i++) {
        kiwi.state.addMessage(buf('Lea'), { time: Date.now(), nick: 'Moi', message: 'moi ' + i, type: 'privmsg' });
        if (i < 3) feed(':Lea!zid@h.example PRIVMSG Moi :elle ' + i);
    }
    feed(':Lea!zid@h.example PRIVMSG Moi :regarde https://example.org/page');
    feed(':Lea!zid@h.example PRIVMSG Moi :tu suces ?');
    await wait(300);
    res.afterOpening = bodies().slice(-2);
    // Masked word with "Masquer et bloquer" in an open conversation: folded, blocked, toast.
    kiwi.state.setting('plugin-asl.safespace.mots_action', 'bloquer');
    const blocks = [];
    kiwi.on('asl.protect.block', (p) => blocks.push(p.user && p.user.nick));
    res.leaUser = !!kiwi.state.getUser(net.id, 'Lea');
    feed(':Lea!zid@h.example PRIVMSG Moi :un rdv ce soir ?');
    await wait(400);
    res.motsBlock = { last: bodies().slice(-1), ignored: (net.ignored_list || []).slice(), blocks: blocks, userIgnore: (kiwi.state.getUser(net.id, 'Lea') || {}).ignore, toast: (document.querySelector('.kiwi-asl-toast, [class*="toast"]') || {}).innerText };
    res.events = seen.slice();
    return res;
}'''

with sync_playwright() as p:
    b = p.chromium.launch(chromium_sandbox=False)
    page = b.new_page(viewport={'width': 1100, 'height': 760})
    errors, requests = [], []
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.url))
    marks = {}
    page.expose_function('__mark', lambda name: marks.__setitem__(name, len(requests)))
    def patch(route):
        resp = route.fetch(); body = resp.text().replace('"safeSpace"', '"safeSpace_local"')
        ss = json.dumps({'mode': 'trial', 'launchedAt': today, 'allowForce': True, 'trial': {'id': 'probe_trial'}, 'lists': {'sexuel': ['suce*', 'bite']}})
        body = re.sub(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
        route.fulfill(response=resp, body=body)
    page.route('**/static/config.json*', patch)
    page.goto(KIWI_URL + '?safespace=habituee')
    page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL && kiwi.state.pluginASL.safeSpace', timeout=20000)
    before = len(requests)
    out = page.evaluate(JS)
    page.query_selector('.kiwi-messagelist').screenshot(path=SHOTS + 'lot6-1-masques.png')
    out.update(page.evaluate(JSB))
    page.wait_for_timeout(200)
    page.query_selector('.kiwi-messagelist').screenshot(path=SHOTS + 'lot6-2-note.png')
    page.focus('.chip.ret-link[aria-label^="Message"]')
    page.keyboard.press('Enter')
    out['focusAfterEnter'] = page.evaluate('document.activeElement && (document.activeElement.className || document.activeElement.tagName)')
    out.update(page.evaluate(JSC))
    page.query_selector('.kiwi-messagelist').screenshot(path=SHOTS + 'lot6-3-autorise.png')
    out.update(page.evaluate(JS2))
    page.wait_for_timeout(300)
    el = page.query_selector('.kiwi-messagelist')
    if el: el.screenshot(path=SHOTS + 'lot6-lea.png')
    hit = lambda u: 'lafourchette' in u or 'gateway.europnet.org/files' in u
    out['maskedHostRequestsBeforeReveal'] = [u for u in requests[:marks.get('reveal', 0)] if hit(u)]
    out['maskedHostRequestsAfterReveal'] = len([u for u in requests[marks.get('reveal', 0):] if hit(u)])
    out['errors'] = errors
    print(json.dumps(out, indent=1, ensure_ascii=False))
    b.close()
