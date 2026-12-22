import Opening from './opening/Opening';
import {planOpening,packageFor} from './opening/plan.mjs';
import {useFlights} from './opening/transfer';
import {printMotion} from './foil/Foil';
import PrintGrid from './PrintGrid';
import {printKey,copies} from './printings.mjs';
import {scope} from './markets.mjs';
import Gallery,{Viewer} from './Gallery.jsx';
import {finish,displayMeta,percent,prefetchGallery} from './gallery.mjs';
import { cardText,term,locale,useLanguage } from './i18n';
import LocalizedImage from './i18n/LocalizedImage';
import { t } from "./i18n";import { parseSettingsFile, parseProductPullRates, productProfile, isFixedProduct } from './packProfiles.mjs';
import { getRarityMeta, getRarityOrderValue, getRarityShort, getRarityClassName } from './packMetadata.mjs';
import { resolvePackModel, samplePack } from './packCollation.mjs';
import { packRarityRates } from './packRates.mjs';
import CustomSelect from "./CustomSelect";
import { createPortal } from "react-dom";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  getCardsForSetOffline,
  getLocalCardImage,
  getLocalProductImage,
  normalizeOfflineName } from
"./offlineYgoData";

const normalizeName = (name = "") => normalizeOfflineName(name);

const fetchTextFile = async (fileNameOrPath) => {
  const fileName = String(fileNameOrPath || "").split("/").filter(Boolean).pop();

  if (window.electronAPI?.readPackSettingFile && fileName) {
    const text = await window.electronAPI.readPackSettingFile(fileName);
    if (text) return text;
  }

  const normalizedPath = fileNameOrPath.startsWith("/") ?
  `${"."}${fileNameOrPath}` :
  `${"."}/packs_settings/${fileName}`;

  const res = await fetch(normalizedPath, { cache: "no-store" });
  if (!res.ok) throw new Error(`Unable to read ${normalizedPath} (${res.status})`);
  return res.text();
};

const parseFormatSettings = (text) => {
  const sections = parseSettingsFile(text, "FORMAT");
  const result = {};

  sections.forEach((item) => {
    if (!item.name) return;
    const name = item.name.trim();
    const defaultSelection = {};

    Object.entries(item).forEach(([key, value]) => {
      if (key.startsWith("defaultSelection.")) {
        const productName = key.replace("defaultSelection.", "").trim();
        const amount = Number(value);
        if (productName && Number.isFinite(amount) && amount > 0) defaultSelection[productName] = amount;
      }
    });

    result[name] = {
      name,
      description: item.description || "",
      defaultSelection,
      productNames: Object.keys(defaultSelection),
      normalizedProductNames: new Set(Object.keys(defaultSelection).map(normalizeName))
    };
  });

  return result;
};

const getCardRarity = (card, setName) => {
  if (card.pulledRarity) return displayMeta(card.pulledRarity).name;
  const wanted = normalizeName(setName);
  const setInfo = card.card_sets?.find((s) => normalizeName(s.set_name) === wanted);
  return getRarityMeta(setInfo?.set_rarity).name;
};

const openFixedProduct=(cards,setName)=>buildPoolByRarity(cards,setName).flatMap(([rarity,list])=>
 list.flatMap(card=>Array(copies(card)).fill({...card,pulledRarity:rarity})));

const convertPulledCard = (card) => ({
  uid: `${card.id}-${Math.random()}`,
  id: card.id,
  name: card.name,
  effect: card.desc,
  image: getLocalCardImage(card),
  count: 1,
  race: card.race,
  attribute: card.attribute,
  type: card.type,
  atk: card.atk,
  def: card.def,
  level: card.level,
  linkval: card.linkval, linkmarkers: card.linkmarkers, scale: card.scale, pend_desc: card.pend_desc, monster_desc: card.monster_desc,
  artId:card.artId,artRef:card.artRef,card_images:card.card_images,
  pulledSetCode:card.pulledSetCode,printFinish:card.printFinish,rarity:displayMeta(card.printFinish||card.pulledRarity).name
});

const buildPoolByRarity = (cards, setName) => {
  const grouped = {};
  const seen = new Set();

  cards.forEach((card) => {
    const rarity = getCardRarity(card,setName);
    const key = printKey(card);
    if (seen.has(key)) return;
    seen.add(key);
    if (!grouped[rarity]) grouped[rarity] = [];
    grouped[rarity].push(card.printFinish||!card.pulledRarity?card:{...card,printFinish:card.pulledRarity});
  });
  return Object.entries(grouped);
};

