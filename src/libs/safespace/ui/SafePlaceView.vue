<template>
    <!-- keydown.stop: Kiwi moves the focus to its input on any key from an element that is not a
         field or a button, which the switches are. -->
    <div class="overlay open kiwi-asl-ss-view" @click.self="close" @keydown.stop>
        <div
            ref="modal"
            class="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="kiwi-asl-ss-title"
            tabindex="-1"
        >
            <!-- Sub-views: masked words, blocked people. -->
            <template v-if="pane !== 'main'">
                <div class="modal-head">
                    <button
                        ref="back"
                        type="button"
                        class="modal-x back"
                        :aria-label="t('ss_v_back')"
                        @click="pane = 'main'"
                    ><i class="fa fa-chevron-left" aria-hidden="true"/></button>
                    <span id="kiwi-asl-ss-title" class="modal-title">
                        {{ t(pane === 'words' ? 'ss_v_mots' : 'ss_v_blocked') }}
                    </span>
                    <button type="button" class="modal-x" :aria-label="t('ss_v_close')" @click="close">
                        <i class="fa fa-times" aria-hidden="true"/>
                    </button>
                </div>

                <div v-if="pane === 'words'" class="modal-body">
                    <form class="kiwi-asl-ss-add" @submit.prevent="addWord">
                        <input
                            v-model="word"
                            class="input"
                            :placeholder="t('ss_v_word_ph')"
                            :aria-label="t('ss_v_word_aria')"
                        >
                        <button type="submit" class="btn-cta sm">{{ t('ss_v_add') }}</button>
                    </form>
                    <section class="settings-group">
                        <div class="sg-body">
                            <div v-for="(w, i) in s.mots" :key="w" class="opt-row">
                                <span class="opt-label">{{ w }}</span>
                                <span class="opt-ctrl">
                                    <button
                                        type="button"
                                        class="btn-icon"
                                        :aria-label="t('ss_v_remove', { word: w })"
                                        @click="removeWord(i)"
                                    ><i class="fa fa-times" aria-hidden="true"/></button>
                                </span>
                            </div>
                            <div v-if="!s.mots.length" class="opt-row">
                                <span class="opt-label kiwi-asl-ss-empty">{{ t('ss_v_words_empty') }}</span>
                            </div>
                        </div>
                    </section>
                    <section class="settings-group">
                        <div class="sg-head">{{ t('ss_v_words_when') }}</div>
                        <div class="sg-body" role="radiogroup" :aria-label="t('ss_v_words_when')">
                            <label v-for="a in ['masquer', 'bloquer']" :key="a" class="opt-row check">
                                <input
                                    type="radio"
                                    class="sr-only"
                                    name="kiwi-asl-ss-mots-action"
                                    :checked="s.motsAction === a"
                                    @change="set('mots_action', a)"
                                >
                                <span class="rdo"/>
                                <span class="opt-label">{{ t('ss_v_act_' + a) }}
                                    <span class="opt-hint">{{ t('ss_v_act_' + a + '_hint') }}</span>
                                </span>
                            </label>
                        </div>
                    </section>
                </div>

                <div v-else class="modal-body">
                    <section class="settings-group">
                        <div class="sg-body">
                            <div v-for="nick in blocked" :key="nick" class="opt-row">
                                <span class="opt-label"><b>{{ nick }}</b></span>
                                <span class="opt-ctrl">
                                    <button type="button" class="btn-ghost sm" @click="unblock(nick)">
                                        {{ t('ss_v_unblock') }}
                                    </button>
                                </span>
                            </div>
                            <div v-if="!blocked.length" class="opt-row">
                                <span class="opt-label kiwi-asl-ss-empty">{{ t('ss_v_blocked_empty') }}</span>
                            </div>
                        </div>
                    </section>
                    <div class="inline-note bare">
                        <i class="ic fa fa-info-circle" aria-hidden="true"/>
                        <span>{{ t('ss_v_blocked_note') }}</span>
                    </div>
                </div>
            </template>

            <!-- The view. -->
            <template v-else>
                <div class="modal-head">
                    <span class="modal-sh"><i class="fa fa-shield" aria-hidden="true"/></span>
                    <span id="kiwi-asl-ss-title" class="modal-title">{{ t('ss_v_title') }}</span>
                    <button type="button" class="modal-x" :aria-label="t('ss_v_close')" @click="close">
                        <i class="fa fa-times" aria-hidden="true"/>
                    </button>
                </div>
                <div class="modal-body">
                    <span v-if="preset" class="inline-note info kiwi-asl-ss-preset">
                        <i class="ic fa fa-shield" aria-hidden="true"/> {{ t('ss_v_preset') }}
                    </span>

                    <section class="settings-group">
                        <div class="sg-head">{{ t('ss_v_g_who') }}</div>
                        <div class="sg-body">
                            <div class="opt-row">
                                <span class="opt-label">{{ t('ss_v_accept') }}
                                    <span class="opt-hint">{{ t('ss_v_accept_hint') }}</span>
                                </span>
                                <span class="opt-ctrl">
                                    <span v-bind="tgl(s.accept, 'ss_v_accept')" @click="setAccept" @keydown.space.enter.prevent="setAccept"/>
                                </span>
                            </div>

                            <div class="opt-row wrap" :class="off">
                                <span class="opt-label">{{ t('ss_v_genre') }}<span
                                    v-if="count('genre')"
                                    class="ss-n"
                                >{{ count('genre') }}</span></span>
                                <span class="opt-ctrl">
                                    <span class="chips" role="group" :aria-label="t('ss_v_genres_aria')">
                                        <button
                                            v-for="g in ['femmes', 'hommes', 'autres']"
                                            :key="g"
                                            type="button"
                                            class="chip"
                                            :class="{ common: s.genres[g] }"
                                            :aria-pressed="String(!!s.genres[g])"
                                            :tabindex="s.accept ? 0 : -1"
                                            @click="toggleGenre(g)"
                                        >{{ t('ss_v_g_' + g) }}</button>
                                    </span>
                                </span>
                            </div>

                            <div v-if="s.minor" class="opt-row" :class="off">
                                <span class="opt-label">{{ t('ss_v_age') }}
                                    <span class="opt-hint">{{ t('ss_v_age_minor') }}</span>
                                </span>
                                <span class="opt-ctrl">
                                    <span class="opt-lock"><i class="fa fa-lock" aria-hidden="true"/></span>
                                </span>
                            </div>
                            <div v-else class="opt-row stack" :class="off">
                                <span class="opt-label">{{ t('ss_v_age') }}<span
                                    v-if="count('age')"
                                    class="ss-n"
                                >{{ count('age') }}</span></span>
                                <div class="age2">
                                    <output class="age-val" aria-hidden="true">{{ ages[0] }}</output>
                                    <div class="range2" :style="rangeStyle">
                                        <span class="r2-track"><span class="r2-fill"/></span>
                                        <input
                                            type="range"
                                            :min="bounds[0]"
                                            :max="bounds[1]"
                                            :value="ages[0]"
                                            :style="minOnTop ? { zIndex: 1 } : null"
                                            :aria-label="t('ss_v_age_min')"
                                            :tabindex="s.accept ? 0 : -1"
                                            @input="moveAge(0, $event)"
                                            @change="saveAge"
                                        >
                                        <input
                                            type="range"
                                            :min="bounds[0]"
                                            :max="bounds[1]"
                                            :value="ages[1]"
                                            :aria-label="t('ss_v_age_max')"
                                            :tabindex="s.accept ? 0 : -1"
                                            @input="moveAge(1, $event)"
                                            @change="saveAge"
                                        >
                                    </div>
                                    <output class="age-val" aria-hidden="true">{{ ages[1] }}</output>
                                </div>
                                <span class="opt-hint">{{ t('ss_v_age_hint') }}</span>
                            </div>

                            <div class="opt-row" :class="off">
                                <span class="opt-label">{{ t('ss_v_salons') }}</span>
                                <span class="opt-ctrl">
                                    <span v-bind="tgl(s.salons, 'ss_v_salons', true)" @click="flip('salons')" @keydown.space.enter.prevent="flip('salons')"/>
                                </span>
                            </div>
                            <div class="opt-row" :class="off">
                                <span class="opt-label">{{ t('ss_v_enreg') }}</span>
                                <span class="opt-ctrl">
                                    <span v-bind="tgl(s.enreg, 'ss_v_enreg', true)" @click="flip('enreg')" @keydown.space.enter.prevent="flip('enreg')"/>
                                </span>
                            </div>
                            <div v-if="!s.minor" class="opt-row" :class="off">
                                <span class="opt-label">{{ t('ss_v_univers') }}<span
                                    v-if="count('univers')"
                                    class="ss-n"
                                >{{ count('univers') }}</span>
                                </span>
                                <span class="opt-ctrl">
                                    <span v-bind="tgl(s.univers, 'ss_v_univers', true)" @click="flip('univers')" @keydown.space.enter.prevent="flip('univers')"/>
                                </span>
                            </div>
                            <button ref="blocked" type="button" class="opt-row as-btn" @click="pane = 'blocked'">
                                <span class="opt-label">{{ t('ss_v_blocked') }}</span>
                                <span class="opt-ctrl">
                                    <span class="as-val">{{ blocked.length || t('ss_v_none_f') }}</span>
                                    <i class="as-chev fa fa-chevron-right" aria-hidden="true"/>
                                </span>
                            </button>
                        </div>
                    </section>

                    <section class="settings-group">
                        <div class="sg-head">{{ t('ss_v_g_recv') }}</div>
                        <div class="sg-body">
                            <div class="opt-row">
                                <span class="opt-label">{{ t('ss_v_liens') }}<span
                                    v-if="count('liens')"
                                    class="ss-n"
                                >{{ count('liens') }}</span>
                                    <span class="opt-hint">{{ t(s.minor ? 'ss_v_always' : 'ss_v_liens_hint') }}</span>
                                </span>
                                <span class="opt-ctrl">
                                    <span v-if="s.minor" class="opt-lock"><i class="fa fa-lock" aria-hidden="true"/></span>
                                    <span v-else v-bind="tgl(s.liens, 'ss_v_liens')" @click="flip('liens')" @keydown.space.enter.prevent="flip('liens')"/>
                                </span>
                            </div>
                            <button ref="words" type="button" class="opt-row as-btn" @click="pane = 'words'">
                                <span class="opt-label">{{ t('ss_v_mots') }}</span>
                                <span class="opt-ctrl">
                                    <span class="as-val">{{ wordsValue }}</span>
                                    <i class="as-chev fa fa-chevron-right" aria-hidden="true"/>
                                </span>
                            </button>
                            <div v-if="count('mots')" class="ss-n-row">
                                <span class="ss-n">{{ count('mots') }}</span>
                            </div>
                            <div class="sg-sub">{{ t('ss_v_filters') }}<span class="sg-sub-n">{{ t('ss_v_filters_n') }}</span></div>
                            <div v-if="s.minor" class="opt-row">
                                <span class="opt-label">{{ t('ss_v_sexuel') }}
                                    <span class="opt-hint">{{ t('ss_v_always') }}</span>
                                </span>
                                <span class="opt-ctrl">
                                    <span class="opt-lock"><i class="fa fa-lock" aria-hidden="true"/></span>
                                </span>
                            </div>
                            <div v-else class="opt-row">
                                <span class="opt-label">{{ t('ss_v_sexuel') }}<span
                                    v-if="count('sexuel')"
                                    class="ss-n"
                                >{{ count('sexuel') }}</span>
                                    <label v-if="sexuelOn" class="opt-sub">
                                        <input
                                            type="checkbox"
                                            class="sr-only"
                                            :checked="s.sexuel === 'toujours'"
                                            @change="set('sexuel', $event.target.checked ? 'toujours' : 'sauf_salon_sexe')"
                                        >
                                        <span class="cbx"><i class="fa fa-check" aria-hidden="true"/></span>
                                        {{ t('ss_v_sexuel_always') }}
                                    </label>
                                    <span v-if="s.sexuel === 'sauf_salon_sexe' && s.inAdult" class="ss-paused">
                                        <i class="fa fa-pause-circle" aria-hidden="true"/>{{ t('ss_v_paused') }}
                                    </span>
                                </span>
                                <span class="opt-ctrl">
                                    <span
                                        v-bind="tgl(sexuelOn, 'ss_v_sexuel')"
                                        @click="set('sexuel', sexuelOn ? 'jamais' : 'sauf_salon_sexe')"
                                        @keydown.space.enter.prevent="set('sexuel', sexuelOn ? 'jamais' : 'sauf_salon_sexe')"
                                    />
                                </span>
                            </div>
                        </div>
                    </section>

                    <section v-if="woman" class="settings-group">
                        <div class="sg-head">{{ t('ss_v_g_others') }}</div>
                        <div class="sg-body">
                            <div class="opt-row">
                                <span class="opt-label">{{ t('ss_v_hide') }}</span>
                                <span class="opt-ctrl">
                                    <span v-bind="tgl(s.hide, 'ss_v_hide')" @click="flip('hide')" @keydown.space.enter.prevent="flip('hide')"/>
                                </span>
                            </div>
                        </div>
                    </section>
                </div>
            </template>
        </div>
    </div>
