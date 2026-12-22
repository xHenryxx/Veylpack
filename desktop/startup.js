'use strict';
const messages={
 en:{
  checking:'Checking for updates…',starting:'Starting Veylpack…',library:'Loading your library…',
  initial:'Setting up your library…',hint:'The first launch may take a little longer.',
  graphics:'Loading graphics…',collection:'Loading your collection…',preparing:'Preparing the update…',
  installing:'Installing the update…',failed:'Could not prepare the update.',
  retry:'Retry',offline:'Open current version',quit:'Quit'
 },
 it:{
  checking:'Verifica degli aggiornamenti…',starting:'Avvio di Veylpack…',library:'Caricamento della libreria…',
  initial:'Preparazione della libreria…',hint:'Il primo avvio può richiedere più tempo.',
  graphics:'Inizializzazione delle risorse grafiche…',collection:'Caricamento della collezione…',
  preparing:'Preparazione dell’aggiornamento…',installing:'Installazione dell’aggiornamento…',
  failed:'Impossibile preparare l’aggiornamento.',retry:'Riprova',offline:'Apri la versione attuale',quit:'Esci'
 },
 fr:{
  checking:'Recherche de mises à jour…',starting:'Démarrage de Veylpack…',library:'Chargement de la bibliothèque…',
  initial:'Préparation de la bibliothèque…',hint:'Le premier démarrage peut prendre un peu plus de temps.',
  graphics:'Chargement des ressources graphiques…',collection:'Chargement de la collection…',
  preparing:'Préparation de la mise à jour…',installing:'Installation de la mise à jour…',
  failed:'Impossible de préparer la mise à jour.',retry:'Réessayer',offline:'Ouvrir la version actuelle',quit:'Quitter'
 },
 de:{
  checking:'Suche nach Updates…',starting:'Veylpack wird gestartet…',library:'Bibliothek wird geladen…',
  initial:'Bibliothek wird eingerichtet…',hint:'Der erste Start kann etwas länger dauern.',
  graphics:'Grafiken werden geladen…',collection:'Sammlung wird geladen…',preparing:'Update wird vorbereitet…',
  installing:'Update wird installiert…',failed:'Das Update konnte nicht vorbereitet werden.',
  retry:'Erneut versuchen',offline:'Aktuelle Version öffnen',quit:'Beenden'
 },
 pt:{
  checking:'Verificando atualizações…',starting:'Iniciando o Veylpack…',library:'Carregando a biblioteca…',
  initial:'Preparando a biblioteca…',hint:'A primeira inicialização pode demorar um pouco mais.',
  graphics:'Carregando recursos gráficos…',collection:'Carregando a coleção…',preparing:'Preparando a atualização…',
  installing:'Instalando a atualização…',failed:'Não foi possível preparar a atualização.',
  retry:'Tentar novamente',offline:'Abrir versão atual',quit:'Sair'
 }
};
const code=new URLSearchParams(location.search).get('lang');
const text=messages[code]||messages.en;
document.documentElement.lang=code;
const select=name=>document.querySelector(name);
const actions=select('nav'),bar=select('progress');
for(const button of actions.children){
 button.textContent=text[button.dataset.action];
 button.onclick=()=>{actions.hidden=true;window.startup.choose(button.dataset.action);};
}
window.startup.onStatus(({phase,version,percent})=>{
 const determinate=Number.isFinite(percent);
 select('p').textContent=text[phase];
 select('small').textContent=phase==='initial'?text.hint:version?'Veylpack '+version:'';
 select('output').textContent=determinate?percent+'%':'';
 if(determinate)bar.value=percent;
 else bar.removeAttribute('value');
 bar.setAttribute('aria-label',text[phase]);
 actions.hidden=phase!=='failed';
 bar.hidden=!actions.hidden;
 select('small').hidden=!actions.hidden;
 if(!actions.hidden)actions.firstElementChild.focus();
});