const imageForInfo=(card,open,hover,fixed)=><span className="print-wrap" key={printKey(card)}>
 <LocalizedImage foil={finish(card)} card={card} className="pack-pool-thumb" src={getLocalCardImage(card)}
  alt={cardText(card)} loading="lazy" style={styles.poolThumb} onClick={()=>open(card)} onPointerEnter={e=>{hover(card);printMotion(e)}} onPointerMove={printMotion} onPointerLeave={printMotion}/>
 {fixed&&copies(card)>1&&<b>×{copies(card)}</b>}</span>;

const imageId=pack=>pack.cover?pack.cover+'.webp':pack.set_code+'.jpg';

// A quantity change must not rebuild thousands of unrelated product tiles.
const ProductTile=React.memo(function ProductTile({pack,amount,available,tileRefs,changePackAmount,openInfoPopover,setFailedImages}){
 const image=getLocalProductImage(pack);
 return (
          <div ref={(el) => {if (el) tileRefs.current.set(pack.set_name, el);else tileRefs.current.delete(pack.set_name);}} data-date={pack.tcg_date} className="pack-product-tile" data-image-ready={!image||!available?"true":undefined} style={styles.productTile}
          onClick={(e) => {if(e.target.closest('button,input,.pack-pool-popover'))return;changePackAmount(pack.set_name, amount, amount + 1);}}
          onContextMenu={(e) => {if(e.target.closest('button,input,.pack-pool-popover'))return;e.preventDefault();changePackAmount(pack.set_name, amount, amount - 1);}}>
                  <button className="pack-info-btn" style={styles.infoButton} onClick={(e) => openInfoPopover(e, pack)}>i</button>
                   {(!image||!available)?<div className="missing-cover opening-cover">{pack.format||'TCG'}<small>{pack.set_code?.length<12?pack.set_code:'VEYLPACK'}</small></div>:<img className="pack-product-image"  onLoad={(e) => {e.currentTarget.parentElement.dataset.imageReady = "true";}} src={image} alt={pack.set_name} loading="lazy" decoding="async" style={styles.packImage} onError={() => setFailedImages(prev=>prev.has(pack.set_code)?prev:new Set([...prev,pack.set_code]))} />}
                  <div className="pack-caption" style={styles.packCaption}>{pack.set_name}</div>
                  <div className="pack-counter" style={styles.counter}>
                    <button style={styles.counterButton} onClick={() => changePackAmount(pack.set_name, amount, amount - 1)}>-</button>
                    <input className="pack-counter-input" type="number" min="0" value={amount} onChange={(e) => changePackAmount(pack.set_name, amount, Number(e.target.value || 0))} />
                    <button style={styles.counterButton} onClick={() => changePackAmount(pack.set_name, amount, amount + 1)}>+</button>
                  </div>


                </div>
 );
});

