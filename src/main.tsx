import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';
import { keepFresh } from './lib/fresh';
import { fitScreen } from './lib/viewport';
import { startSync } from './lib/sync';

fitScreen();
startSync();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

keepFresh();
