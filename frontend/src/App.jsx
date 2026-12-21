import {preferences} from './markets.mjs';
import {displayMeta as getRarityMeta,displayOrder as getRarityOrderValue,displayShort as getRarityShort,displayClass as getRarityClassName} from './gallery.mjs';
import {profiles} from './foil/materials';
import {Viewer} from './Gallery.jsx';
import LocalizedImage from './i18n/LocalizedImage';
import { useLanguage, initializeLanguage, term, locale, cardText } from './i18n';
import { t } from "./i18n";import { InspectorMeta, InspectorEffects } from './InspectorMeta';
import { createCardFilter, compareStat, quantityMap } from './cardFilters.mjs';
import { usePoolWindow } from './VirtualPool';
import { useScrollbars } from './Scrollbars';
import { useHoverBadges } from './HoverBadges';
import React, { useRef, useEffect, useState, useMemo } from "react";

import { DownloadStatus, useAppearance, useFoilVisibility } from "./Appearance";
import "./Remastered.css";
import "./Workspace.css";
import { useCardDrag, moveBefore } from "./CardDrag";
import TopNavbar from "./TopNavbar";
import ImportDropdown from "./ImportDropdown";
import SettingsDropdown from "./SettingsDropdown";
import { Scrollbars, ConfirmAction, DeckEditor, Icon } from "./DeckUI";
import PackSimulator from "./PackSimulator";
import CustomSelect from "./CustomSelect";
import {
  loadOfflineYgoData,
  convertCardForApp,
  findCardsByNames,
  findCardsByIds,
  runOfflineUpdate } from
"./offlineYgoData";

const getLimitationIconSrc = (value, forbidden=false) => {
  const number=Number(value);
  if(!forbidden && !Number.isInteger(number))return null;
  if(!forbidden&&(number<1||number>100))return null;
  return 'ygo-data://media/limits/'+(forbidden?'forbidden':number)+'.png';
};
import modernBanlistUrl from "./banlist/MODERN.txt?url";
import genesysBanlistUrl from "./banlist/GENESYS.txt?url";
import masterDuelBanlistUrl from "./banlist/MASTER DUEL.txt?url";
import hatBanlistUrl from "./banlist/HAT.txt?url";
import tenguBanlistUrl from "./banlist/TENGU.txt?url";
import edisonBanlistUrl from "./banlist/EDISON.txt?url";
import goatBanlistUrl from "./banlist/GOAT.txt?url";


const BANLIST_URLS = {
  MODERN: modernBanlistUrl,
  GENESYS: genesysBanlistUrl,
  MASTER_DUEL: masterDuelBanlistUrl,
  HAT: hatBanlistUrl,
  TENGU: tenguBanlistUrl,
  EDISON: edisonBanlistUrl,
  GOAT: goatBanlistUrl
};

const DYNAMIC_BANLISTS = ["MODERN", "GENESYS", "MASTER_DUEL"];
const STATIC_BANLIST_DATES = {
  GOAT: "2005-04-01",
  EDISON: "2010-04-01",
  TENGU: "2011-09-01",
  HAT: "2014-05-01"
};

const formatBanlistDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(locale());
};

const normalizeCardName = (name = "") =>
name.
replace(/\s*\([^)]*\)\s*$/g, "").
replace(/[“”]/g, '"').
replace(/[’]/g, "'").
replace(/\s+/g, " ").
trim().
toLowerCase();

const getCardBaseId = (card) => String(card?.id || card?.uid || "").split("-")[0];

const parseBanlistText = (text, banlistName) => {
  const byId = {};
  const byName = {};
  const isGenesys = banlistName === "GENESYS";
  let section = "";
  let updatedAt = "";
  let effectiveDate = "";
  let formatEndDate = "",whitelist = false;const allowedIds = {};

  text.split(/\r?\n/).forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) return;
    if (line === '$whitelist') {whitelist = true;return;}
    if (line.startsWith('--EndDate ')) {formatEndDate = line.slice(10).trim();return;}

    if (/^#\s*effectiveDate\s*=/i.test(line)) {effectiveDate = line.split("=").slice(1).join("=").trim();return;}
    if (/^#\s*updatedAt\s*=/i.test(line)) {
      updatedAt = line.split("=").slice(1).join("=").trim();
      return;
    }
    if (/^#\s*generatedAt\s*=/i.test(line)) {
      updatedAt = line.split("=").slice(1).join("=").trim();
      return;
    }

    if (line.startsWith("#")) {
      const key = line.replace(/^#+/, "").trim().toLowerCase();
      if (key.includes("forbidden")) section = "forbidden";else
      if (key.includes("semi")) section = "semi";else
      if (key.includes("limited")) section = "limited";
      return;
    }

    if (line.startsWith("!") || line.startsWith("$") || line.startsWith("--")) return;

    if (isGenesys) {
      const match = line.match(/^(.+?)(?:\s+|\t+)(\d+)$/);
      if (!match) return;
      const name = match[1].trim().replace(/^"|"$/g, "");
      const value = Number(match[2]);
      if (!Number.isNaN(value)) byName[normalizeCardName(name)] = value;
      return;
    }

    const idFormat = line.match(/^(\d+)\s+([0-3])(?:\s+--\s*(.+))?$/);
    if (idFormat) {
      const [, id, limitRaw, nameRaw] = idFormat;
      const limit = Number(limitRaw);
      allowedIds[id] = true;
      if (limit > 2) return;
      const cleanName = (nameRaw||"").split(/\t+/)[0].trim();
      byId[id] = limit;
      if(cleanName)byName[normalizeCardName(cleanName)] = limit;
      return;
    }

    // Formato lista LF generato automaticamente:
    // #forbidden / #limited / #semi-limited + nomi carta.
    if (section) {
      const cleanName = line.replace(/^"|"$/g, "").trim();
      if (!cleanName) return;
      const value = section === "forbidden" ? 0 : section === "limited" ? 1 : 2;
      byName[normalizeCardName(cleanName)] = value;
    }
  });

  return { byId, byName, updatedAt, effectiveDate, format: banlistName, formatEndDate, whitelist, allowedIds };
};