</template>

<script>
/* global kiwi:true */

// « Ma Safe place » (labo D65, scene 1; spec 02.2 §5.2). Every change is saved at once, through
// the main bundle's settings (which re-judge the senders kept out and re-apply the server modes).
// With new PMs refused, the filters on the person grey out: they only judge a PM that opens.
// The crude filter does not: it still folds messages in open conversations (spec, 16/12).
import { shared, t, snapshot, counts } from './shared.js';
import { crudeActive, genreOn, valueOf } from './state.js';

const AGE_TOP = 99;
// The two thumbs stay this many years apart: they never sit on each other (founder, 22/12).
const AGE_GAP = 10;

export default {
    data() {
        return { pane: 'main', word: '', live: null };
    },
    computed: {
        s() {
            return snapshot();
        },
        off() {
            return { off: !this.s.accept };
        },
        preset() {
            return !!(shared.api.caps() || {}).preset && !shared.api.anyChosen();
        },
        woman() {
            return shared.api.woman();
        },
        sexuelOn() {
            return this.s.sexuel !== 'jamais';
        },
        bounds() {
            return [shared.api.youngest, AGE_TOP];
        },
        ages() {
            return this.live || this.s.age || this.bounds;
        },
        // A range saved before the gap may still have both thumbs on one value: the one drawn on
        // top is then the only one the finger reaches. Above the middle the minimum goes on top
        // (it can still move down), below it the maximum (it can still move up): never stuck.
        minOnTop() {
            let [lo, hi] = this.bounds;
            return this.ages[0] > (lo + hi) / 2;
        },
        rangeStyle() {
            let [lo, hi] = this.bounds;
            let pos = (v) => ((v - lo) / (hi - lo) * 100) + '%';
            return { '--lo': pos(this.ages[0]), '--hi': pos(this.ages[1]) };
        },
        wordsValue() {
            let n = this.s.mots.length;
            if (!n) return t('ss_v_none_m');
            return t(n > 1 ? 'ss_v_words_many' : 'ss_v_words_one', { count: n });
        },
        blocked() {
            let net = shared.api.net();
            return net ? (net.ignored_list || []).slice() : [];
        },
        counted() {
            let s = this.s;
            let on = {
                genre: genreOn(s.genres),
                age: !!s.age,
                univers: s.univers,
                mots: s.mots.length > 0,
                sexuel: crudeActive(s),
                liens: !!s.minor || !!s.liens,
            };
            let all = counts();
            let out = {};
            Object.keys(on).forEach((k) => {
                out[k] = on[k] ? (all[k] || 0) : 0;
            });
            return out;
        },
    },
    watch: {
        // The button pressed goes away with its pane: the focus follows, into the sub-view (on
        // Back), and back onto the row that opened it.
        pane(now, before) {
            this.$nextTick(() => {
                let target = now === 'main' ? this.$refs[before] : this.$refs.back;
                (target || this.$refs.modal).focus();
            });
        },
    },
    mounted() {
        document.addEventListener('keydown', this.onKeydown, true);
    },
    beforeDestroy() {
        document.removeEventListener('keydown', this.onKeydown, true);
        this.saveAge(true);
    },
    methods: {
        t: t,
        // The day's counter under a filter: nothing at zero, nothing when the filter is off.
        count(key) {
            let n = this.counted[key];
            return n ? t(n > 1 ? 'ss_v_count_many' : 'ss_v_count_one', { count: n }) : '';
        },
        tgl(on, label, person) {
            let inert = person && !this.s.accept;
            return {
                class: { tgl: true, on: !!on },
                role: 'switch',
                tabindex: inert ? -1 : 0,
                'aria-checked': String(!!on),
                'aria-label': t(label),
            };
        },
        set(key, value) {
            shared.api.choose(key, value);
            shared.api.emit('safe_space_reglage', { reglage: key, valeur: valueOf(key, value) });
        },
        flip(key) {
            this.set(key, !shared.api.get(key));
        },
        setAccept() {
            let on = !this.s.accept;
            kiwi.state.setting('buffers.block_pms', !on);
            shared.api.emit('safe_space_reglage', { reglage: 'accepter', valeur: String(on) });
        },
        // At least one gender stays accepted.
        toggleGenre(g) {
            let next = Object.assign({}, this.s.genres, { [g]: !this.s.genres[g] });
            if (!next.femmes && !next.hommes && !next.autres) return;
            this.set('genres', next);
        },
        moveAge(i, event) {
            let next = this.ages.slice();
            next[i] = parseInt(event.target.value, 10);
            if (next[1] - next[0] < AGE_GAP) {
                let [lo, hi] = this.bounds;
                next[i] = i ? Math.min(hi, next[0] + AGE_GAP) : Math.max(lo, next[1] - AGE_GAP);
            }
            event.target.value = next[i];
            this.live = next;
        },
        // A thumb moved by keyboard sends a change at each arrow: saved once it rests.
        saveAge(now) {
            clearTimeout(this.ageTimer);
            if (!this.live) return;
            if (now !== true) {
                this.ageTimer = setTimeout(() => this.saveAge(true), 600);
                return;
            }
            let [lo, hi] = this.live;
            this.live = null;
            this.set('age', lo <= this.bounds[0] && hi >= this.bounds[1] ? null : [lo, hi]);
        },
        addWord() {
            let w = this.word.trim();
            this.word = '';
            if (!w || this.s.mots.some((m) => m.toLowerCase() === w.toLowerCase())) return;
            this.set('mots', this.s.mots.concat(w));
        },
        removeWord(i) {
            let next = this.s.mots.slice();
            next.splice(i, 1);
            this.set('mots', next);
        },
        // The usual gesture: the protection component unblocks, with its toast and Undo.
        unblock(nick) {
            let net = shared.api.net();
            let user = kiwi.state.getUser(net.id, nick) || kiwi.state.addUser(net, { nick: nick });
            kiwi.emit('asl.protect.block', { network: net, user: user });
        },
        close() {
            this.$emit('close');
        },
        onKeydown(event) {
            if (event.key === 'Escape') {
                event.stopPropagation();
                this.close();
                return;
            }
            if (event.key !== 'Tab') return;
            // Keep the focus inside the dialog.
            let items = Array.from(this.$refs.modal.querySelectorAll(
                'button, input, [tabindex="0"]'
            )).filter((el) => !el.disabled && el.offsetParent !== null);
            if (!items.length) return;
            let first = items[0];
            let last = items[items.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === this.$refs.modal)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        },
    },
};
</script>

