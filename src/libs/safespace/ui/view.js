/* global kiwi:true */

/**
 * The view « Ma Safe place », mounted on demand over the app (a modal on a desk, a sheet from the
 * bottom on a phone: the theme decides), and given back its focus on close.
 */

import { shared, flag } from './shared.js';
import SafePlaceView from './SafePlaceView.vue';

let current = null;

export function closeView() {
    if (!current) return;
    let { vm, trigger } = current;
    current = null;
    shared.open = false;
    vm.$destroy();
    if (vm.$el.parentNode) vm.$el.parentNode.removeChild(vm.$el);
    if (trigger && document.body.contains(trigger)) trigger.focus();
}

// depuis: rail | carte | annonce | note | jeu
export function openView(depuis) {
    if (current) return;
    shared.api.emit('safe_space_ouvert', { depuis: depuis });
    flag('vue_ouverte', true);
    let Ctor = kiwi.Vue.extend(SafePlaceView);
    let vm = new Ctor();
    vm.$on('close', closeView);
    vm.$mount();
    (document.querySelector('.kiwi-wrap') || document.body).appendChild(vm.$el);
    current = { vm: vm, trigger: document.activeElement };
    shared.open = true;
    vm.$refs.modal.focus(); // only once in the page
}
