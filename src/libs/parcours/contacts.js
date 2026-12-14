/**
 * The people this browser has exchanged with, without keeping a single nick.
 *
 * A nick is kept only as SHA-256(salt + lowercase nick). The salt is drawn once per browser and
 * never leaves it, so the fingerprints cannot be matched against a list of nicks, nor across
 * two browsers. Each fingerprint keeps the local days of exchange of the last RETENTION_DAYS
 * days. Nothing is sent anywhere.
 *
 * Known limit: a nick taken over by someone else reads as the same person.
 */

import { localDate, daysBetween, isDate } from '../activity.js';

export const RETENTION_DAYS = 30;
const STORAGE_KEY = 'asl_contacts';
const SALT_KEY = 'asl_contacts_salt';

function subtle() {
    return (typeof crypto !== 'undefined' && crypto.subtle) ? crypto.subtle : null;
}

function salt() {
    let value = window.localStorage.getItem(SALT_KEY);
    if (!value) {
        let bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        value = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
        window.localStorage.setItem(SALT_KEY, value);
    }
    return value;
}

// The fingerprint of `nick`, or null when hashing or storage is unavailable.
export async function fingerprint(nick) {
    if (!nick || !subtle()) return null;
    try {
        let data = new TextEncoder().encode(salt() + String(nick).toLowerCase());
        let digest = await subtle().digest('SHA-256', data);
        return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
        return null;
    }
}

function prune(days, today) {
    return days.filter((day) => {
        let age = isDate(day) ? daysBetween(day, today) : -1;
        return age >= 0 && age < RETENTION_DAYS;
    });
}

function load(today) {
    let contacts = {};
    try {
        let raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || '{}');
        Object.keys(raw || {}).forEach((key) => {
            let days = Array.isArray(raw[key]) ? prune(raw[key], today) : [];
            if (days.length) contacts[key] = days;
        });
    } catch (e) { /* unavailable or corrupt: start over */ }
    return contacts;
}

function save(contacts) {
    try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(contacts));
    } catch (e) { /* unavailable or full: stay silent */ }
}

// Has this browser exchanged with `nick` in the last RETENTION_DAYS days?
export async function isKnown(nick, now) {
    let key = await fingerprint(nick);
    return !!key && !!load(localDate(now || new Date()))[key];
}

// Has it exchanged with `nick` on a day before today?
export async function metAnotherDay(nick, now) {
    let today = localDate(now || new Date());
    let key = await fingerprint(nick);
    let days = (key && load(today)[key]) || [];
    return days.some((day) => day < today);
}

/**
 * Records an exchange with `nick` today. Returns what was known before it: `anotherDay` (an
 * exchange on an earlier day) and `firstToday` (none yet today), or null when hashing is
 * unavailable.
 */
export async function recordExchange(nick, now) {
    let today = localDate(now || new Date());
    let key = await fingerprint(nick);
    if (!key) return null;
    let contacts = load(today);
    let days = contacts[key] || [];
    let before = {
        anotherDay: days.some((day) => day < today),
        firstToday: days.indexOf(today) === -1,
    };
    if (before.firstToday) days.push(today);
    contacts[key] = days;
    save(contacts);
    return before;
}
