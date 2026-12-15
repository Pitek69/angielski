import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { App } from './App';
import { applyTheme, resolveDark } from './components/theme';
import { initialLoad } from './state/store';

// Apply the saved theme before the first paint to avoid a flash.
applyTheme(resolveDark(initialLoad.state.settings.theme));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
