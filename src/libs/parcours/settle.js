/**
 * When the connection has settled: every channel asked for is joined and the WHO burst is over
 * (Kiwi sends one WHO per channel it joins, through irc-framework's serial WHO queue). Until
 * then, who shares a channel with her, who is a bot and who is logged in are still arriving.
 * At peak hours the burst is long: past SETTLE_MAX_MS, we go on with what is known.
 */

export const SETTLE_POLL_MS = 500;
export const SETTLE_MAX_MS = 20000;

export function channelsOf(net) {
    return ((net && net.buffers) || []).filter((b) => b.isChannel());
}

// `needChannel`: not settled until at least one channel has been asked for.
export function isSettled(net, needChannel) {
    let channels = channelsOf(net);
    if (needChannel && !channels.length) return false;
    if (!channels.every((b) => b.joined)) return false;
    let queue = net && net.ircClient && net.ircClient.who_queue;
    return !queue || (queue.length === 0 && !queue.is_running);
}

// Resolves true once settled, false when SETTLE_MAX_MS ran out first.
export function waitSettled(net, needChannel) {
    return new Promise((resolve) => {
        let started = Date.now();
        (function poll() {
            if (isSettled(net, needChannel)) {
                resolve(true);
            } else if (Date.now() - started >= SETTLE_MAX_MS) {
                resolve(false);
            } else {
                setTimeout(poll, SETTLE_POLL_MS);
            }
        })();
    });
}
