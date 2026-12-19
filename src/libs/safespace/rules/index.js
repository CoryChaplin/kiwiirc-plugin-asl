/**
 * The rules, loaded on demand after the connection, only for those who have browser filters or
 * have them simulated (dry). Pure functions, and the gate's engine: no Kiwi state is read here.
 */

export { compileCrude, normalize } from './crude.js';
export { hasLink } from './links.js';
export { inOpening, OPENING_MESSAGES } from './opening.js';
export { verdict } from './verdict.js';
export { createGate } from './gate.js';
export { createCounters } from './counters.js';
export { whoisProfile } from './whois.js';
