import json, re, sys, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL, SHOTS
today = datetime.date.today().isoformat()
FORCED = sys.argv[1] if len(sys.argv) > 1 else 'habituee'
VP = sys.argv[2] if len(sys.argv) > 2 else 'desk'
MODE = sys.argv[3] if len(sys.argv) > 3 else 'light'
TAG = FORCED + '-' + VP + '-' + MODE

SETUP = r'''async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__seen = [];
    kiwi.on('asl.parcours', (d) => window.__seen.push(d.name + ' ' + JSON.stringify(d.props)));
    localStorage.setItem('irc_ident_meta', 'zprobehab01|2020-01-01|||0');
    const net = kiwi.state.addNetwork('EuropNet', 'Moi', { server: '127.0.0.1', port: 1, tls: false });
    net.nick = 'Moi'; net.username = 'zprobehab01'; net.gecos = '30 F Lyon';
    const c = net.ircClient;
    c.user.nick = 'Moi';
    c.connection.write = () => {};
    c.connection.connected = true;
    net.state = 'connected';
    const feed = (line) => c.connection.addReadBuffer(line);
    // her channel, with Marc in it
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
    const rl = document.querySelector('.rl.ss');
    return { groupe: kiwi.state.pluginASL.safeSpace.groupe(), rail: rl ? rl.innerText.replace(/\s+/g, ' ') : null,
             shieldOn: !!document.querySelector('.rl.ss .ic.on'), sectionShown: !!document.querySelector('.kiwi-statebrowser-buffers[data-name="queries"]') };
}'''

