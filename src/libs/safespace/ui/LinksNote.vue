<template>
    <div class="kiwi-asl-ss-note">
        <div class="inline-note block info">
            <i class="ic fa fa-link" aria-hidden="true"/>
            <span>
                <span v-html="offer"/>
                <button
                    type="button"
                    class="btn-ghost sm kiwi-asl-ss-note__act"
                    @click="allow"
                >{{ $t('plugin-asl:ss_links_allow') }}</button>
            </span>
        </div>
    </div>
</template>

<script>
// After she shows a masked link: let this conversation's links through from now on.
export default {
    props: {
        nick: { type: String, required: true },
        allow: { type: Function, required: true },
    },
    computed: {
        offer() {
            let nick = this.nick.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
            return this.$t('plugin-asl:ss_links_offer', {
                nick: '<b>' + nick + '</b>',
                interpolation: { escapeValue: false },
            });
        },
    },
};
</script>

<style src="./note.css"></style>