<style>
/* The view is wider than the default modal: two-thumb range and gender chips on one line. On a
   phone the theme turns every modal into a sheet from the bottom. */
@media (min-width: 561px) {
    .kiwi-asl-ss-view .modal {
        width: 30rem;
    }
}

/* Only the body scrolls: the scrollbar starts under the title band, not beside it. */
.kiwi-asl-ss-view .modal {
    display: flex;
    flex-direction: column;
    overflow: hidden;
}

.kiwi-asl-ss-view .modal-head {
    flex-shrink: 0;
}

.kiwi-asl-ss-view .modal-body {
    display: flex;
    flex-direction: column;
    gap: 0.8rem;
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
}

.kiwi-asl-ss-view .modal-body > * {
    flex-shrink: 0;
}

.kiwi-asl-ss-view .kiwi-asl-ss-preset {
    align-self: flex-start;
}

.kiwi-asl-ss-add {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

/* The theme's .btn-cta is a skin without a shape: same small geometry as the card's. */
.kiwi-asl-ss-add .btn-cta.sm {
    display: inline-flex;
    align-items: center;
    min-height: 1.9rem;
    padding: 0.2rem 0.8rem;
    border: 1px solid transparent;
    border-radius: var(--radius-pill, 9999px);
    font-size: var(--text-xs, 0.75rem);
    line-height: 1.25;
}

.kiwi-asl-ss-add .btn-cta.sm:focus-visible {
    outline: none;
    box-shadow: var(--focus-ring, 0 0 0 3px rgba(66, 133, 244, 0.55));
}

.kiwi-asl-ss-add .input {
    flex: 1;
    min-width: 0;
}

.kiwi-asl-ss-view .kiwi-asl-ss-empty {
    color: var(--color-text-muted, #8a8a8a);
    font-size: var(--text-sm, 0.8125rem);
}

/* Kiwi does not reset buttons: the font would be the browser's. */
.kiwi-asl-ss-view button {
    font-family: inherit;
}

/* ————— Fallback without the design system —————
   Under a theme that does not provide the DS objects, these rules restore what is broken (a
   window, visible switches and controls), not what is plain. A layered rule always loses to
   the theme's unlayered rules, so each rule only uses properties the EuropNet theme declares
   on the same element and state: anything else would also paint under EuropNet. Colours come
   from the variables every Kiwi theme defines; greys are translucent to read on dark themes. */
@layer kiwi-asl-ss-fallback {
    .kiwi-asl-ss-view.overlay {
        position: fixed;
        inset: 0;
        z-index: 1000;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 1rem;
        background: rgba(0, 0, 0, 0.45);
    }

    .kiwi-asl-ss-view .modal {
        width: 23.75rem;
        max-width: 92vw;
        max-height: 86vh;
        background: var(--brand-default-bg, #fff);
        border-radius: 10px;
        box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
    }

    @media (max-width: 560px) {
        .kiwi-asl-ss-view.overlay {
            align-items: flex-end;
            padding: 0;
        }

        .kiwi-asl-ss-view .modal {
            width: 100%;
            max-width: 100%;
            max-height: 90vh;
            border-radius: 10px 10px 0 0;
        }
    }

    .kiwi-asl-ss-view .modal-head {
        display: flex;
        align-items: center;
        gap: 0.625rem;
        padding: 0.875rem 1rem;
        border-bottom: 1px solid rgba(128, 128, 128, 0.3);
    }

    .kiwi-asl-ss-view .modal-title {
        flex: 1;
        min-width: 0;
        font-size: 0.9375rem;
        font-weight: 700;
        color: var(--brand-default-fg, #222);
    }

    .kiwi-asl-ss-view .modal-x {
        width: 1.875rem;
        height: 1.875rem;
        flex-shrink: 0;
        display: flex;
        align-items: center;
        justify-content: center;
        border: 0;
        background: none;
        border-radius: 50%;
        color: var(--brand-default-fg, #222);
        cursor: pointer;
    }

    .kiwi-asl-ss-view .modal-body {
        padding: 1rem;
    }

    .kiwi-asl-ss-view .settings-group {
        border: 1px solid rgba(128, 128, 128, 0.3);
        border-radius: 10px;
        overflow: hidden;
    }

    .kiwi-asl-ss-view .sg-head {
        display: flex;
        align-items: center;
        padding: 0.6rem 0.9rem;
        font-weight: 700;
        color: var(--brand-default-fg, #222);
        border-bottom: 1px solid rgba(128, 128, 128, 0.3);
    }

    .kiwi-asl-ss-view .sg-body {
        padding: 0.35rem 0.9rem 0.55rem;
    }

    .kiwi-asl-ss-view .sg-sub {
        padding: 0.55rem 0 0.1rem;
        border-top: 1px solid rgba(128, 128, 128, 0.25);
        font-size: 0.7rem;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #8a8a8a;
    }

    .kiwi-asl-ss-view .sg-sub .sg-sub-n {
        margin-left: 0.35rem;
        text-transform: none;
        letter-spacing: 0;
    }

    /* Option rows: label on the left, control on the right, hint under the label. */
    .kiwi-asl-ss-view .opt-row {
        display: flex;
        align-items: center;
        gap: 0.7rem;
        padding: 0.42rem 0;
        min-height: 2.4rem;
    }

    .kiwi-asl-ss-view .opt-row + .opt-row {
        border-top: 1px solid rgba(128, 128, 128, 0.25);
    }

    .kiwi-asl-ss-view .opt-row .opt-label {
        flex: 1;
        min-width: 0;
        color: var(--brand-default-fg, #222);
    }

    .kiwi-asl-ss-view .opt-row .opt-hint {
        display: block;
        font-size: 0.75rem;
        color: #8a8a8a;
        margin-top: 0.05rem;
    }

    .kiwi-asl-ss-view .opt-row .opt-ctrl {
        flex-shrink: 0;
        display: flex;
        align-items: center;
        gap: 0.4rem;
    }

    .kiwi-asl-ss-view .opt-row.check {
        cursor: pointer;
    }

    .kiwi-asl-ss-view .opt-row.stack {
        flex-direction: column;
        align-items: stretch;
        gap: 0.4rem;
    }

    .kiwi-asl-ss-view .opt-row.wrap {
        flex-wrap: wrap;
        row-gap: 0.4rem;
    }

    .kiwi-asl-ss-view .opt-row.wrap .opt-label {
        flex: 1 1 8rem;
    }

    .kiwi-asl-ss-view .opt-row.wrap .opt-ctrl {
        flex-shrink: 1;
        min-width: 0;
        margin-left: auto;
    }

    /* Without it, a row that does not apply stays clickable. */
    .kiwi-asl-ss-view .opt-row.off {
        opacity: 0.45;
        pointer-events: none;
    }

    .kiwi-asl-ss-view .opt-row .opt-lock {
        width: 2.4rem;
        text-align: center;
        color: #8a8a8a;
    }

    .kiwi-asl-ss-view .opt-row .opt-sub {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        margin-top: 0.35rem;
        font-size: 0.75rem;
        cursor: pointer;
    }

    :where(.kiwi-asl-ss-view button.opt-row.as-btn) {
        width: 100%;
        border: 0;
        background: none;
        font: inherit;
        color: inherit;
        text-align: left;
    }

    .kiwi-asl-ss-view .opt-row.as-btn {
        min-height: 2.75rem;
        cursor: pointer;
    }

    .kiwi-asl-ss-view .opt-row.as-btn .as-val {
        font-size: 0.8125rem;
        color: #8a8a8a;
    }

    .kiwi-asl-ss-view .ss-n {
        display: block;
        margin-top: 0.05rem;
        font-size: 0.75rem;
        font-weight: 700;
    }

    .kiwi-asl-ss-view .ss-n-row {
        margin-top: -0.3rem;
        padding: 0 0 0.35rem;
    }

    .kiwi-asl-ss-view .ss-paused {
        display: flex;
        align-items: center;
        gap: 0.35rem;
        margin-top: 0.2rem;
        font-size: 0.75rem;
    }

    /* Switch: an empty element only the theme draws. The state reads by colour AND by the
       knob's side, since a theme's primary colour may sit close to its background. */
    .kiwi-asl-ss-view .tgl {
        position: relative;
        flex-shrink: 0;
        width: 2.4rem;
        height: 1.35rem;
        padding: 0;
        border: 0;
        border-radius: 9999px;
        background: rgba(128, 128, 128, 0.55);
        cursor: pointer;
    }

    .kiwi-asl-ss-view .tgl.on {
        background: var(--brand-primary, #42b992);
    }

    .kiwi-asl-ss-view .tgl::after {
        content: '';
        position: absolute;
        top: 2px;
        left: 2px;
        width: 1.05rem;
        height: 1.05rem;
        border-radius: 50%;
        background: #fff;
    }

    .kiwi-asl-ss-view .tgl.on::after {
        left: 1.1rem;
    }

    .kiwi-asl-ss-view .tgl:focus-visible {
        outline: none;
        box-shadow: 0 0 0 3px rgba(66, 133, 244, 0.55);
    }

    /* Gender chips: the chosen one has no other carrier than its fill. */
    .kiwi-asl-ss-view .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        align-items: center;
    }

    .kiwi-asl-ss-view .chip {
        display: inline-flex;
        align-items: center;
        height: 1.625rem;
        padding: 0 0.625rem;
        border-radius: 9999px;
        background: transparent;
        color: var(--brand-default-fg, #222);
        border: 1px solid rgba(128, 128, 128, 0.5);
        font-size: 0.75rem;
        font-weight: 700;
    }

    .kiwi-asl-ss-view .chip.common {
        background: var(--brand-primary, #42b992);
        color: #fff;
        border-color: var(--brand-primary, #42b992);
    }

    /* Age range: two native inputs stacked on one track (see the theme's .range2). */
    .kiwi-asl-ss-view .age2 {
        display: flex;
        align-items: center;
        gap: 0.6rem;
    }

    .kiwi-asl-ss-view .age2 .age-val {
        width: 2.25rem;
        flex-shrink: 0;
        text-align: center;
        font-weight: 700;
        font-variant-numeric: tabular-nums;
        color: var(--brand-default-fg, #222);
    }

    .kiwi-asl-ss-view .range2 {
        position: relative;
        flex: 1;
        height: 2.75rem;
    }

    .kiwi-asl-ss-view .range2 .r2-track {
        position: absolute;
        top: 50%;
        left: 22px;
        right: 22px;
        height: 0.3rem;
        margin-top: -0.15rem;
        border-radius: 9999px;
        background: rgba(128, 128, 128, 0.45);
    }

    .kiwi-asl-ss-view .range2 .r2-fill {
        position: absolute;
        top: 0;
        bottom: 0;
        left: var(--lo, 0%);
        right: calc(100% - var(--hi, 100%));
        border-radius: inherit;
        background: var(--brand-primary, #42b992);
    }

    .kiwi-asl-ss-view .range2 input[type="range"] {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        margin: 0;
        background: none;
        pointer-events: none;
        -webkit-appearance: none;
        appearance: none;
    }

    .kiwi-asl-ss-view .range2 input[type="range"]::-webkit-slider-runnable-track {
        background: none;
    }

    .kiwi-asl-ss-view .range2 input[type="range"]::-moz-range-track {
        background: none;
    }

    .kiwi-asl-ss-view .range2 input[type="range"]::-webkit-slider-thumb {
        -webkit-appearance: none;
        pointer-events: auto;
        width: 44px;
        height: 44px;
        border: calc((44px - 1.35rem) / 2) solid transparent;
        border-radius: 50%;
        background: var(--brand-primary, #42b992) padding-box;
        box-shadow: inset 0 0 0 3px #fff;
        cursor: grab;
    }

    .kiwi-asl-ss-view .range2 input[type="range"]::-moz-range-thumb {
        pointer-events: auto;
        box-sizing: border-box;
        width: 44px;
        height: 44px;
        border: calc((44px - 1.35rem) / 2) solid transparent;
        border-radius: 50%;
        background: var(--brand-primary, #42b992) padding-box;
        box-shadow: inset 0 0 0 3px #fff;
        cursor: grab;
    }

    .kiwi-asl-ss-view .range2 input[type="range"]:focus-visible::-webkit-slider-thumb {
        box-shadow: inset 0 0 0 3px rgba(66, 133, 244, 0.9);
    }

    .kiwi-asl-ss-view .range2 input[type="range"]:focus-visible::-moz-range-thumb {
        box-shadow: inset 0 0 0 3px rgba(66, 133, 244, 0.9);
    }

    /* Checkbox and radio: the native input is hidden, the drawn box carries the state. */
    .kiwi-asl-ss-view .sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
    }

    .kiwi-asl-ss-view .cbx,
    .kiwi-asl-ss-view .rdo {
        width: 1.15rem;
        height: 1.15rem;
        border: 1px solid rgba(128, 128, 128, 0.7);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        flex-shrink: 0;
    }

    .kiwi-asl-ss-view .cbx {
        border-radius: 0.3rem;
        color: #fff;
    }

    .kiwi-asl-ss-view .rdo {
        border-radius: 50%;
    }

    .kiwi-asl-ss-view input:checked + .cbx {
        background: var(--brand-primary, #42b992);
        border-color: var(--brand-primary, #42b992);
    }

    .kiwi-asl-ss-view input:checked + .rdo {
        border-color: var(--brand-primary, #42b992);
    }

    .kiwi-asl-ss-view input:checked + .rdo::after {
        content: '';
        width: 0.55rem;
        height: 0.55rem;
        border-radius: 50%;
        background: var(--brand-primary, #42b992);
    }

    .kiwi-asl-ss-view input:focus-visible + .cbx,
    .kiwi-asl-ss-view input:focus-visible + .rdo {
        outline: none;
        box-shadow: 0 0 0 3px rgba(66, 133, 244, 0.55);
    }

    .kiwi-asl-ss-view .cbx i {
        font-size: 0.7rem;
        opacity: 0;
    }

    .kiwi-asl-ss-view input:checked + .cbx i {
        opacity: 1;
    }

    /* Buttons and field of the sub-views. */
    .kiwi-asl-ss-view .btn-ghost {
        min-height: 2.375rem;
        padding: 0.25rem 1.125rem;
        border: 1px solid rgba(128, 128, 128, 0.5);
        border-radius: 9999px;
        background: transparent;
        color: var(--brand-default-fg, #222);
        font-weight: 700;
        cursor: pointer;
    }

    .kiwi-asl-ss-view .btn-ghost.sm {
        min-height: 1.9rem;
        padding: 0.2rem 0.8rem;
        font-size: 0.75rem;
    }

    .kiwi-asl-ss-view .btn-icon {
        width: 2.125rem;
        height: 2.125rem;
        border: 0;
        border-radius: 50%;
        background: none;
        color: var(--brand-default-fg, #222);
        cursor: pointer;
    }

    .kiwi-asl-ss-add .btn-cta {
        background: var(--brand-primary, #42b992);
        color: #fff;
        font-weight: 700;
        cursor: pointer;
    }

    .kiwi-asl-ss-view .input {
        box-sizing: border-box;
        height: 2.6rem;
        padding: 0 1.1rem;
        border: 1px solid rgba(128, 128, 128, 0.5);
        border-radius: 9999px;
        background: var(--brand-input-bg, transparent);
        color: var(--brand-input-fg, inherit);
        font-family: inherit;
    }
}
</style>
