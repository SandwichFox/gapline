import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/titillium-web/400.css';
import '@fontsource/titillium-web/600.css';
import '@fontsource/titillium-web/700.css';
import '@fontsource-variable/saira/wdth.css';
// The Studio design's type; its files load only once a page uses it.
import '@fontsource-variable/geologica';
import { i18nReady } from './i18n';
import './index.css';
import { App, loadOpeningPage } from './App';
import { registerServiceWorker } from './lib/data/push';
import { applyDesignFromAddress } from './lib/ui/customDesigns';

// `?design=f1` turns a custom design off before anything is drawn with it.
applyDesignFromAddress();

// Rendered once the page's language and the page itself are in: no text shows untranslated, and
// the page shows at once.
const render = () =>
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
void Promise.all([i18nReady, loadOpeningPage()]).then(render, render);

registerServiceWorker();
