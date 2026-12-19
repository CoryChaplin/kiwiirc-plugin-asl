import json, sys, datetime
from playwright.sync_api import sync_playwright
from common import KIWI_URL

# usage: dry-mode.py MODE [AGE]   MODE: absent | off | dry | trial | all
# Under 18 the ident is an old one: being a minor wins over being a regular.
MODE = sys.argv[1]
AGE = int(sys.argv[2]) if len(sys.argv) > 2 else 30
today = datetime.date.today().isoformat()

def run():
    with sync_playwright() as p:
        b = p.chromium.launch(chromium_sandbox=False)
        page = b.new_page()
        errors, requests = [], []
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('request', lambda r: requests.append(r.url))

        def patch(route):
            resp = route.fetch()
            body = resp.text().replace('"safeSpace"', '"safeSpace_local"')  # the local block would win
            if MODE != 'absent':
                ss = json.dumps({'mode': MODE, 'launchedAt': today, 'lists': {'sexuel': ['testcru', 'gros mot*']}})
                import re
                body, n = re.subn(r'"plugin-asl"\s*:\s*\{', '"plugin-asl" : { "safeSpace": ' + ss + ',', body, count=1)
                assert n == 1
            route.fulfill(response=resp, body=body)
        page.route('**/static/config.json*', patch)
        page.goto(KIWI_URL, wait_until='load')
        page.wait_for_function('window.kiwi && kiwi.state && kiwi.state.pluginASL', timeout=20000)

        out = page.evaluate('''async (who) => {
            const wait = (ms) => new Promise((r) => setTimeout(r, ms));
            const res = { safeSpace: typeof kiwi.state.pluginASL.safeSpace };
            const seen = [];
            kiwi.on('asl.parcours', (d) => seen.push(d.name + ' ' + JSON.stringify(d.props)));
            // A fake network fed raw lines: an ident (born today unless a minor), a declared age.
            const ident = 'ztestprobep';
            const born = who.age < 18 ? '2025-03-01' : new Date().toISOString().slice(0, 10);
            localStorage.setItem('irc_ident_meta', ident + '|' + born + '|||0');
            const net = kiwi.state.addNetwork('P', 'Moi', { server: '127.0.0.1', port: 1, tls: false });
            net.nick = 'Moi'; net.username = ident; net.gecos = who.age + ' F Lyon';
            const c = net.ircClient;
            c.user.nick = 'Moi';
            const sent = [];
            c.connection.write = (data) => { sent.push(String(data).trim()); };
            c.connection.connected = true;
            // Only the plugin's own registration listener: the others expect a real connection.
            const mine = kiwi.listeners('irc.registered').filter((fn) => String(fn).includes('e&&e.username;return n&&11===n.length'));
            res.registeredListeners = mine.length;
            mine.forEach((fn) => fn({ nick: 'Moi' }, net));
            await wait(1500); // the rules chunk
            res.groupe = kiwi.state.pluginASL.safeSpace ? kiwi.state.pluginASL.safeSpace.groupe() : null;
            res.record = localStorage.getItem('irc_ident_meta');
            res.modesSent = sent.filter((l) => /^MODE/.test(l));
            const feed = (line) => c.connection.addReadBuffer(line);
            const shown = (n) => { const b = kiwi.state.getBufferByName(net.id, n); return b ? b.getMessages().filter((m) => m.type === 'privmsg').map((m) => m.message) : null; };
            feed(':Inconnu1!zid@h.example PRIVMSG Moi :salut testcru');
            feed(':Inconnu1!zid@h.example PRIVMSG Moi :encore testcru');
            feed(':Inconnu2!zid@h.example PRIVMSG Moi :bonjour');
            feed(':Inconnu3!zid@h.example PRIVMSG Moi :regarde https://gateway.europnet.org/files/a.jpg');
            feed(':NickServ!services@services.example NOTICE Moi :testcru');
            feed('@bot :Bot1!zid@h.example PRIVMSG Moi :testcru');
            await wait(300);
            // Dry: everything shows at once, nothing is held for a WHO.
            res.shown = { Inconnu1: shown('Inconnu1'), Inconnu2: shown('Inconnu2'), Inconnu3: shown('Inconnu3'), Bot1: shown('Bot1') };
            res.whoSent = sent.filter((l) => /^WHO /.test(l));
            res.events = seen;
            return res;
        }''', {'age': AGE})
        out['ruleChunk'] = [u for u in requests if 'safespace-rules' in u]
        out['errors'] = [e for e in errors if 'customise' not in e and '404' not in e]
        print(json.dumps(out, indent=1, ensure_ascii=False))
        b.close()
run()