with sync_playwright() as p:
    b = p.chromium.launch(chromium_sandbox=False)
    size = {'width': 1280, 'height': 860} if VP == 'desk' else {'width': 390, 'height': 844}
    page = b.new_page(viewport=size, is_mobile=(VP != 'desk'), has_touch=(VP != 'desk'))
    errors = []
    page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
    page.on('pageerror', lambda e: errors.append(str(e)))
    def patch(route):
        resp = route.fetch(); body = resp.text().replace('"safeSpace"', '"safeSpace_local"')
        ss = json.dumps({'mode': 'trial', 'launchedAt': today, 'allowForce': True, 'trial': {'id': 'probe_trial'}, 'lists': {'sexuel': ['suce*', 'bite']}})
        body = re.sub(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
        route.fulfill(response=resp, body=body)
    page.route('**/static/config.json*', patch)
    page.goto(KIWI_URL + '?safespace=' + FORCED)
    page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL && kiwi.state.pluginASL.safeSpace', timeout=20000)
    if MODE == 'dark':
        page.evaluate("document.documentElement.setAttribute('data-mode','dark')")
    out = page.evaluate(SETUP)
    out['mode'] = page.evaluate("document.documentElement.getAttribute('data-mode')")
    if VP == 'desk':
        rail = page.query_selector('.kiwi-statebrowser')
        if rail: rail.screenshot(path=SHOTS + 'lot7-rail-' + TAG + '.png')

    # Open the view from the rail entry (on a phone the rail is a drawer: open it from the API).
    if VP == 'desk':
        page.click('.rl.ss')
    else:
        page.evaluate("document.querySelector('.rl.ss') && document.querySelector('.rl.ss').click()")
    page.wait_for_selector('.kiwi-asl-ss-view .modal', timeout=5000)
    page.wait_for_timeout(400)
    page.screenshot(path=SHOTS + 'lot7-view-' + TAG + '.png')
    out['scroll'] = page.evaluate('''() => { const m = document.querySelector('.kiwi-asl-ss-view .modal'), b = m.querySelector('.modal-body'), h = m.querySelector('.modal-head');
        b.scrollTop = 200; const r = { modalScrolls: m.scrollHeight > m.clientHeight + 1, bodyScrolls: b.scrollHeight > b.clientHeight, bodyTop: Math.round(b.getBoundingClientRect().top), headBottom: Math.round(h.getBoundingClientRect().bottom), bodyScrollTop: b.scrollTop };
        b.scrollTop = 0; return r; }''')
    page.evaluate("document.querySelector('.kiwi-asl-ss-view .modal-body').scrollTop = 300")
    page.screenshot(path=SHOTS + 'lot7-viewscroll-' + TAG + '.png')
    page.evaluate("document.querySelector('.kiwi-asl-ss-view .modal-body').scrollTop = 0")
    out['view'] = page.evaluate('''() => {
        const m = document.querySelector('.kiwi-asl-ss-view .modal');
        return { focusInModal: m.contains(document.activeElement), preset: !!m.querySelector('.kiwi-asl-ss-preset'),
                 sections: Array.from(m.querySelectorAll('.sg-head')).map((e) => e.innerText),
                 switches: Array.from(m.querySelectorAll('[role=switch]')).map((e) => e.getAttribute('aria-label') + '=' + e.getAttribute('aria-checked')),
                 tagx: Array.from(m.querySelectorAll('.tagx')).length, railActive: !!document.querySelector('.rl.ss.active') };
    }''')
    if VP != 'desk' or MODE != 'light':
        out['errors'] = errors
        print(json.dumps(out, indent=1, ensure_ascii=False)); b.close(); sys.exit()

    # Keyboard: Tab to the "salons" switch, Space flips it; the preset line goes; Escape closes.
    page.focus('[role=switch][aria-label^="Seulement les personnes"]')
    page.keyboard.press('Space')
    page.wait_for_timeout(200)
    out['afterSpace'] = page.evaluate('''() => ({ salons: kiwi.state.setting('plugin-asl.safespace.salons'),
        preset: !!document.querySelector('.kiwi-asl-ss-preset'),
        sw: document.querySelector('[role=switch][aria-label^="Seulement les personnes"]').getAttribute('aria-checked') })''')
    # Genres: men off; age range keyboard
    page.click('.chips .chip:nth-child(2)')
    page.focus('.range2 input:first-of-type')
    for _ in range(3): page.keyboard.press('ArrowRight')
    page.wait_for_timeout(100)
    out['ageLive'] = page.evaluate("Array.from(document.querySelectorAll('.age-val')).map((e) => e.innerText)")
    page.wait_for_timeout(800)
    out['saved'] = page.evaluate("({ genres: kiwi.state.setting('plugin-asl.safespace.genres'), age: kiwi.state.setting('plugin-asl.safespace.age') })")
    # Words sub-view
    page.click('.as-btn >> nth=1')
    page.fill('.kiwi-asl-ss-add .input', 'rdv')
    page.keyboard.press('Enter')
    page.wait_for_timeout(150)
    page.screenshot(path=SHOTS + 'lot7-words-' + TAG + '.png')
    out['words'] = page.evaluate("kiwi.state.setting('plugin-asl.safespace.mots')")
    page.click('.modal-x.back')
    page.click('.as-btn >> nth=0')
    page.wait_for_timeout(150)
    out['blockedPane'] = page.evaluate("document.querySelector('.kiwi-asl-ss-view .modal-body').innerText.replace(/\\s+/g,' ').slice(0,120)")
    page.keyboard.press('Escape')
    page.wait_for_timeout(200)
    out['closed'] = page.evaluate("({ view: !!document.querySelector('.kiwi-asl-ss-view'), focus: document.activeElement && document.activeElement.className })")
    out['railAfter'] = page.evaluate("document.querySelector('.rl.ss').innerText.replace(/\\s+/g,' ')")

    # Back to the preset filters: the gate would hold the next openings for a WHO nobody answers.
    page.evaluate("['genres', 'age', 'mots', 'salons'].forEach((k) => kiwi.state.setting('plugin-asl.safespace.' + k, null))")
    # Discovery: a stranger opens a PM; she opens it.
    page.evaluate('''async () => { const { net, feed, wait } = window.__p;
        feed(':Julie!zid@h JOIN #france'); feed(':Julie!zid@h PRIVMSG Moi :salut, tu es de Lyon ?'); await wait(300);
        kiwi.state.setActiveBuffer(net.id, 'Julie'); await wait(400); }''')
    page.evaluate("kiwi.state.$emit('sidebar.show'), 1"); page.wait_for_timeout(500)
    page.screenshot(path=SHOTS + 'lot7-card-' + TAG + '.png')
    out['layout'] = page.evaluate('''() => {
        const r = (s) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
        return { card: r('.kiwi-container-top'), list: r('.kiwi-messagelist'), sidebar: r('.kiwi-sidebar'), content: r('.kiwi-container-content'), inMain: !!document.querySelector('.kiwi-container-main > .kiwi-container-top') };
    }''')
    out['card'] = page.evaluate("(document.querySelector('.kiwi-container-top .invite') || {}).innerText")
    page.click('.kiwi-container-top .invite .btn-text')
    page.wait_for_timeout(200)
    out['cardGone'] = page.evaluate("!document.querySelector('.kiwi-container-top .invite')")

    # Cut: a PM open with Marc, who leaves the only shared channel, then comes back.
    page.evaluate('''async () => { const { net, feed, wait } = window.__p;
        feed(':Marc!zid@h PRIVMSG Moi :bon je file, à plus sur #france'); await wait(200);
        kiwi.state.setActiveBuffer(net.id, 'Marc'); await wait(200);
        feed(':Marc!zid@h PART #france :bye'); await wait(300); }''')
    page.screenshot(path=SHOTS + 'lot7-cut-' + TAG + '.png')
    out['cut'] = page.evaluate("kiwi.state.getBufferByName(window.__p.net.id, 'Marc').getMessages().filter((m) => m.type === 'safespace_note').length")
    page.evaluate("async () => { window.__p.feed(':Marc!zid@h JOIN #france'); await window.__p.wait(300); }")
    out['cutAfterJoin'] = page.evaluate("kiwi.state.getBufferByName(window.__p.net.id, 'Marc').getMessages().filter((m) => m.type === 'safespace_note').length")
    page.evaluate("async () => { window.__p.feed(':Marc!zid@h QUIT :bye'); await window.__p.wait(300); }")
    out['cutAfterQuit'] = page.evaluate("kiwi.state.getBufferByName(window.__p.net.id, 'Marc').getMessages().filter((m) => m.type === 'safespace_note').length")
    out['events'] = page.evaluate('window.__seen')
    out['errors'] = errors
    print(json.dumps(out, indent=1, ensure_ascii=False))
    b.close()
