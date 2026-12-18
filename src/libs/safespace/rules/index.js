/**
 * The rules, loaded on demand after the connection, only for those who have browser filters or
 * have them simulated (dry). Pure functions: no Kiwi, no state.
 */

export { compileCrude, normalize } from './crude.js';
export { hasLink } from './links.js';
export { inOpening, OPENING_MESSAGES } from './opening.js';
