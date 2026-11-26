import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

import {migrateRequestedLeverage} from './services/preferenceMigration';
try{migrateRequestedLeverage(localStorage);}catch{console.error('No se pudieron migrar las preferencias de apalancamiento.');}
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
); 