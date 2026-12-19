<template>
    <div class="kiwi-asl-ss-note" :role="count === 1 ? 'status' : null">
        <div class="inline-note block info">
            <i class="ic fa fa-shield" aria-hidden="true"/>
            <span>
                <b>{{ lead }}</b> {{ rule }}
                <button
                    v-if="register"
                    type="button"
                    class="btn-ghost sm kiwi-asl-ss-note__act"
                    @click="onRegister"
                >{{ $t('plugin-asl:ss_note_register') }}</button>
            </span>
        </div>
    </div>
</template>

<script>
/* global kiwi:true */

// One note after a series of private messages the server refused because of a setting of the
// person written to. A setting, not an error: neutral voice, never "blocked".
export default {
    props: {
        nick: { type: String, required: true },
        // c: share a channel (+c) · cut: the shared channel is gone · R: registered nicks (+R)
        kind: { type: String, required: true },
        count: { type: Number, default: 1 },
        register: { type: Boolean, default: false },
    },
    computed: {
        lead() {
            let key = this.count > 1 ? 'plugin-asl:ss_note_lead_many' : 'plugin-asl:ss_note_lead_one';
            return this.$t(key, { nick: this.nick });
        },
        rule() {
            return this.$t('plugin-asl:ss_note_rule_' + this.kind);
        },
    },
    methods: {
        onRegister() {
            kiwi.emit('account.register.show');
        },
    },
};
</script>

<style>
.kiwi-asl-ss-note {
    padding: 4px 12px 8px;
}

/* Kiwi does not reset buttons: the font would be the browser's. */
.kiwi-asl-ss-note__act {
    display: inline-flex;
    align-items: center;
    margin-top: 6px;
    font-family: inherit;
}
</style>
