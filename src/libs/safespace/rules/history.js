/**
 * The history of a conversation a bouncer kept while she was away (PRD 032-01 REQ-029), asked and
 * read for the catch-up (safespace/catchup.js), then judged by the gate's engine.
 *
 * Asked with CHATHISTORY LATEST, as many lines as the server gives in one page. Its batch and its
 * lines are kept from Kiwi (line → true: mark it handled): Kiwi has no conversation for that name
 * and would open one. Unanswered within HISTORY_MS, or refused: read as unreadable (null).
 *
 *   createHistory(judge) → { judge(net, name) → Promise<verdict>, line(net, command, event) }
 *   judge: the engine's history(net, name, lines, limit)
 */

const HISTORY_MS = 5000;
const DEFAULT_LIMIT = 50;

function lower(name) {
    return String(name || '').toLowerCase();
}

export function createHistory(judgeLines) {
    let nets = {}; // net.id → { asked: Map(name → done), batches: Map(id → { name, lines }) }

    function stateOf(net) {
        nets[net.id] = nets[net.id] || { asked: new Map(), batches: new Map() };
        return nets[net.id];
    }

    function fetch(net, name) {
        let client = net.ircClient;
        let supported = client.network.supports('CHATHISTORY');
        let limit = parseInt(supported, 10) || DEFAULT_LIMIT;
        if (!supported) return Promise.resolve({ lines: null, limit: limit });
        let s = stateOf(net);
        let key = lower(name);
        return new Promise((resolve) => {
            let timer = null;
            let done = (lines) => {
                if (s.asked.get(key) !== done) return;
                clearTimeout(timer);
                s.asked.delete(key);
                resolve({ lines: lines, limit: limit });
            };
            s.asked.set(key, done);
            timer = setTimeout(() => done(null), HISTORY_MS);
            client.raw('CHATHISTORY LATEST ' + name + ' * ' + limit);
        });
    }

    function line(net, command, event) {
        let s = nets[net.id];
        if (!s || (!s.asked.size && !s.batches.size)) return false;
        let params = event.params || [];
        if (command === 'BATCH') {
            let ref = String(params[0] || '');
            let id = ref.slice(1);
            if (ref.charAt(0) === '+' && params[1] === 'chathistory' && s.asked.has(lower(params[2]))) {
                s.batches.set(id, { name: lower(params[2]), lines: [] });
                return true;
            }
            let batch = ref.charAt(0) === '-' && s.batches.get(id);
            if (!batch) return false;
            s.batches.delete(id);
            let done = s.asked.get(batch.name);
            if (done) done(batch.lines);
            return true;
        }
        let batch = event.tags && s.batches.get(event.tags.batch);
        if (batch) {
            batch.lines.push({
                command: command,
                nick: event.nick,
                ident: event.ident,
                hostname: event.hostname,
                params: params,
                tags: event.tags,
                raw: event.raw,
            });
            return true;
        }
        if (command === 'FAIL' && params[0] === 'CHATHISTORY') {
            let key = Array.from(s.asked.keys()).find((k) => params.some((p) => lower(p) === k));
            if (key) {
                s.asked.get(key)(null);
                return true;
            }
        }
        return false;
    }

    return {
        judge: (net, name) => fetch(net, name).then((got) => judgeLines(net, name, got.lines, got.limit)),
        line: line,
    };
}
