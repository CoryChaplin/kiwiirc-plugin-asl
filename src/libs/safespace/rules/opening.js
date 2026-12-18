/**
 * The opening of a private conversation: until each side has written OPENING_MESSAGES
 * messages, links are masked and crude messages folded. Messages already in the buffer (history
 * included) count, in both directions.
 */

export const OPENING_MESSAGES = 3;

// messages: the buffer's messages; isTheirs(message), isMine(message).
export function inOpening(messages, isTheirs, isMine) {
    let theirs = 0;
    let mine = 0;
    for (let message of messages || []) {
        if (message.type !== 'privmsg' && message.type !== 'action') continue;
        if (isTheirs(message)) theirs++;
        else if (isMine(message)) mine++;
        if (theirs >= OPENING_MESSAGES && mine >= OPENING_MESSAGES) return false;
    }
    return true;
}
