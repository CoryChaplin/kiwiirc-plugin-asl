<template>
    <button
        v-if="visible"
        type="button"
        class="rl ss"
        :class="{ active: shared.open }"
        @click="open"
    >
        <span class="ic" :class="{ on: on }"><i class="fa fa-shield" aria-hidden="true"/></span>
        <span class="ss-txt">
            <span class="rl-nm">{{ t('ss_v_rail_name') }}<span
                v-if="isNew"
                class="tagx"
            >{{ t('ss_v_new') }}</span></span>
            <span class="ss-st">{{ subtitle }}</span>
        </span>
    </button>
</template>

<script>
// The Safe place entry at the head of her private messages: it opens the view, and says in its
// subtitle who may write to her and whether the protection is working.
import { shared, t, flag, snapshot, counts } from './shared.js';
import { anyOn, railState } from './state.js';
import { openView } from './view.js';

export default {
    props: {
        network: { type: Object, default: null },
    },
    data() {
        return { shared: shared };
    },
    computed: {
        visible() {
            let caps = shared.api.caps();
            return !!(caps && caps.rail) && this.network === shared.api.net();
        },
        settings() {
            return snapshot();
        },
        on() {
            return anyOn(this.settings);
        },
        // « nouveau » for the regulars, until they first open the view.
        isNew() {
            return !!(shared.api.caps() || {}).announce && !flag('vue_ouverte');
        },
        subtitle() {
            let state = railState(this.settings, counts());
            if (state.kind === 'nobody') return t('ss_v_rail_nobody');
            if (state.kind === 'all') return t('ss_v_rail_all');
            if (state.kind === 'active') return t('ss_v_rail_active');
            return t(state.n > 1 ? 'ss_v_count_many' : 'ss_v_count_one', { count: state.n });
        },
    },
    methods: {
        t: t,
        open() {
            openView('rail');
        },
    },
};
</script>