function formatCardEffect(effect, card) {
  if (card?.type === 'Normal Monster') return String(effect || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const typeColorMap = {
    FIRE: "type-fire",
    PYRO: "type-fire",
    WATER: "type-water",
    AQUA: "type-water",
    WIND: "type-wind",
    "WINGED BEAST": "type-wind",
    EARTH: "type-earth",
    ROCK: "type-earth",
    BEAST: "type-earth",
    WARRIOR: "type-earth",
    DARK: "type-dark",
    FIEND: "type-dark",
    SPELLCASTER: "type-dark",
    ZOMBIE: "type-dark",
    LIGHT: "type-light",
    FAIRY: "type-light",
    THUNDER: "type-light",
    DIVINE: "type-divine",
    "DIVINE-BEAST": "type-divine"
  };

  const zoneKeywords = [
  "Graveyard",
  "GY",
  "Extra Deck",
  "Banished",
  "Monster Zone",
  "Pendulum Zone",
  "Spell & Trap Zone"];


  const phaseKeywords = [
  "Draw Phase",
  "Standby Phase",
  "Main Phase 1",
  "Main Phase 2",
  "Battle Phase",
  "Damage Step",
  "End Phase"];


  let formatted = String(effect || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  formatted = formatted.replace(/"([^"]+)"/g, (_, content) => {
    return `<span class="quote-highlight">"${content}"</span>`;
  });
  formatted = formatted.
  replace(/(●)/g, "\n$1").
  replace(/\n{2,}(?=\n?●)/g, "\n");

  // Se carta Extra Deck, evidenzia la prima riga
  const isExtra = card?.type?.match(/Fusion|Synchro|XYZ|Link/i);
  if (isExtra) {
    const lines = formatted.replace(/\r\n?|\\r\\n|\\n/g, "\n").split("\n");
    if (lines.length > 0) {
      const boundary = lines[0].search(/(?=This (?:Fusion|Synchro|Xyz|Link) Summoned|Must (?:first )?be|If |When |You can |Once per turn)/);
      if (boundary > 0) {const first = lines[0];lines[0] = `<span class="requirements">${first.slice(0, boundary)}</span>\n${first.slice(boundary)}`;} else
      if (lines.length > 1) lines[0] = `<span class="requirements">${lines[0]}</span>`;
    }
    formatted = lines.join("\n");
  }

  // One longest-first pass over text nodes. Never match inside generated markup.
  const labels=new Map();
  const add=(word,style)=>{
    const title=word.toLowerCase().replace(/\b[a-z]/g,c=>c.toUpperCase());
    for(const text of [word,...(typeof term==='function'?[term(word),term(title)]:[])]){
      if(text)labels.set(text.replace(/&/g,'&amp;').toLowerCase(),style);
    }
  };
  Object.entries(typeColorMap).forEach(([word,style])=>add(word,style));
  phaseKeywords.forEach(word=>add(word,'phase'));
  zoneKeywords.forEach(word=>add(word,'zone'));
  const pattern=[...labels.keys()].sort((a,b)=>b.length-a.length).map(x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');
  const keyword=new RegExp(String.raw`(?<![\p{L}\p{M}])(?:${pattern})(?![\p{L}\p{M}])`,'giu');
  formatted=formatted.split(/(<[^>]*>)/).map((part,i)=>i%2?part:part.replace(keyword,
    match=>`<span class="${labels.get(match.toLowerCase())}">${match}</span>`)).join('');
  formatted = formatted.replace(/\b([1-9]\d{0,4}|10000)\b/g, (match) => {
    const num = parseInt(match);
    if (num % 50 === 0 && num <= 10000) {
      return `<span class="highlight-number">${num}</span>`;
    } else if (num >= 1 && num <= 12) {
      return `<span class="highlight-small">${num}</span>`;
    }
    return match;
  });
  formatted = formatted.replace(
    /\[ *(Pendulum Effect|Monster Effect) *\]/gi,
    (match) => `<span class="effect-header">${match}</span>`
  );

  return formatted.trim();
}

const getCardMainGroup = (card) => {
  const type = card.type?.toLowerCase() || "";

  if (type.includes("monster")) return 1;
  if (type.includes("spell")) return 2;
  if (type.includes("trap")) return 3;
  return 4;
};


const getSpellTrapSubOrder = (card) => {
  const order = card.type?.toLowerCase().includes('trap') ? ['normal', 'continuous', 'counter'] : ['normal', 'quick-play', 'continuous', 'equip', 'field', 'ritual'];
  const index = order.indexOf(card.race?.toLowerCase());return index < 0 ? 99 : index;
};



const getRarityStyle = (rarity) => {
  const order = getRarityOrderValue(rarity);
  if (order >= 39) return { border: "2px solid #ffffff", boxShadow: "0 0 26px rgba(255,255,255,0.96), 0 0 42px rgba(140,220,255,0.45)" };
  if (order >= 34) return { border: "2px solid #d8b56a", boxShadow: "0 0 23px rgba(255,190,90,0.86), 0 0 32px rgba(255,120,230,0.35)" };
  if (order >= 30) return { border: "2px solid #ff77ee", boxShadow: "0 0 21px rgba(255,119,238,0.84), 0 0 30px rgba(100,220,255,0.34)" };
  if (order >= 26) return { border: "2px solid #ff77ee", boxShadow: "0 0 18px rgba(255,119,238,0.78)" };
  if (order >= 22) return { border: "2px solid #ffd34d", boxShadow: "0 0 16px rgba(255,211,77,0.76)" };
  if (order >= 18) return { border: "2px solid #ffd34d", boxShadow: "0 0 14px rgba(255,211,77,0.72)" };
  if (order >= 6) return { border: "2px solid #45d7ff", boxShadow: "0 0 12px rgba(69,215,255,0.62)" };
  if (order >= 4) return { border: "2px solid #cfcfcf", boxShadow: "0 0 8px rgba(255,255,255,0.28)" };
  return { border: "1px solid #777", boxShadow: "none" };
};

const getMonsterOrder = (card) => {
  const type = card.type?.toLowerCase() || '';
  for (const [name, rank] of [['link', 8], ['xyz', 7], ['synchro', 6], ['fusion', 5], ['pendulum', 4], ['ritual', 3]]) if (type.includes(name)) return rank;
  return type.includes('normal') ? 1 : 2;
};

const sortCardsSmart = (cards, sortByRarity = false) => {
  return [...cards].sort((a, b) => {
    if (sortByRarity) {
      const rarityDiff =
      getRarityOrderValue(b.rarity) - getRarityOrderValue(a.rarity);
      if (rarityDiff !== 0) return rarityDiff;
    }

    const aType = a.type?.toLowerCase() || "";
    const bType = b.type?.toLowerCase() || "";
    const aIsMonster = aType.includes("monster");
    const bIsMonster = bType.includes("monster");

    if (aIsMonster && !bIsMonster) return -1;
    if (!aIsMonster && bIsMonster) return 1;

    if (aIsMonster && bIsMonster) {
      const typeDiff = getMonsterOrder(a) - getMonsterOrder(b);
      if (typeDiff !== 0) return typeDiff;

      const levelDiff = (b.level || 0) - (a.level || 0);
      if (levelDiff !== 0) return levelDiff;
      const atkDiff = (Number(b.atk) || 0) - (Number(a.atk) || 0);if (atkDiff) return atkDiff;
      const defDiff = (Number(b.def) || 0) - (Number(a.def) || 0);if (defDiff) return defDiff;
    }

    const groupDiff = getCardMainGroup(a) - getCardMainGroup(b);
    if (groupDiff !== 0) return groupDiff;

    if (getCardMainGroup(a) === 2 || getCardMainGroup(a) === 3) {
      const subDiff = getSpellTrapSubOrder(a) - getSpellTrapSubOrder(b);
      if (subDiff !== 0) return subDiff;
    }

    return a.name.localeCompare(b.name);
  });
};

