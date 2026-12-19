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

    page.click('.rl.ss'); page.wait_for_selector('.kiwi-asl-ss-view .modal'); page.wait_for_timeout(400)
    desc = """() => { const a = document.activeElement; return a ? (a.tagName + '.' + a.className + ' ' + (a.getAttribute('aria-label')||a.innerText||'').slice(0,40)) : null; }"""
    print('ITEMS', page.evaluate('''() => { const m = document.querySelector('.kiwi-asl-ss-view .modal'); return Array.from(m.querySelectorAll('button, input, [tabindex="0"]')).map(el => [el.tagName, el.className, el.disabled, el.offsetParent ? el.offsetParent.className.slice(0,30) : null, el.getAttribute('tabindex')]).slice(0,10); }'''))
    seq = []
    for i in range(14):
        page.keyboard.press('Tab'); page.wait_for_timeout(80); seq.append(page.evaluate(desc))
    print('TABS', json.dumps(seq, ensure_ascii=False, indent=0))
    # back to accept switch
    page.focus('.kiwi-asl-ss-view [aria-label="Accepter les nouveaux PV"]')
    page.keyboard.press('Space'); page.wait_for_timeout(300)
    print('AFTER SPACE', page.evaluate(desc), page.evaluate("kiwi.state.setting('buffers.block_pms')"))
    seq = []
    for i in range(8):
        page.keyboard.press('Tab'); page.wait_for_timeout(80); seq.append(page.evaluate(desc))
    print('TABS2', json.dumps(seq, ensure_ascii=False, indent=0))
    page.evaluate("kiwi.state.setting('buffers.block_pms', false)")
    print('ERR', errors)
