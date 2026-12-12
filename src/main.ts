import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from './router';
import './assets/main.css';
import { registerFonts } from './assets/fonts';
import { useAppFontStore } from './stores/appFont';
import { useAccentStore } from './stores/accent';

registerFonts();

const app = createApp(App);
const pinia = createPinia();
app.use(pinia);

// Apply the saved font and accent color before the first render to avoid a flash of the defaults.
useAppFontStore(pinia).initialize();
useAccentStore(pinia).initialize();

app.use(router).mount('#app');
