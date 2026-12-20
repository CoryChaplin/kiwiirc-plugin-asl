<template>
    <div v-if="mine" class="invite" role="status">
        <div class="inv-av sys"><i class="fa fa-shield" aria-hidden="true"/></div>
        <div class="inv-body">
            <div class="inv-eyebrow">
                <i class="fa fa-shield" aria-hidden="true"/>{{ t(card ? 'ss_v_card_eyebrow' : 'ss_v_ann_eyebrow') }}
            </div>
            <b>{{ t(card ? 'ss_v_card_title' : 'ss_v_ann_title') }}</b> {{ t(card ? 'ss_v_card_text' : 'ss_v_ann_text') }}
        </div>
        <div class="inv-actions">
            <button type="button" class="btn-text" @click="ok">{{ t('ss_v_ok') }}</button>
            <button type="button" class="btn-cta sm" @click="regler">{{ t('ss_v_regler') }}</button>
        </div>
    </div>
</template>

<script>
// The discovery, once, at the head of a private conversation (buffer_top):
// - the card (newcomers of the test half): at the first PM a stranger sends her;
// - the announcement (regulars): at the first PM she opens after the launch, whatever it is.
// It is remembered as soon as it shows; it stays in that conversation until OK or Régler.
import { shared, t, flag } from './shared.js';
import { openView } from './view.js';

const PM = ['privmsg', 'action'];

export default {
    props: {
        network: { type: Object, default: null },
        buffer: { type: Object, default: null },
    },
    computed: {
        card() {
            return !!(shared.api.caps() || {}).card;
        },
        // This conversation may carry it: for the card, the conversation was opened by the other.
        candidate() {
            let buffer = this.buffer;
            if (!buffer || !buffer.isQuery() || shared.discovery.buffer || flag('decouverte')) return false;
            if (!shared.api.ours(this.network)) return false;
            if (!this.card) return true;
            let first = buffer.getMessages().find((m) => PM.indexOf(m.type) !== -1);
            return !!first && String(first.nick).toLowerCase() === buffer.name.toLowerCase();
        },
        mine() {
            return shared.discovery.buffer === this.buffer && !shared.discovery.closed;
        },
    },
    watch: {
        candidate: {
            immediate: true,
            handler(yes) {
                if (!yes) return;
                shared.discovery.buffer = this.buffer;
                flag('decouverte', true);
            },
        },
    },
    methods: {
        t: t,
        close(action) {
            shared.discovery.closed = true;
            shared.api.emit('decouverte', { action: action });
        },
        ok() {
            this.close('ok');
        },
        regler() {
            this.close('regler');
            openView(this.card ? 'carte' : 'annonce');
        },
    },
};
</script>
