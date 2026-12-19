<template>
    <div class="kiwi-asl-ss-note">
        <div class="inline-note block info">
            <i :class="'ic fa fa-' + icon" aria-hidden="true"/>
            <span>
                <span v-html="html"/>
                <button
                    v-if="act"
                    type="button"
                    class="btn-ghost sm kiwi-asl-ss-note__act"
                    @click="run"
                >{{ act }}</button>
            </span>
        </div>
    </div>
</template>

<script>
// A note in a conversation, with one action. `html` comes escaped from the caller.
export default {
    props: {
        icon: { type: String, default: 'shield' },
        html: { type: String, required: true },
        act: { type: String, default: '' },
        run: { type: Function, default: () => {} },
    },
};
</script>

<style src="./note.css"></style>
