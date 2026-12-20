import '@fontsource-variable/inter';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App.jsx';

const lang=window.electronAPI?.startup?.language||'en';
document.documentElement.lang=lang;
const lines={"en": ["Loading your library…", "The first launch may take a little longer."], "it": ["Caricamento della raccolta…", "Il primo avvio può richiedere più tempo."], "fr": ["Chargement de la collection…", "Le premier démarrage peut prendre un peu plus de temps."], "pt": ["Carregando a coleção…", "A primeira inicialização pode demorar um pouco mais."], "de": ["Sammlung wird geladen…", "Der erste Start kann etwas länger dauern."]};
document.querySelectorAll('#startup-overlay p').forEach((p,i)=>{p.textContent=(lines[lang]||lines.en)[i]});
const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