function UpdateNotice(){
 const [info,setInfo]=useState(null);
 const {language}=useLanguage();
 useEffect(()=>window.electronAPI?.onAppUpdate?.(setInfo),[]);
 if(!info)return null;
 const ready={en:'Restarts on exit',it:'Riavvio alla chiusura',de:'Neustart beim Beenden',fr:'Redémarrage à la fermeture',pt:'Reinício ao fechar'};
 return <aside className="version-notice" role="status"><b>Veylpack {info.version}</b> {info.ready?ready[language]:info.percent+'%'}
 <progress max={100} value={info.percent}/></aside>;
}
function App() {
  const {revision:languageRevision}=useLanguage();useEffect(() => initializeLanguage(), []);
  useAppearance();
  useHoverBadges();
  useScrollbars();
  useFoilVisibility();
  const [showRarities, setShowRarities] = useState(()=>localStorage.getItem('deck.showRarities')==='true');
  const [sortByRarity, setSortByRarity] = useState(()=>localStorage.getItem('deck.sortByRarity')==='true');
  useEffect(()=>{localStorage.setItem('deck.showRarities',String(showRarities));},[showRarities]);
  useEffect(()=>{localStorage.setItem('deck.sortByRarity',String(sortByRarity));},[sortByRarity]);
  const [selectedBanlist, setSelectedBanlist] = useState("");
  const [banlistData, setBanlistData] = useState({ byId: {}, byName: {}, updatedAt: "" });
  const [banlistUpdatedAt, setBanlistUpdatedAt] = useState("");
  const [dynamicBanlists, setDynamicBanlists] = useState({});
  const [banlistCheckDates, setBanlistCheckDates] = useState({ ...STATIC_BANLIST_DATES });
  const [page, setPage] = useState("main");
  const activeSection = page === "packs" ? "packs" : "main";
  const [markets,setMarkets]=useState(preferences);
  useEffect(()=>{localStorage.setItem("markets",JSON.stringify(markets))},[markets]);
  const [gallery,setGallery]=useState(false),[raritySearch,setRaritySearch]=useState("");
  const [packSearch, setPackSearch] = useState("");
  const [showSaveNotification, setShowSaveNotification] = useState(false);
  const scrollRef = React.useRef(null);
  const maxProgressRef = React.useRef(0);
  const radius = 44;
  const stroke = 8;
  const size = 100;
  const circumference = 2 * Math.PI * radius;
  const [deckBounceKey, setDeckBounceKey] = useState(0);
  const [extraBounceKey, setExtraBounceKey] = useState(0);
  const [deckLimitReached, setDeckLimitReached] = useState(false);
  const [extraLimitReached, setExtraLimitReached] = useState(false);
  const [importProgress, setImportProgress] = useState(0);
  const offset = 2 * Math.PI * radius * (1 - importProgress / 100);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [sortOption, setSortOption] = useState("");
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const [inspected, setInspected] = useState(null);
  useEffect(() => { if (activeSection !== 'main') setInspected(null); }, [activeSection]);
  function inspectCard(event, card) {
    event.preventDefault();
    event.stopPropagation();
    const art = Number(card.image?.match(/(?:\/|%2F)(\d+)\.(?:jpg|png|webp)/i)?.[1]);
    setInspected(card.card_images?.some(image => image.id === art) ? {...card, artId: art} : card);
  }
  const [lastHoveredCard, setLastHoveredCard] = useState(null);
  const [sidebarTop, setSidebarTop] = useState("82px");
  const cardRef = React.useRef([]);
  const [extraDeck, setExtraDeck] = useState([]);
  const [deck, setDeck] = useState([]);
  const [cardData, setCardData] = useState([]);
  const [manualPool, setManualPool] = useState(false);
  const [importSource, setImportSource] = useState(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [cacheStatus, setCacheStatus] = useState(null);
  useEffect(() => {
    window.electronAPI?.readSession?.().then((state) => {
      if (state?.version === 1) {
        setManualPool(Boolean(state.manualPool));setCardData(state.cards || []);setDeck(state.deck || []);setExtraDeck(state.extraDeck || []);
      }
    }).catch(console.error).finally(() => setSessionReady(true));
    if (!window.electronAPI?.readSession) setSessionReady(true);
    return window.electronAPI?.onCacheStatus?.((status) => setCacheStatus(prev=>prev?.phase===status.phase&&prev?.databaseChanged===status.databaseChanged&&prev?.completed===status.completed?prev:{...status}));
  }, []);
  useEffect(() => {
    if (!sessionReady) return;
    const timer = setTimeout(() => window.electronAPI?.saveSession?.({ version: 1, cards: cardData, deck, extraDeck, manualPool }).catch(console.error), 350);
    return () => clearTimeout(timer);
  }, [cardData, deck, extraDeck, sessionReady, manualPool]);
  const selectedCardIds = useMemo(() => new Set([...deck, ...extraDeck].map((card) => card.uid)), [deck, extraDeck]);
  useEffect(() => window.electronAPI?.onPrepareClose?.(async () => {
    try {
      if (sessionReady) await window.electronAPI.saveSession({ version: 1, cards: cardData, deck, extraDeck, manualPool });
      await window.electronAPI.finishClose();
    } catch {alert(t("Impossibile salvare la sessione. Controlla lo spazio disponibile su disco prima di chiudere."));}
  }), [sessionReady, cardData, deck, extraDeck, manualPool]);
  const [offlineDb, setOfflineDb] = useState(null);
  useEffect(() => {if (!offlineDb || !sessionReady) return;let cancelled = false;let timer;document.fonts.ready.then(() => {if (cancelled) return;timer = setTimeout(() => {document.getElementById('startup-overlay')?.remove();window.electronAPI?.interfaceReady?.();}, 16);});return () => {cancelled = true;clearTimeout(timer);};}, [offlineDb, sessionReady]);

  useEffect(()=>window.electronAPI?.onEditionsChanged?.(()=>loadOfflineYgoData().then(setOfflineDb)),[]);
  const [offlineUpdateStatus, setOfflineUpdateStatus] = useState("");
  useEffect(() => {
    if (cacheStatus?.databaseChanged) loadOfflineYgoData().then(setOfflineDb);
  }, [cacheStatus?.databaseChanged]);
  const [tooltipIndex, setTooltipIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sideCards, setSideCards] = useState([]);
  const [typeCounts, setTypeCounts] = useState({
    monster: 0,
    spell: 0,
    trap: 0
  });


  useEffect(() => {
    let active = true;
    loadOfflineYgoData().then((db) => {
      if (!active) return;
      setOfflineDb(db);
      if (db?.meta?.cardCount || db?.meta?.productCount) {
        setOfflineUpdateStatus(`Offline DB: ${db.meta.cardCount || 0} carte, ${db.meta.productCount || 0} prodotti`);
      } else {
        setOfflineUpdateStatus("Offline DB non presente: esegui Update.");
      }
    });
    return () => {active = false;};
  }, []);

  const refreshOfflineDb = async () => {
    const db = await loadOfflineYgoData();
    setOfflineDb(db);
    setOfflineUpdateStatus(`Offline DB: ${db?.meta?.cardCount || 0} carte, ${db?.meta?.productCount || 0} prodotti`);
    return db;
  };

  const handleUpdateOfflineData = async () => {
    try {
      setLoading(true);
      setImportProgress(1);
      setOfflineUpdateStatus(t("Aggiornamento database offline in corso..."));
      const result = await runOfflineUpdate((msg) => setOfflineUpdateStatus(String(msg || "")));
      await refreshOfflineDb();
      const lists=await window.electronAPI?.updateDynamicBanlists?.();
      if(lists){setDynamicBanlists(lists.banlists);setBanlistCheckDates({...STATIC_BANLIST_DATES,...lists.lastChecked});}
      setImportProgress(100);
      alert(t("Database offline aggiornato.")+(result?.phase==="partial"?"\n"+t("Immagini non disponibili")+" · "+result.failures:""));
    } catch (error) {
      console.error(error);
      alert(error.message || t("Errore durante l'update offline."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const checkDynamicBanlists = async () => {
      try {
        if (window.electronAPI?.updateDynamicBanlists) {
          const result = await window.electronAPI.updateDynamicBanlists();
          if (cancelled) return;
          setDynamicBanlists(result?.banlists || {});
          setBanlistCheckDates({ ...STATIC_BANLIST_DATES, ...(result?.lastChecked || {}) });
          return;
        }

        const cached = JSON.parse(localStorage.getItem("dynamicBanlists") || "{}");
        const cachedDates = JSON.parse(localStorage.getItem("dynamicBanlistChecks") || "{}");
        if (!cancelled) {
          setDynamicBanlists(cached);
          setBanlistCheckDates({ ...STATIC_BANLIST_DATES, ...cachedDates });
        }

        const endpoints = {
          MODERN: "https://db.ygoprodeck.com/api/v7/cardinfo.php?format=tcg",
          GENESYS: "https://db.ygoprodeck.com/api/v7/cardinfo.php?format=genesys",
          MASTER_DUEL: "https://db.ygoprodeck.com/api/v7/cardinfo.php?format=master%20duel"
        };

        const cleanNameForList = (name = "") => String(name).replace(/\r?\n/g, " ").trim();
        const withHeader = (title, body, stamp) => [`!${title}`, `# updatedAt=${stamp}`, body.trim(), ""].join("\n");
        const lfList = (title, cards, banField, stamp) => {
          const forbidden = [];
          const limited = [];
          const semi = [];
          (cards || []).forEach((card) => {
            const status = card?.banlist_info?.[banField];
            const name = cleanNameForList(card?.name);
            if (!name || !status) return;
            if (status === "Forbidden") forbidden.push(name);else
            if (status === "Limited") limited.push(name);else
            if (status === "Semi-Limited") semi.push(name);
          });
          return withHeader(title, ["#forbidden", ...forbidden.sort(), "", "#limited", ...limited.sort(), "", "#semi-limited", ...semi.sort()].join("\n"), stamp);
        };

        const stamp = new Date().toISOString();
        const next = { ...cached };
        const nextDates = { ...cachedDates };
        for (const key of DYNAMIC_BANLISTS) {
          const res = await fetch(endpoints[key]);
          if (!res.ok) throw new Error(`Banlist ${key}: ${res.status}`);
          const json = await res.json();
          if (key === "GENESYS") {
            const lines = (json.data || []).
            filter((card) => card.genesys_points && card.genesys_points > 0).
            map((card) => `${cleanNameForList(card.name)}\t${card.genesys_points}`).
            sort();
            next[key] = withHeader("GENESYS", lines.join("\n"), stamp);
          } else {
            next[key] = lfList(key === "MASTER_DUEL" ? "MASTER DUEL" : "MODERN", json.data || [], "ban_tcg", stamp);
          }
          nextDates[key] = stamp;
        }
        localStorage.setItem("dynamicBanlists", JSON.stringify(next));
        localStorage.setItem("dynamicBanlistChecks", JSON.stringify(nextDates));
        if (!cancelled) {
          setDynamicBanlists(next);
          setBanlistCheckDates({ ...STATIC_BANLIST_DATES, ...nextDates });
        }
      } catch (error) {
        console.warn("Check banlist dinamiche non riuscito, uso cache/file statici:", error);
      }
    };

    checkDynamicBanlists();
    return () => {cancelled = true;};
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!selectedBanlist) {
      setBanlistData({ byId: {}, byName: {}, updatedAt: "" });
      setBanlistUpdatedAt("");
      return;
    }

    const applyText = (text) => {
      if (cancelled) return;
      const parsed = parseBanlistText(text, selectedBanlist);
      setBanlistData(parsed);
      setBanlistUpdatedAt(banlistCheckDates[selectedBanlist] || parsed.updatedAt || "");
    };

    if (dynamicBanlists[selectedBanlist]) {
      applyText(dynamicBanlists[selectedBanlist]);
    } else {
      fetch(BANLIST_URLS[selectedBanlist]).
      then((res) => res.text()).
      then(applyText).
      catch((err) => {
        console.error("Errore caricamento banlist:", err);
        if (!cancelled) {
          setBanlistData({ byId: {}, byName: {}, updatedAt: "" });
          setBanlistUpdatedAt(banlistCheckDates[selectedBanlist] || "");
        }
      });
    }

    return () => {
      cancelled = true;
    };
  }, [selectedBanlist, dynamicBanlists, banlistCheckDates]);

  const getBanlistValue = (card) => {
    if (!selectedBanlist) return null;
    const id = getCardBaseId(card);
    return banlistData.byId[id] ?? banlistData.byName[normalizeCardName(card?.name)] ?? null;
  };

  const getDeckCopiesByName = (card) =>
  [...deck, ...extraDeck].filter(
    (c) => normalizeCardName(c.name) === normalizeCardName(card.name)
  ).length;

  const getGenesysTotal = () =>
  [...deck, ...extraDeck].reduce((total, card) => {
    const value = banlistData.byName[normalizeCardName(card.name)] ?? 0;
    return total + value;
  }, 0);

  useEffect(() => {
    console.log("window.electronAPI:", window.electronAPI);
  }, []);

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState({
    category: "",
    attribute: "",
    type: "",
    level: "",
    atk: "",
    def: "",
    name: ""
  });
  useEffect(() => {
    if (scrollRef.current?.view) {
      scrollRef.current.view.scrollTop = 0;
    }
  }, [filters, sortOption]);

  const [deckPath, setDeckPath] = useState(() => {
    const saved = localStorage.getItem("deckPath");
    if (saved) return saved;

    if (window.electronAPI && window.electronAPI.getPlatform) {
      const platform = window.electronAPI.getPlatform();
      if (platform === "win32") return "C:\\ProjectIgnis\\deck";
      if (platform === "android") return "/storage/emulated/0/EDOPro/deck";
    }

    return "";
  });

  const [deckName, setDeckName] = useState(
    localStorage.getItem("deckName") || "IlMioDeck"
  );
  useEffect(() => {if (!offlineDb?.cardsById || !sessionReady) return;const enrich = (cards) => cards.map((c) => {const data = offlineDb.cardsById.get(String(c.id));if (!data) return c;return { ...c, linkval: data.linkval, linkmarkers: data.linkmarkers, scale: data.scale, pend_desc: data.pend_desc, monster_desc: data.monster_desc };});setCardData(enrich);setDeck(enrich);setExtraDeck(enrich);}, [offlineDb, sessionReady]);
  const applyFilters = useMemo(() => createCardFilter(filters), [filters]);
  const [chipFilter, setChipFilter] = useState('');
  const baseCards = useMemo(() => manualPool ? cardData : cardData.filter(applyFilters), [cardData, filters, manualPool, languageRevision]);
  const filteredCards = useMemo(() => baseCards.filter((c) => manualPool || !chipFilter || (chipFilter.startsWith('rarity:') ? getRarityMeta(c.rarity).name === chipFilter.slice(7) : c.type?.toLowerCase().includes(chipFilter))), [baseCards, chipFilter, manualPool]);
  const toggleChip = (value) => {setManualPool(false);setChipFilter((previous) => previous === value ? '' : value);};
  const copiesByName = useMemo(() => quantityMap(cardData), [cardData]);
  const sortedCards = useMemo(() => manualPool ? filteredCards :
  sortOption === "" ?
  sortCardsSmart(filteredCards, sortByRarity) :
  [...filteredCards].sort((a, b) => {


    switch (sortOption) {
      case "atk":
        return compareStat(a, b, 'atk');
      case "def":
        return compareStat(a, b, 'def');
      case "level":
        return compareStat(a, b, 'level');
      case 'quantity':return (copiesByName.get(b.name) || 0) - (copiesByName.get(a.name) || 0) || a.name.localeCompare(b.name);
      case "name":
        return a.name.localeCompare(b.name);
      default:
        return 0;
    }
  }), [filteredCards, sortOption, sortByRarity, manualPool, copiesByName]);

  const poolWindow = usePoolWindow(sortedCards, scrollRef);
  useEffect(() => {
    const scrollElement = scrollRef.current?.view;

    const updateSidebarTop = () => {
      const scrollTop = scrollElement?.scrollTop || 0;
      setSidebarTop(scrollTop === 0 ? "82px" : "70px");
    };

    if (scrollElement) {
      scrollElement.addEventListener("scroll", updateSidebarTop);
      updateSidebarTop();
    }

    return () => {
      scrollElement?.removeEventListener("scroll", updateSidebarTop);
    };
  }, []);

  useEffect(() => {
    localStorage.setItem("deckPath", deckPath);
  }, [deckPath]);

  useEffect(() => {
    localStorage.setItem("deckName", deckName);
  }, [deckName]);

  const buttonStyle = {
    padding: "8px 16px",
    backgroundColor: "#1e1e1e",
    color: "#f0f0f0",
    border: "1px solid #444",
    cursor: "pointer"
  };
  useEffect(() => {
    const handleDrop = async (e) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file && /\.(ydk|txt|ydke)$/i.test(file.name)) {
        await handleYdkImport({ target: { files: [file] } });
      }
    };

    let dragTimer;
    const clearDrag = () => document.body.classList.remove('file-drag-over');
    const preventDefault = (e) => {e.preventDefault();if ([...e.dataTransfer.types].includes('Files')) {document.body.classList.add('file-drag-over');clearTimeout(dragTimer);dragTimer = setTimeout(clearDrag, 220);}};

    window.addEventListener("dragover", preventDefault);
    window.addEventListener("drop", handleDrop);

    return () => {
      clearTimeout(dragTimer);clearDrag();window.removeEventListener("dragover", preventDefault);
      window.removeEventListener("drop", handleDrop);
    };
  }, []);

  const handlePaste = async () => {
    try {setImportSource({ text: await navigator.clipboard.readText(), nonce: Date.now() });setImportMenuOpen(true);} catch {setImportMenuOpen(true);}
  };
  const handleYdkImport = async (e) => {const file = e.target.files[0];if (file) {setImportSource({ text: await file.text(), nonce: Date.now() });setImportMenuOpen(true);}};

  const handleYdkExport = async () => {
    const mainIDs = deck.map((c) => c.uid.split("-")[0]);
    const extraIDs = extraDeck.map((c) => c.uid.split("-")[0]);

    const content = [
    "#created by Veylpack",
    "#main",
    ...mainIDs,
    "#extra",
    ...extraIDs,
    "!side"].
    join("\n");

    // ✅ Check ambiente Electron
    if (window.electronAPI) {
      const destination = deckPath || (await window.electronAPI.selectFolder());
      if (!destination) return false;
      if (!deckPath) setDeckPath(destination);
      try {
        await window.electronAPI.saveDeckFile({ content, deckPath: destination, deckName });
        setShowSaveNotification(true);
        setTimeout(() => setShowSaveNotification(false), 2000);
        return true;
      } catch (err) {
        return false;
      }
    } else {
      // 🌐 Fallback browser
      const blob = new Blob([content], {
        type: "text/plain;charset=utf-8"
      });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${deckName}.ydk`;
      a.click();
      URL.revokeObjectURL(a.href);
      return true;
    }
  };

  const sortDeck = () => {setDeck(sortCardsSmart(deck));setExtraDeck(sortCardsSmart(extraDeck));};

  const addOrRemoveCard = (card, beforeUid) => {
    const lowerType = card.type.toLowerCase();
    const isExtra =
    lowerType.includes("fusion") ||
    lowerType.includes("synchro") ||
    lowerType.includes("xyz") ||
    lowerType.includes("link");

    const isInDeck = isExtra ?
    extraDeck.find((c) => c.uid === card.uid) :
    deck.find((c) => c.uid === card.uid);

    // BLOCCO: se NON è già nel deck e si è oltre il limite
    if (!isInDeck) {
      if (!isExtra && deck.length >= 60) {
        setDeckLimitReached(true);
        setDeckBounceKey((k) => k + 1); // forza animazione
        return;
      }
      if (isExtra && extraDeck.length >= 15) {
        setExtraLimitReached(true);
        setExtraBounceKey((k) => k + 1); // forza animazione
        return;
      }

      const banlistValue = getBanlistValue(card);
      if (selectedBanlist && selectedBanlist !== "GENESYS" && banlistValue !== null && banlistValue !== undefined) {
        const copiesInDeck = getDeckCopiesByName(card);
        if (banlistValue === 0 || copiesInDeck >= banlistValue) {
          isExtra ? setExtraLimitReached(true) : setDeckLimitReached(true);
          isExtra ? setExtraBounceKey((k) => k + 1) : setDeckBounceKey((k) => k + 1);
          return;
        }
      }
    }

    // RESET messaggi se va tutto bene o se si rimuove
    setDeckLimitReached(false);
    setExtraLimitReached(false);

    const updated = [...cardData];
    const realIndex = cardData.findIndex((c) => c.uid === card.uid);
    if (realIndex === -1) return;

    if (isInDeck) {
      const remover = isExtra ?
      extraDeck.filter((c) => c.uid !== card.uid) :
      deck.filter((c) => c.uid !== card.uid);
      isExtra ? setExtraDeck(remover) : setDeck(remover);
      updated[realIndex] = { ...updated[realIndex], count: updated[realIndex].count + 1 };
    } else {
      isExtra ? setExtraDeck(moveBefore([...extraDeck, card], card.uid, beforeUid)) : setDeck(moveBefore([...deck, card], card.uid, beforeUid));
      updated[realIndex] = { ...updated[realIndex], count: updated[realIndex].count - 1 };
    }

    setCardData(updated);

    // aggiorna i conteggi tipi SOLO se main deck
    if (!isExtra) {
      const updatedDeck = isInDeck ?
      deck.filter((c) => c.uid !== card.uid) :
      [...deck, card];
      const monster = updatedDeck.filter((c) =>
      c.type.toLowerCase().includes("monster")
      ).length;
      const spell = updatedDeck.filter((c) =>
      c.type.toLowerCase().includes("spell")
      ).length;
      const trap = updatedDeck.filter((c) =>
      c.type.toLowerCase().includes("trap")
      ).length;
      setTypeCounts({ monster, spell, trap });
    }
  };

  const toggleTooltip = (index) => {
    setTooltipIndex((prev) => prev === index ? null : index);
  };

  const clearCardGrid = () => {
    setCardData([]);
    setDeck([]);
    setExtraDeck([]);
    setTypeCounts({ monster: 0, spell: 0, trap: 0 });
    setLastHoveredCard(null);
    setTooltipIndex(null);
  };

  const clearDeckBox = () => {
    setCardData((previous) => previous.map((card) => ({ ...card, count: 1 })));
    setDeck([]);
    setExtraDeck([]);
    setTypeCounts({ monster: 0, spell: 0, trap: 0 });
    setDeckLimitReached(false);
    setExtraLimitReached(false);
    setTooltipIndex(null);
  };



  const renderBanlistBadge = (card, size = "normal") => {
    const value = getBanlistValue(card);
    if (!selectedBanlist || value === null || value === undefined) return null;

    const isSmall = size === "small";
    const isForbidden = selectedBanlist !== "GENESYS" && value === 0;
    const iconSrc = getLimitationIconSrc(value, isForbidden);

    if (!iconSrc) return null;

    return (
      <img
        className={"banlist-badge-img" + (isSmall ? " banlist-badge-img-small" : "")}
        src={iconSrc}
        alt={isForbidden ? "Proibita" : `Limitazione ${value}`}
        draggable={false}
      />);

  };



  const rarityCounts = baseCards.reduce((acc, card) => {
    const rarity = getRarityMeta(card.rarity).name;
    acc[rarity] = (acc[rarity] || 0) + 1;
    return acc;
  }, {});

  const visibleRarityCounts = Object.entries(rarityCounts).sort((a, b) => {
    return getRarityOrderValue(b[0]) - getRarityOrderValue(a[0]);
  });

  const displayedBanlistDate = selectedBanlist ?
  STATIC_BANLIST_DATES[selectedBanlist] || banlistData.effectiveDate || banlistData.updatedAt || "" :
  "";

  useCardDrag(({ uid, from, to, before }) => {
    const card = cardData.find((c) => c.uid === uid);if (!card) return;
    const extra = /fusion|synchro|xyz|link/i.test(card.type);
    if (to !== 'pool' && to !== (extra ? 'extra' : 'main')) {const zone = document.querySelector(`[data-drop-zone="${to}"]`);zone?.animate([{ boxShadow: 'inset 0 0 0 2px #ff5268', transform: 'translateX(-4px)' }, { boxShadow: 'inset 0 0 0 2px #ff5268', transform: 'translateX(4px)', offset: .3 }, { boxShadow: 'inset 0 0 0 2px #ff5268', transform: 'translateX(-3px)', offset: .6 }, { boxShadow: 'inset 0 0 0 0 transparent', transform: 'translateX(0)' }], { duration: 420 });return;}
    setManualPool(true);
    const visibleOrder = new Map(sortedCards.map((c, i) => [c.uid, i]));
    const inVisualOrder = (previous) => [...previous].sort((a, b) => (visibleOrder.get(a.uid) ?? Infinity) - (visibleOrder.get(b.uid) ?? Infinity));
    setCardData(inVisualOrder);
    if (from === to) {
      if (to === 'pool') {const visible = new Set(sortedCards.map((c) => c.uid));setCardData(moveBefore([...sortedCards, ...cardData.filter((c) => !visible.has(c.uid))], uid, before));setManualPool(true);} else
      if (to === 'main') setDeck((previous) => moveBefore(previous, uid, before));else
      setExtraDeck((previous) => moveBefore(previous, uid, before));
      return;
    }
    if (to === 'pool' && from !== 'pool') {addOrRemoveCard(card);setManualPool(true);setCardData((previous) => moveBefore(inVisualOrder(previous), uid, before));return;}
    if (from === 'pool' && !selectedCardIds.has(uid)) {

      addOrRemoveCard(card, before);
    }
  });

  const deckThumbFallback = (event, card) => {
    if (!card?.id || event.currentTarget.dataset.fallbackApplied === "1") return;
    event.currentTarget.dataset.fallbackApplied = "1";
    event.currentTarget.src = `/data/cards/${card.id}.jpg`;
  };

  return (
    <div className={`app-shell section-${activeSection}`}>
      <UpdateNotice/>
      <DownloadStatus status={cacheStatus} />
      {offlineDb&&!offlineDb.cards.length&&<div className="library-start" role="status">
        <h2>Veylpack</h2>
        {cacheStatus?.phase==='offline'?<>
          <p>{t('Connettiti a Internet per scaricare il catalogo iniziale.')}</p>
          <button onClick={handleUpdateOfflineData} disabled={loading}>{t('Riprova')}</button>
        </>:<p>{t('Preparazione del catalogo…')}</p>}
      </div>}
      <TopNavbar
        filters={filters}
        setFilters={(value) => {setManualPool(false);setFilters(value);}}
        sortOption={sortOption}
        setSortOption={(value) => {setManualPool(false);setSortOption(value);}}
        deckPath={deckPath}
        setDeckPath={setDeckPath}
        deckName={deckName}
        setDeckName={setDeckName}
        handleYdkExport={handleYdkExport}
        importContext={{ onRefresh: refreshOfflineDb, source: importSource, cards: offlineDb?.cards || [], format: selectedBanlist, banlist: banlistData, onConfirm: (rows) => {
            const added = rows.flatMap((row) => Array.from({ length: row.quantity }, () => ({ ...convertCardForApp(row.card), importSection: row.section, originalImportId: row.originalId || row.id || null })));
            setCardData((previous) => [...previous, ...added]);
          } }}
        handlePaste={handlePaste}
        handleYdkImport={handleYdkImport}
        setImportMenuOpen={setImportMenuOpen}
        importMenuOpen={importMenuOpen}
        setSettingsOpen={setSettingsOpen}
        settingsOpen={settingsOpen}
        filtersOpen={filtersOpen}
        setFiltersOpen={setFiltersOpen}
        showSaveNotification={showSaveNotification}
        setPage={setPage}
        activePage={activeSection}
        markets={markets} setMarkets={setMarkets} gallery={gallery} toggleGallery={()=>setGallery(v=>!v)} packSearch={gallery?raritySearch:packSearch}
        setPackSearch={gallery?setRaritySearch:setPackSearch}
        onUpdateOfflineData={handleUpdateOfflineData}
        offlineUpdateStatus={offlineUpdateStatus}
        isUpdatingOffline={loading}
      />
      <div className="section-slider">
        <section className="app-section deck-section">
        <div className="deck-viewport">
          <div
              className={`noselect-global ${showRarities ? "rarities-visible" : ""}`}
              style={{
                backgroundColor: "#121212",
                minHeight: "100vh",
                color: "#f0f0f0",
                padding: "16px",
                paddingTop: "82px",
                overflowX: "hidden",
                overflowY: "auto"
              }}
            >
            {loading &&
              <div
                style={{
                  position: "fixed",
                  top: 0,
                  left: 0,
                  width: "100vw",
                  height: "100vh",
                  backgroundColor: "rgba(0, 0, 0, 0.7)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 10000,
                  flexDirection: "column"
                }}
              >
                <div className="circular-loader">
                  <div
                    className="circular-loader"
                    style={{ position: "relative", width: 100, height: 100 }}
                  >
                    <svg width={size} height={size}>
                      <circle
                        className="progress-ring__circle"
                        r={radius}
                        cx={size / 2}
                        cy={size / 2}
                        fill="transparent"
                        stroke="#00ccff"
                        strokeWidth={stroke}
                        strokeLinecap="round"
                        style={{
                          strokeDasharray: circumference,
                          strokeDashoffset:
                          circumference * (1 - importProgress / 100),
                          transition: "stroke-dashoffset 0.3s linear",
                          transform: "rotate(-90deg)",
                          transformOrigin: "50% 50%"
                        }}
                      />
                    </svg>
                  </div>

                  <div className="circular-loader__text">{importProgress}%</div>
                </div>
              </div>
              }

            <div className="deck-workspace">
              <aside className="card-inspector">              {/* Colonna sinistra: tooltip carta */}
              {lastHoveredCard?.image &&
                  <div className="tooltip-card-preview-external" onContextMenu={e => inspectCard(e, lastHoveredCard)}>
                  <LocalizedImage foil={showRarities && getRarityMeta(lastHoveredCard.rarity).name} card={lastHoveredCard} src={lastHoveredCard.image} alt={lastHoveredCard.name} loading="lazy" decoding="async" />
                </div>
                  }
              <div
                    className="tooltip-selectable tooltip-box"
                    style={{
                      overflow: "visible",
                      position: "fixed",
                      top: "82px",
                      left: "16px",
                      width: "250px",
                      minHeight: "300px",
                      backgroundColor: "#000",
                      color: "#fff",
                      padding: "12px",
                      border: "2px solid rgba(120, 120, 236, 0.82)",
                      borderRadius: "6px",
                      fontSize: "12px",
                      whiteSpace: "normal",
                      zIndex: 2000
                    }}
                  >
                {lastHoveredCard &&
                    <>
                    <InspectorMeta card={lastHoveredCard} />
                    <InspectorEffects card={lastHoveredCard} format={formatCardEffect} />
                  </>
                    }
              </div>

              {!lastHoveredCard && <p className="inspector-empty">{t("Passa su una carta per esplorarla.")}</p>}
              </aside>
              <main className="pool-column">
            <div className="deck-toolbar-shell">
              <div className="deck-toolbar-row">
                <div className="deck-toolbar-left">
                  <ConfirmAction className="grid-clear-btn" title={t("Svuota pool e mazzo")} onConfirm={clearCardGrid}>{t('Svuota')}</ConfirmAction>
                </div>

                <div className="deck-toolbar-center">
                  <label className={`rarity-toggle rarity-reveal ${showRarities ? "active" : ""}`}>
                    <input
                            type="checkbox"
                            checked={showRarities}
                            onChange={(e) => {setShowRarities(e.target.checked);setChipFilter('');}}
                          />
                    <Icon kind="sparkles" /><span>{t("Mostra rarit\xE0")}</span>
                  </label>

                  <label className={`rarity-toggle rarity-sort ${sortByRarity ? "active" : ""}`}>
                    <input
                            type="checkbox"
                            checked={sortByRarity}
                            onChange={(e) => {setManualPool(false);setSortByRarity(e.target.checked);}}
                          />
                    <Icon kind="sort" /><span>{t("Ordina per rarit\xE0")}</span>
                  </label>
                </div>

                <div className="deck-toolbar-right">
                  <div className="banlist-select-wrap">
                    <CustomSelect
                            placeholder="BANLIST"
                            value={selectedBanlist}
                            onChange={setSelectedBanlist}
                            options={[
                            { value: "", label: "-" },
                            { value: "MODERN", label: "MODERN" },
                            { value: "GENESYS", label: "GENESYS" },
                            { value: "MASTER_DUEL", label: "MASTER DUEL" },
                            { value: "HAT", label: "HAT" },
                            { value: "TENGU", label: "TENGU" },
                            { value: "EDISON", label: "EDISON" },
                            { value: "GOAT", label: "GOAT" }]
                            }
                          />
                    {
                          <div style={{ visibility: selectedBanlist ? 'visible' : 'hidden' }} className="banlist-updated-at" title={!banlistData.effectiveDate&&!STATIC_BANLIST_DATES[selectedBanlist]?t('Data della copia locale'):selectedBanlist === 'GENESYS' ? t("Data di pubblicazione della revisione punti") : t("Data della banlist")}>
                        {displayedBanlistDate ?
                            formatBanlistDate(displayedBanlistDate) :
                            "—"}
                      </div>
                          }
                  </div>
                </div>
              </div>

              <div className="deck-filter-summary">
                <button className={`summary-pill summary-total ${!chipFilter ? 'active' : ''}`} onClick={() => {setManualPool(false);setChipFilter('');}}>{t("Totale")}<strong>{baseCards.length}</strong></button>
                {!showRarities ? ['monster', 'spell', 'trap'].map((type, i) => <button key={type} aria-pressed={chipFilter === type} className={`summary-pill summary-${type} ${chipFilter === type ? 'active' : ''}`} onClick={() => toggleChip(type)}>{[t("Mostri"), t("Magie"), t("Trappole")][i]} <strong>{baseCards.filter((c) => c.type?.toLowerCase().includes(type)).length}</strong></button>) : visibleRarityCounts.map(([rarity, count]) => <button key={rarity} aria-pressed={chipFilter === 'rarity:' + rarity} className={`summary-pill rarity-count-pill ${getRarityClassName(rarity)} ${chipFilter === 'rarity:' + rarity ? 'active' : ''}`} onClick={() => toggleChip('rarity:' + rarity)}><b>{getRarityShort(rarity)}</b> {term(rarity)} <strong>{count}</strong></button>)}
              </div>
            </div>

              {/* Colonna centrale: griglia carte */}
              <div className="pool-scroll" data-drop-zone="pool" ref={(el) => {scrollRef.current = { view: el };}}><div className="card-grid virtual-grid" data-next-uid={poolWindow.next} style={{ flex: 1, '--virtual-top': poolWindow.top + 'px', '--virtual-bottom': poolWindow.bottom + 'px' }}>
                {!sortedCards.length && <div className="pool-empty"><h2>{t("Il tuo mazzo prende forma qui.")}</h2><p>{t("Apri le bustine nella sezione PACKS")}</p><button onClick={() => setPage('packs')}>{t("Esplora pacchetti")}</button><p>{t("o importa le tue carte")}</p><button className="empty-import" onClick={() => document.querySelector('.action-import')?.click()}><Icon kind="import" />{t("Importa carte")}</button></div>}
                {poolWindow.items.map((card, windowIndex) => {
                        const index = poolWindow.start + windowIndex;
                        const foil=showRarities&&getRarityMeta(card.rarity).name;
                        const adaptive=Boolean(profiles[foil]);
                        const isCardInDeck =
                        selectedCardIds.has(card.uid);

                        return (
                          <div key={card.uid} data-card-uid={card.uid} className="noselect card-cell" onContextMenu={e => inspectCard(e, card)}>
                      <div
                              className={`card-rarity-wrap ${
                              !adaptive && showRarities && card.rarity ?
                              `rarity-frame ${getRarityClassName(card.rarity).replace("rarity-", "rarity-frame-")}` :
                              ""}`
                              }
                              style={{
                                zIndex: tooltipIndex === `main-${index}` ? 100 : 1
                              }}
                            >
                        <div className="card-art-layer" data-used={isCardInDeck || undefined} onPointerMove={(e) => {if(adaptive||document.documentElement.dataset.graphics!=='high')return;const r = e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--light-x', `${(e.clientX - r.left) / r.width * 100}%`);e.currentTarget.style.setProperty('--light-y', `${(e.clientY - r.top) / r.height * 100}%`);}}>
                          {!adaptive && showRarities && getRarityOrderValue(card.rarity) >= 6 && <div className="foil-spotlight" />}
                          <LocalizedImage foil={foil} card={




                                card} className="card-hover noselect" src={card.image} loading="eager" decoding="async" alt={cardText(card)}
                                onClick={() => addOrRemoveCard(card)}
                                onMouseEnter={() => {
                                  setTooltipIndex(`main-${index}`);
                                  setLastHoveredCard(card);
                                }}
                                onMouseLeave={() => setTooltipIndex(null)}
                                style={{
                                  width: "130px",
                                  height: "190px",
                                  border:
                                  !adaptive && showRarities && card.rarity ?
                                  getRarityStyle(card.rarity).border :
                                  "1px solid #444",
                                  boxShadow:
                                  !adaptive && showRarities && card.rarity ?
                                  getRarityStyle(card.rarity).boxShadow :
                                  "none",
                                  backgroundColor: isCardInDeck ?
                                  "#333" :
                                  "#1e1e1e",
                                  objectFit: "contain",
                                  cursor: "pointer",
                                  borderRadius: "4px"
                                }}
                                />

                          {renderBanlistBadge(card)}

                          {!adaptive && showRarities &&
                                card.rarity &&
                                getRarityMeta(card.rarity).name !== "Common" &&
                                <div
                                  className={`rarity-art ${getRarityClassName(card.rarity).replace("rarity-", "rarity-art-")}`}
                                />
                                }

                          {!adaptive && showRarities &&
                                getRarityMeta(card.rarity).name === "Quarter Century Secret Rare" &&
                                <div className="rarity-full-card-qcr" />
                                }
                        </div>

                        {showRarities && card.rarity &&
                              <div
                                className={`rarity-badge ${getRarityClassName(card.rarity).replace("rarity-", "rarity-badge-")}`}
                                title={term(getRarityMeta(card.rarity).name)}
                              >
                            {getRarityShort(card.rarity)}
                          </div>
                              }
                      </div>
                    </div>);

                      })}
              </div>

              </div></main>
              <DeckEditor onInspect={inspectCard} foilFor={card=>showRarities&&getRarityMeta(card.rarity).name} deck={deck} extraDeck={extraDeck} onRemove={addOrRemoveCard} onHover={setLastHoveredCard} onSort={sortDeck} onClear={clearDeckBox} badge={renderBanlistBadge} fallback={deckThumbFallback} mainBounce={deckBounceKey} extraBounce={extraBounceKey} genesys={selectedBanlist === 'GENESYS' ? getGenesysTotal() : null} />

            </div>
          </div>
        </div>
        </section>
        {activeSection === 'main' && inspected && <Viewer card={inspected} close={() => setInspected(null)} />}
        <section className="app-section packs-section">
          <PackSimulator markets={markets} gallery={gallery} raritySearch={raritySearch}
            activePage={activeSection}
            setPage={setPage}
            packSearch={packSearch}
            setPackSearch={setPackSearch}
            deckToolbarProps={{
              handleYdkExport,
              handlePaste,
              handleYdkImport,
              deckPath,
              setDeckPath,
              deckName,
              setDeckName,
              showSaveNotification
            }}
            offlineDb={offlineDb}
            onOpenPacks={(cards) => {
              setManualPool(false);setSortOption("");setChipFilter("");
              setCardData((prev) => [...prev, ...cards]);
              setPage("main");
            }}
          />
        </section>
      </div>
    </div>);

}
export default App;
