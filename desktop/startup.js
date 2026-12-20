const code=new URLSearchParams(location.search).get('lang');
const phrases={
  "en": [
    "Loading your library…",
    "The first launch may take a little longer."
  ],
  "it": [
    "Caricamento della raccolta…",
    "Il primo avvio può richiedere più tempo."
  ],
  "fr": [
    "Chargement de la collection…",
    "Le premier démarrage peut prendre un peu plus de temps."
  ],
  "pt": [
    "Carregando a coleção…",
    "A primeira inicialização pode demorar um pouco mais."
  ],
  "de": [
    "Sammlung wird geladen…",
    "Der erste Start kann etwas länger dauern."
  ]
};
document.documentElement.lang=code;
const [title,note]=phrases[code]||phrases.en;
document.title='Veylpack';
document.querySelector('p').textContent=title;
document.querySelector('small').textContent=note;
