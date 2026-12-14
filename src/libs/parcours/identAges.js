/**
 * Birth dates of the two anonymous identifiers a browser carries, and their age in days.
 *
 * - The irception ident: its birth date is stored next to it (see identMeta.js).
 * - The Google Analytics cookie `_ga` ("GA1.<n>.<random>.<seconds>"): its last field is the
 *   time of the first visit it recorded.
 *
 * Only dates ever leave this module, never the identifiers themselves.
 */

import { loadIdentMeta } from './identMeta.js';
import { localDate, daysBetween, isDate } from '../activity.js';

// Before this, a `_ga` timestamp is not a real first visit (GA4 dates from 2020).
const GA_EPOCH_MIN = Date.UTC(2012, 0, 1) / 1000;

export async function irceptionBirth(ident) {
    let meta = await loadIdentMeta(ident);
    return meta ? meta.born : null;
}

// The `_ga` cookie value, or null.
export function gaCookie() {
    let match = document.cookie.match(/(?:^|;\s*)_ga=([^;]+)/);
    return match ? match[1] : null;
}

export function gaBirth(now) {
    let value = gaCookie();
    let match = value && value.match(/^GA\d+\.\d+\.\d+\.(\d{9,11})$/);
    if (!match) return null;
    let seconds = Number(match[1]);
    let limit = (now || new Date()).getTime() / 1000 + 86400;
    if (seconds < GA_EPOCH_MIN || seconds > limit) return null;
    return localDate(new Date(seconds * 1000));
}

// Whole local days from `birth` to today, or null when there is no usable birth date.
export function ageDays(birth, now) {
    if (!isDate(birth)) return null;
    let age = daysBetween(birth, localDate(now || new Date()));
    return age >= 0 ? age : null;
}
