/**
 * The rules, loaded on demand after the connection, only for those who have browser filters or
 * have them simulated (dry). Pure functions, the gate's engine, and the masks inside an open
 * conversation (the only module here that listens to Kiwi).
 */

export { compileCrude, normalize } from './crude.js';
export { hasLink } from './links.js';
export { inOpening, OPENING_MESSAGES } from './opening.js';
export { verdict } from './verdict.js';
export { createGate } from './gate.js';
export { createHistory } from './history.js';
export { createCounters } from './counters.js';
export { whoisProfile } from './whois.js';
export { installMasks, maskOf, isPhoto } from './masks.js';