export default function PackSimulator({
  onOpenPacks,
  setPage,
  activePage = "packs",
  gallery,raritySearch,packSearch = "",
  setPackSearch = () => {},
  offlineDb:fullDb = null,markets
}) {
  const [view,open]=useState(null);
  const [batch,present]=useState(null);
  const [packs, setPacks] = useState([]);
  const offlineDb=useMemo(()=>scope(fullDb,markets),[fullDb,markets]);
  const {revision}=useLanguage();
  const search=useMemo(()=>new WeakMap(),[offlineDb,revision]);
  const [available,setAvailable]=useState(null);
  useEffect(()=>{
    let active=true,timer;
    async function check(){
      const images=await window.electronAPI?.productImages?.();
      if(active&&images)setAvailable(new Set(images));
    }
    function rescan(){
      if(timer)return;
      timer=setTimeout(()=>{timer=null;check();setFailedImages(new Set());},1200);
    }
    check();
    const off=window.electronAPI?.onCacheStatus?.(s=>{if(s.productAvailable||s.coverReady)rescan();});
    return ()=>{active=false;clearTimeout(timer);off?.()};
  },[offlineDb]);
  const [failedImages, setFailedImages] = useState(new Set());
  useEffect(() => window.electronAPI?.onCacheStatus((status) => {if (status.productAvailable) {
      setFailedImages((prev) => {if (!prev.has(status.productAvailable)) return prev;const next = new Set(prev);next.delete(status.productAvailable);return next;});
    }}), []);
  const [selected, setSelected] = useState({});
  const [filterFormat, setFilterFormat] = useState("");
  const [yearOrder, setYearOrder] = useState("desc");
  const [collapsedYears, setCollapsedYears] = useState({});
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [productProfiles, setProductProfiles] = useState({});
  const [formats, setFormats] = useState({});
  const [infoPack, setInfoPack] = useState(null);
  const [hoveredPrint, setHoveredPoolCard] = useState(null);
  const [lastSelection, setLastSelection] = useState({});
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [isScrolling, setIsScrolling] = useState(false);

  const infoRef = useRef(null);
  const infoTrigger = useRef(null);
  React.useLayoutEffect(()=>{
    if(infoPack?.nested)infoRef.current?.querySelector('button')?.focus({preventScroll:true});
    else if(!infoPack&&infoTrigger.current){
      const {button,article,offset}=infoTrigger.current;
      button.focus({preventScroll:true});
      // Restoring focus after inert can move a virtualized checklist.
      if(article?.isConnected)article.scrollTop=offset;
      infoTrigger.current=null;
    }
  },[infoPack]);
  const scrollTimerRef = useRef(null);
  const cardCacheRef = useRef({});

  const formatList = useMemo(() => Object.values(formats), [formats]);
  const selectedFormat = filterFormat ? formats[filterFormat] : null;

  useEffect(() => {
    let active = true;
    const loadTxtSettings = async () => {
      try {
        const [productText, formatText] = await Promise.all([
        fetchTextFile("/packs_settings/product_pull_rates.txt"),
        fetchTextFile("/packs_settings/format_pack_settings.txt")]
        );
        if (!active) return;
        setProductProfiles(parseProductPullRates(productText));
        setFormats(parseFormatSettings(formatText));
      } catch (err) {
        console.error("Errore caricamento file packs_settings:", err);
        if (active) {
          setProductProfiles({});
          setFormats({});
        }
      }
    };
    loadTxtSettings();
    return () => {active = false;};
  }, []);

  useEffect(() => {
    const sourceProducts = offlineDb?.products || [];
    cardCacheRef.current = {};
    const validPacks=[...sourceProducts].sort((a,b)=>(a.tcg_date||'').localeCompare(b.tcg_date||''));
    setInfoPack(null);setHoveredPoolCard(null);open(null);
    setPacks(validPacks);
  }, [offlineDb]);


  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if(e.target.closest?.(".rg-view"))return;
      if (infoRef.current && !infoRef.current.contains(e.target) && !e.target.closest?.(".pack-info-btn")) {
        setInfoPack(null);
        setHoveredPoolCard(null);
      }
    };
    const escape = (e) => {if (e.key === "Escape") setInfoPack(null);};
    document.addEventListener("keydown", escape);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {document.removeEventListener("mousedown", handleClickOutside);document.removeEventListener("keydown", escape);};
  }, []);

  function keywords(pack){
    if(!search.has(pack)){
      const labels=getCardsForSetOffline(offlineDb,pack.set_name).map(c=>[c.name,cardText(c),c.pulledSetCode].join('\n'));
      search.set(pack,[pack.set_name,...labels].join('\n').toLowerCase());
    }
    return search.get(pack);
  }
  useEffect(()=>{
    if(!offlineDb||!packs.length||gallery||activePage!=='packs')return;
    let cursor=0,handle,cancel;
    const work=deadline=>{
      const end=performance.now()+4;
      while(cursor<packs.length&&deadline.timeRemaining()>1&&performance.now()<end)keywords(packs[cursor++]);
      if(cursor<packs.length)handle=requestIdleCallback(work);
      else cancel=prefetchGallery(offlineDb,productProfiles,buildPoolByRarity);
    };
    handle=requestIdleCallback(work);
    return ()=>{cancelIdleCallback(handle);cancel?.()};
  },[activePage,packs,offlineDb,search,productProfiles,gallery]);

  // Missing packaging never disables a catalog entry with actual prints.
  const visiblePacks=window.electronAPI?.productImages&&!available?[]:packs;
  const repeatSelection=repeatOnly?lastSelection:null;
  const filteredPacks = useMemo(() => {
    const query = packSearch.trim().toLowerCase();
    return visiblePacks.filter((pack) => {
      
      
      if (repeatSelection) return Number(repeatSelection[pack.set_name] || 0) > 0;
      const matchesSearch=!query||keywords(pack).includes(query);
      if (!matchesSearch) return false;
      if (!selectedFormat) return true;
      return selectedFormat.normalizedProductNames.has(normalizeName(pack.set_name));
    });
  }, [visiblePacks, packSearch, selectedFormat, repeatSelection, offlineDb, search]);

  const grouped = useMemo(() => {
    return [...filteredPacks].sort((a, b) => (yearOrder === "asc" ? 1 : -1) * (a.tcg_date||'').localeCompare(b.tcg_date||'') || a.set_name.localeCompare(b.set_name)).reduce((acc, pack) => {
      const year = new Date(pack.tcg_date||'').getUTCFullYear()||'—';
      if (!acc[year]) acc[year] = [];
      acc[year].push(pack);
      return acc;
    }, {});
  }, [filteredPacks, yearOrder]);

  const years = useMemo(() => Object.keys(grouped).sort((a, b) => a==="—"?1:b==="—"?-1:yearOrder === "desc" ? b - a : a - b), [grouped, yearOrder]);

  const handleFormatChange = (value) => {
    setRepeatOnly(false);
    setFilterFormat(value);
    if (!value) return setSelected({});
    const format = formats[value];
    if (!format) return;
    setSelected({ ...format.defaultSelection });
  };

  const tileRefs = useRef(new Map());
  const changePackAmount = React.useCallback((setName,before,amount) => {
    const after = Number.isFinite(amount) ? Math.min(10000, Math.max(0, Math.floor(amount))) : 0;
    if (before !== after) tileRefs.current.get(setName)?.animate([{ transform: 'scale(1)', filter: 'brightness(1)' }, { transform: after > before ? 'translateY(-3px) scale(1.025)' : 'scale(.975)', filter: after > before ? 'brightness(1.3)' : 'brightness(.8)' }, { transform: 'scale(1)', filter: 'brightness(1)' }], { duration: 260, easing: 'ease-out' });
    setSelected((prev) => ({ ...prev, [setName]: Number.isFinite(amount) ? Math.min(10000, Math.max(0, Math.floor(amount))) : 0 }));
  },[]);

  const increaseVisiblePacks = () => {
    setRepeatOnly(false);
    setSelected((prev) => {
      const updated = { ...prev };
      filteredPacks.forEach((pack) => {updated[pack.set_name] = (updated[pack.set_name] || 0) + 1;});
      return updated;
    });
  };

  const decreaseVisiblePacks = () => {
    setRepeatOnly(false);
    setSelected((prev) => {
      const updated = { ...prev };
      filteredPacks.forEach((pack) => {updated[pack.set_name] = Math.max(0, (updated[pack.set_name] || 0) - 1);});
      return updated;
    });
  };

  const resetSelectedPacks = () => {
    setRepeatOnly(false);
    setSelected({});
  };

  const replayLastSelection = () => {
    if (!Object.keys(lastSelection).length) return;
    setSelected({ ...lastSelection });
    setRepeatOnly(true);
    setFilterFormat("");
    setCollapsedYears({});
  };

  const toggleYear = (year) => setCollapsedYears((prev) => ({ ...prev, [year]: !prev[year] }));
  const collapseAllYears = () => setCollapsedYears(Object.fromEntries(years.map((y) => [y, true])));
  const expandAllYears = () => setCollapsedYears(Object.fromEntries(years.map((y) => [y, false])));

  const openInfoPopover = React.useCallback((event, pack) => {
    event.preventDefault();
    event.stopPropagation();

    const nested=!!event.currentTarget.closest('.rg-catalog');
    if(nested){
      const button=event.currentTarget,article=button.closest('article');
      infoTrigger.current={button,article,offset:article?.scrollTop};
    }
    const tile = event.currentTarget.closest?.(".pack-product-tile");
    const tileRect = tile?.getBoundingClientRect?.();
    const popoverWidth = 446;
    const gap = 16;
    const hasRightSpace = tileRect ? tileRect.right + gap + popoverWidth <= window.innerWidth - 12 : true;
    const hasLeftSpace = tileRect ? tileRect.left - gap - popoverWidth >= 12 : false;
    const popoverSide = hasRightSpace || !hasLeftSpace ? "right" : "left";

    setHoveredPoolCard(null);
    searchInfo('');
    setInfoPack((prev) =>
    prev?.set_name === pack.set_name ?
    null :
    { ...pack, popoverSide, nested }
    );
  },[]);

  const getCardsForSet = async (setName) => {
    const key = normalizeName(setName);
    if (cardCacheRef.current[key]) return cardCacheRef.current[key];
    const cards = getCardsForSetOffline(offlineDb, setName);
    cardCacheRef.current[key] = cards;
    return cards;
  };

  const openPacks = async () => {
    if (loading||batch) return;
    const chosenPacks = eligible;
    if (!chosenPacks.length||gallery) return;
    if (!offlineDb?.cards?.length || !offlineDb?.products?.length) return alert("Database offline mancante. Apri Impostazioni > Update prima di aprire pacchetti.");

    setLastSelection(Object.fromEntries(chosenPacks));
    setLoading(true);
    setProgress(0);

    const allCards=[],records=[];
    let yielded=performance.now();
    let completed = 0;
    const total = chosenPacks.reduce((sum, [, amount]) => sum + amount, 0);

    const products=new Map(packs.map(p=>[normalizeName(p.set_name),p]));
    for (const [setName, amount] of chosenPacks) {
      try {
        const packInfo = products.get(normalizeName(setName));
        const realSetName = packInfo?.set_name || setName;
        const cards = await getCardsForSet(realSetName);
        const profile = productProfile(packInfo,productProfiles);
        const fixedProduct = isFixedProduct(profile, realSetName);
        const fixed=fixedProduct&&openFixedProduct(cards,realSetName);
        const groups=!fixed&&buildPoolByRarity(cards,realSetName);
        const model=!fixed&&resolvePackModel(groups,profile,realSetName);
        const thumb=tileRefs.current.get(realSetName)?.querySelector('img.pack-product-image');
        const art=packInfo.packArt&&available?.has(packInfo.packArt+'.webp')?'ygo-data://covers/'+packInfo.packArt+'.webp':null;
        const spec=packageFor(packInfo,profile,thumb?.naturalWidth/thumb?.naturalHeight);
        const cover=available?.has(imageId(packInfo))?getLocalProductImage(packInfo):null;
        const row={product:packInfo,spec,cover,art,ends:[],first:allCards.length};
        records.push(row);
        for (let i = 0; i < amount; i += 1) {
          const openedCards=fixed||samplePack(groups,model);
          allCards.push(...openedCards.map(convertPulledCard));
          if(openedCards.length)row.ends.push(allCards.length);
          completed++;
          if (performance.now()-yielded>=7 && completed<total) {
            setProgress(Math.round(completed / total * 100));
            await new Promise((resolve) => setTimeout(resolve, 0));
            yielded=performance.now();
          }
        }
      } catch (err) {
        console.warn("Errore apertura pacchetto:", setName, err);
      }
    }

    setLoading(false);
    if(!allCards.length)return;
    const plan=planOpening(records);
    // Commit once, before playback. Skipping and reviewing never resample.
    setSelected({});
    setRepeatOnly(false);
    onOpenPacks(allCards);
    present({cards:allCards,plan});
  };

  const allowed=useMemo(()=>new Set(visiblePacks.map(p=>normalizeName(p.set_name))),[visiblePacks]);
  const eligible=Object.entries(selected).filter(([name,n])=>n>0&&allowed.has(normalizeName(name)));
  const totalSelected=eligible.reduce((a,[,n])=>a+n,0);

  const openButton=useFlights(selected,tileRefs,totalSelected,activePage==='packs'&&!gallery&&!batch&&!loading);
  const handlePageScroll = () => {
    setIsScrolling(true);
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => setIsScrolling(false), 1100);
  };

  const yearGrid=useMemo(()=>years.map((year) =>
      <div key={year} className="packs-year-section" style={styles.yearSection}>
          <div role="button" tabIndex={0} aria-expanded={!collapsedYears[year]} onKeyDown={(e) => {if (e.key === "Enter" || e.key === " ") {e.preventDefault();toggleYear(year);}}} className="packs-year-header" style={styles.yearHeader} onClick={() => toggleYear(year)}>
            <h2>{year==='—'?t('Data non disponibile'):year}</h2><svg className={`disclosure-arrow ${collapsedYears[year] ? "closed" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
          </div>

          {!collapsedYears[year] &&
        <div className="packs-grid" style={styles.grid}>
              {grouped[year].map((pack) =>
          <ProductTile key={pack.set_name} pack={pack} amount={selected[pack.set_name]||0} revision={revision}
           tileRefs={tileRefs} available={!failedImages.has(pack.set_code)&&(!window.electronAPI?.productImages||available?.has(imageId(pack)))}
           changePackAmount={changePackAmount} openInfoPopover={openInfoPopover} setFailedImages={setFailedImages}/>
          )}
            </div>
        }
        </div>
      ),[years,grouped,collapsedYears,selected,failedImages,available,revision,changePackAmount,openInfoPopover]);
  const [infoSearch,searchInfo]=useState('');
  const q=infoSearch.trim().toLocaleLowerCase(locale());
  const {allGroups,fixed,infoRates}=useMemo(()=>{
  const infoCards = infoPack ? getCardsForSetOffline(offlineDb, infoPack.set_name) : [];
  const poolByRarity = Object.entries(Object.groupBy(infoCards,c=>displayMeta(c.pulledRarity).name)).sort(([a],[b])=>displayMeta(b).order-displayMeta(a).order||a.localeCompare(b));

  const infoProfile=infoPack?productProfile(infoPack,productProfiles):{};
  const groups=infoPack?buildPoolByRarity(infoCards,infoPack.set_name):[];
  const fixed=infoPack&&isFixedProduct(infoProfile,infoPack.set_name);
  const infoRates=infoPack?packRarityRates(groups,infoProfile,fixed,infoPack.set_name):{};
  return {allGroups:poolByRarity,fixed,infoRates};
  },[infoPack,offlineDb,productProfiles]);
  const poolByRarity=useMemo(()=>!q?allGroups:allGroups.map(([r,list])=>[r,list.filter(c=>
   [c.name,cardText(c),c.pulledSetCode,c.regionalCodes,c.id].join(' ').toLocaleLowerCase(locale()).includes(q)
  )]).filter(([,list])=>list.length),[allGroups,q,revision]);
  const hoveredPoolCard=hoveredPrint||poolByRarity[0]?.[1][0];
  const renderPrint=React.useCallback(card=>imageForInfo(card,open,setHoveredPoolCard,fixed),[fixed,revision]);


  return (
    <>
    {batch&&<Opening batch={batch} close={deck=>{present(null);if(deck)setPage?.('main');}}/>}
    {view&&<Viewer card={view} close={()=>open(null)}/>}
    {gallery&&<Gallery productInfo={openInfoPopover} nested={infoPack?.nested?()=>setInfoPack(null):null} db={offlineDb} profiles={productProfiles} buildPool={buildPoolByRarity} query={raritySearch} open={open} view={view}/>}
    <div inert={gallery?true:undefined} aria-hidden={gallery} className={`pack-simulator-page ${isScrolling ? "is-scrolling" : ""}`} style={styles.page} onScroll={handlePageScroll}>
      {loading && progress>0 && createPortal(
        <div className="packs-loading-overlay" style={styles.loadingOverlay}>
          <div style={styles.loaderBox}>
            <div style={styles.loaderCircle}>{progress}%</div>
            <h2>{t("Sbustamento in corso...")}</h2>
            <div style={styles.progressBar}><div style={{ ...styles.progressFill, width: `${progress}%` }} /></div>
          </div>
        </div>, document.body
      )}

      <div className="packs-controls" style={styles.controls}>
        <div className="packs-actions-left" style={styles.actionsLeft}>
          <CustomSelect value={filterFormat} onChange={handleFormatChange} placeholder={t("Tutti i prodotti")} options={[{ value: '', label: t("Tutti i prodotti") }, ...formatList.map((format) => ({ value: format.name, label: format.name }))]} />
          <button className="packs-btn" style={styles.button} onClick={() => setYearOrder((prev) => prev === "desc" ? "asc" : "desc")}>{yearOrder === "desc" ? t("Recenti \u2192 Vecchi") : t("Vecchi \u2192 Recenti")}</button>
          <button className="packs-expand-toggle" role="switch" aria-checked={years.every((y) => !collapsedYears[y])} aria-label={t("Espandi tutti gli anni")} onClick={() => years.every((y) => !collapsedYears[y]) ? collapseAllYears() : expandAllYears()}><span className="packs-expand-track"><span /></span><span>{years.every((y) => !collapsedYears[y]) ? t("Comprimi tutto") : t("Espandi tutto")}</span></button>
          <div className="packs-paired packs-quantities" role="group" aria-label={t("Quantit\xE0 prodotti visibili")}><button aria-label={t("Riduci quantit\xE0 visibili")} title={t("\u22121 a tutti i prodotti visibili")} onClick={decreaseVisiblePacks}>−</button><span>{t("Visibili")}</span><button aria-label={t("Aumenta quantit\xE0 visibili")} title={t("+1 a tutti i prodotti visibili")} onClick={increaseVisiblePacks}>+</button></div>
          <button className="packs-btn packs-reset" style={styles.button} onClick={resetSelectedPacks}>{t("Azzera")}</button>
        </div>
        <div className="packs-actions-right" style={styles.actionsRight}>
          <button className="packs-open-btn" style={styles.openButton} onClick={replayLastSelection} disabled={!Object.keys(lastSelection).length}>{t("Ripeti Apertura")}</button>
          <button ref={openButton} className={`packs-open-btn pack-collect ${totalSelected>0?'is-ready':''}`} style={styles.openButton}
            disabled={!totalSelected||loading||!!batch} onClick={openPacks} aria-label={t('Apri')+' · '+totalSelected}>
            {t('Apri')}{totalSelected>0&&<b className="open-count" aria-live="polite" style={{'--digits':String(totalSelected).length}}>{totalSelected}</b>}
          </button>
        </div>
      </div>

      {!packs.length && <p style={styles.formatDescription}>{t("Nessun prodotto offline caricato. Esegui Update database offline.")}</p>}


      {yearGrid}
      {infoPack?.nested&&createPortal(<div className="rg-product-shade" aria-hidden="true"/>,document.body)}
                  {infoPack && createPortal(
              <div ref={infoRef} role="dialog" aria-label={infoPack.set_name} className={'pack-pool-popover'+(infoPack.nested?' rg-nested':'')} style={styles.poolPopover}>
                      <div style={styles.poolHeader}>
                        <strong title={Object.keys(infoPack.references||{}).join(" · ")} className="pack-pool-product-title">{infoPack.set_name} <time>{Number.isFinite(Date.parse(infoPack.tcg_date))?new Date(infoPack.tcg_date).toLocaleDateString(locale(),{timeZone:'UTC'})+(infoPack.dateRegion?' · '+infoPack.dateRegion.toUpperCase():''):t('Data non disponibile')}</time> {infoPack.coverage}</strong>
                        <input data-search="" value={infoSearch} placeholder={t("Cerca carte...")} onChange={e=>{searchInfo(e.target.value);setHoveredPoolCard(null)}}/>
                        <button className="pack-pool-close panel-close" onClick={() => setInfoPack(null)} aria-label={t("Chiudi info prodotto")}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
                      </div>
                      <div className="pool-body" style={styles.poolBody}>
                        <div className="pool-list" key={q} style={styles.poolList}>
                          {poolByRarity.length === 0 && <div style={styles.poolEmpty}>{t("Nessuna carta trovata per questo prodotto.")}</div>}
                          {poolByRarity.map(([rarity, cards]) =>
                    <div key={rarity} className={`pack-rarity-block ${getRarityClassName(rarity)}`} style={styles.rarityBlock}>
                              <div className="pack-rarity-title" style={styles.rarityTitle}><span><b>{displayMeta(rarity).short}</b> {term(rarity)}</span> <span className="pack-rarity-metrics"><strong>{fixed?cards.reduce((n,c)=>n+copies(c),0):cards.length} {t(cards.length===1&&(!fixed||copies(cards[0])===1)?"carta":"carte")}</strong><b className="pack-pull-rate">{percent(infoRates[rarity].pull,locale())}</b></span></div>
                              <PrintGrid className="pool-thumbs" cards={cards} render={renderPrint}/>
                            </div>
                    )}
                        </div>
                        <div className="pool-preview" style={styles.poolPreview}>
                          {hoveredPoolCard ?
                    <>
                              <LocalizedImage foil={finish(hoveredPoolCard)} card={hoveredPoolCard} src={getLocalCardImage(hoveredPoolCard)} alt={cardText(hoveredPoolCard)} onClick={()=>open(hoveredPoolCard)} style={styles.poolPreviewImage} />
                              <strong title={cardText(hoveredPoolCard)}>{cardText(hoveredPoolCard)}</strong>
                            </> :
                    <span>{t("Passa su una carta")}</span>}
                        </div>
                      </div>
                    </div>, document.body
            )}
    </div></>);

}

const styles = {
  page: {
    position: "relative",
    minHeight: "100vh",
    width: "100%",
    overflowY: "auto",
    overflowX: "hidden",
    background: "radial-gradient(circle at top, #25295c 0%, #121212 45%, #080808 100%)",
    color: "#fff",
    padding: "86px 28px 28px",
    boxSizing: "border-box"
  },
  controls: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "14px",
    background: "rgba(30, 30, 30, 0.96)",
    border: "1px solid rgba(255,255,255,0.12)",
    borderRadius: "0 0 18px 18px",
    padding: "12px 14px",
    margin: "-2px 0 18px",
    position: "sticky",
    top: 76,
    zIndex: 50,
    backdropFilter: "blur(14px)",
    boxShadow: "0 8px 24px rgba(0,0,0,0.38)"
  },
  actionsLeft: { display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center", minWidth: 0 },
  actionsRight: { display: "flex", gap: "10px", alignItems: "center", justifyContent: "flex-end", marginLeft: "auto", flexShrink: 0 },
  repeatPreview: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px",
    alignItems: "center",
    marginBottom: "14px",
    padding: "12px 14px",
    borderRadius: "16px",
    background: "rgba(255,255,255,0.08)",
    border: "1px solid rgba(255,255,255,0.14)",
    boxShadow: "0 10px 26px rgba(0,0,0,0.24)"
  },
  repeatProductChip: {
    display: "inline-flex",
    alignItems: "center",
    gap: "8px",
    maxWidth: "260px",
    padding: "6px 10px",
    borderRadius: "999px",
    background: "rgba(0,0,0,0.28)",
    border: "1px solid rgba(255,255,255,0.14)",
    color: "#f7f7f7",
    fontSize: "12px",
    overflow: "hidden"
  },
  repeatProductImage: {
    width: "28px",
    height: "34px",
    objectFit: "contain",
    flexShrink: 0
  },
  formatDescription: { color: "#cfd2ff", background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "12px", padding: "10px 14px", margin: "0 0 22px" },
  select: { background: "#181818", color: "#fff", border: "1px solid #555", borderRadius: "999px", padding: "9px 14px" },
  button: { background: "#222", color: "#fff", border: "1px solid #555", borderRadius: "999px", padding: "9px 13px", cursor: "pointer" },
  openButton: { background: "linear-gradient(135deg, #4d6dff, #8e4dff)", color: "#fff", border: "none", borderRadius: "999px", padding: "9px 16px", fontWeight: "bold", cursor: "pointer" },
  yearSection: { marginBottom: "26px" },
  yearHeader: { display: "flex", justifyContent: "space-between", alignItems: "center", background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.12)", borderRadius: "14px", padding: "10px 16px", cursor: "pointer", marginBottom: "16px" },
  grid: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: "22px", overflow: "visible" },
  productTile: { position: "relative", textAlign: "center", minHeight: "210px", overflow: "visible", borderRadius: "18px", padding: "8px", transition: "transform 0.18s ease, filter 0.18s ease" },
  infoButton: { position: "absolute", top: "4px", right: "12px", zIndex: 4, width: "26px", height: "26px", borderRadius: "50%", border: "1px solid rgba(255,255,255,0.9)", background: "linear-gradient(135deg, rgba(40,60,140,0.95), rgba(120,75,220,0.95))", color: "#fff", fontWeight: 900, cursor: "pointer", boxShadow: "0 8px 18px rgba(0,0,0,0.45)" },
  packImage: { width: "130px", height: "150px", objectFit: "contain", filter: "drop-shadow(0 10px 16px rgba(0,0,0,0.6))", transition: "transform 0.18s ease, filter 0.18s ease" },
  packCaption: { minHeight: "34px", fontSize: "12px", color: "#ddd", marginTop: "4px" },
  counter: { display: "flex", justifyContent: "center", alignItems: "center", gap: "8px", marginTop: "8px" },
  counterButton: { width: "28px", height: "28px", borderRadius: "999px", border: "1px solid #555", background: "#252525", color: "#fff", fontSize: "16px", cursor: "pointer" },
  poolPopover: { position: "absolute", left: "calc(100% - 8px)", top: 0, width: "390px", maxHeight: "500px", background: "rgba(14,14,18,0.98)", border: "1px solid rgba(255,255,255,0.18)", borderRadius: "18px", boxShadow: "0 18px 50px rgba(0,0,0,0.6)", padding: "12px", zIndex: 500000, textAlign: "left" },
  poolHeader: { display: "flex", justifyContent: "space-between", gap: "12px", alignItems: "center", marginBottom: "10px" },
  poolClose: { border: "none", background: "#fff", color: "#111", borderRadius: "50%", width: "24px", height: "24px", cursor: "pointer", fontWeight: 900 },
  poolBody: { display: "grid", gridTemplateColumns: "1fr 118px", gap: "10px" },
  poolList: { maxHeight: "470px", overflowY: "auto", paddingRight: "6px" },
  rarityBlock: { marginBottom: "12px" },
  rarityTitle: { display: "flex", justifyContent: "space-between", fontSize: "12px", fontWeight: 800, color: "#fff", borderBottom: "1px solid rgba(255,255,255,0.12)", paddingBottom: "4px", marginBottom: "6px" },
  poolCardsGrid: { display: "grid", gridTemplateColumns: "repeat(6, 30px)", gap: "4px" },
  poolThumb: { width: "30px", height: "44px", objectFit: "cover", borderRadius: "3px", cursor: "pointer", border: "1px solid rgba(255,255,255,0.14)", transition: "transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease, filter 0.16s ease" },
  poolPreview: { position: "sticky", top: 0, alignSelf: "start", minHeight: "170px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "8px", color: "#aaa", fontSize: "11px", textAlign: "center", background: "rgba(255,255,255,0.04)", borderRadius: "12px", padding: "8px" },
  poolPreviewImage: { width: "92px", height: "134px", objectFit: "cover", borderRadius: "4px" },
  poolEmpty: { color: "#aaa", fontSize: "12px" },
  loadingOverlay: { position: "fixed", inset: 0, background: "rgba(0,0,0,0.82)", display: "flex", justifyContent: "center", alignItems: "center", zIndex: 99999 },
  loaderBox: { width: "320px", background: "#181818", border: "1px solid #444", borderRadius: "20px", padding: "28px", textAlign: "center", boxShadow: "0 0 40px rgba(77,109,255,0.35)" },
  loaderCircle: { width: "100px", height: "100px", borderRadius: "50%", border: "8px solid #4d6dff", margin: "0 auto 18px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "24px", fontWeight: "bold" },
  progressBar: { height: "10px", background: "#333", borderRadius: "99px", overflow: "hidden" },
  progressFill: { height: "100%", background: "linear-gradient(90deg, #4d6dff, #8e4dff)", transition: "width 0.25s ease" }
};
