import {normalizeMonsterType} from './cardFilters.mjs';
import { t } from "./i18n";import LinkFilter from './LinkFilter';
import SaveDropdown from './SaveDropdown';
import { Icon } from "./DeckUI";
import { NumberFilter } from "./Appearance";
import { useEffect, useRef } from "react";
import SettingsDropdown from "./SettingsDropdown";
import ImportDropdown from "./ImportDropdown";
import { useState } from "react";
import CustomSelect from "./CustomSelect";
const TopNavbar = ({
  scrollRef,
  filters,
  setFilters,
  sortOption,
  setSortOption,
  deckPath,
  setDeckPath,
  deckName,
  setDeckName,
  handleYdkExport,
  handlePaste,
  importContext,
  handleYdkImport,
  setImportMenuOpen,
  importMenuOpen,
  setSettingsOpen,
  settingsOpen,
  filtersOpen,
  setFiltersOpen,
  showSaveNotification,
  setPage,
  activePage = "main",
  markets,setMarkets,gallery,toggleGallery,packSearch = "",
  setPackSearch = () => {},
  onUpdateOfflineData,
  offlineUpdateStatus = "",
  isUpdatingOffline = false
}) => {
  const tabDrag = useRef(null),suppressTabClick = useRef(false);
  const clearTabStyles = (element) => {element?.closest('.unified-navbar')?.style.removeProperty('--deck-presence');element?.closest('.unified-navbar')?.classList.remove('nav-transition-drag');element?.classList.remove('tab-grabbing');element?.style.removeProperty('--tab-offset');element?.querySelectorAll('.app-tab').forEach((button) => button.style.removeProperty('--tab-ink'));const slider = document.querySelector('.section-slider');if (slider) {slider.style.removeProperty('transition');slider.style.removeProperty('transform');}};
  const tabDown = (e) => {suppressTabClick.current = false;if (e.button !== 0 || !e.target.closest('.app-tab.active')) return;const element = e.currentTarget;tabDrag.current = { x: e.clientX, active: false, page: activePage, progress: activePage === 'packs' ? 0 : 1, element, pointerId: e.pointerId };element.setPointerCapture(e.pointerId);};
  const tabMove = (e) => {const d = tabDrag.current;if (!d || e.pointerId !== d.pointerId) return;const delta = e.clientX - d.x;if (Math.abs(delta) > 5) d.active = true;if (!d.active) return;const element = d.element,slider = document.querySelector('.section-slider'),travel = element.clientWidth / 2;d.progress = Math.max(0, Math.min(1, (d.page === 'packs' ? 0 : 1) + delta / travel));element.classList.add('tab-grabbing');element.closest('.unified-navbar').style.setProperty('--deck-presence', String(d.progress));element.closest('.unified-navbar').classList.add('nav-transition-drag');element.style.setProperty('--tab-offset', `${d.progress * travel}px`);const left = element.getBoundingClientRect().left + 3 + d.progress * travel,right = left + travel - 3;for (const button of element.querySelectorAll('.app-tab')) {const r = button.getBoundingClientRect(),a = Math.max(0, Math.min(r.width, left - r.left)),b = Math.max(a, Math.min(r.width, right - r.left));button.style.setProperty('--tab-ink', `linear-gradient(90deg,#b6b3ce 0px,#b6b3ce ${a}px,#191333 ${a}px,#191333 ${b}px,#b6b3ce ${b}px)`);}slider.style.transition = 'none';slider.style.transform = `translateX(${-d.progress * slider.parentElement.clientWidth}px)`;};
  const tabUp = (e) => {const d = tabDrag.current;if (!d) return;if (d.active && e?.type === 'pointerup') d.progress = Math.max(0, Math.min(1, (d.page === 'packs' ? 0 : 1) + (e.clientX - d.x) / (d.element.clientWidth / 2)));tabDrag.current = null;suppressTabClick.current = d.active;setTimeout(() => {suppressTabClick.current = false;}, 0);clearTabStyles(d.element);if (d.element.hasPointerCapture(d.pointerId)) d.element.releasePointerCapture(d.pointerId);if (d.active) setPage(d.progress >= .5 ? 'main' : 'packs');};
  useEffect(() => {const cancel = () => tabUp();window.addEventListener('blur', cancel);return () => {window.removeEventListener('blur', cancel);if (tabDrag.current) clearTabStyles(tabDrag.current.element);tabDrag.current = null;};}, []);
  const [commandOpen, setCommandOpen] = useState(false);
  useEffect(() => {if (['Spell', 'Trap'].includes(filters.category) && ['atk', 'def', 'level'].includes(sortOption)) setSortOption('');}, [filters.category, sortOption]);
  const [compactFiltersOpen, setCompactFiltersOpen] = useState(false);
  const controlStyle = {
    backgroundColor: "#222",
    color: "#fff",
    border: "1px solid #555",
    borderRadius: "6px",
    padding: "6px 10px",
    fontSize: "14px",
    cursor: "pointer" // aggiunto
  };
  const updateFilters = (newFilters) => {
    setFilters(newFilters); // rimuovi lo scroll da qui
  };

  const [placeholderSEARCH, setPlaceholderSEARCH] =
  useState(t("Cerca carte..."));
  const [placeholderLVL, setPlaceholderLVL] = useState("LVL");
  const [placeholderATK, setPlaceholderATK] = useState("ATK");
  const [placeholderDEF, setPlaceholderDEF] = useState("DEF");
  const importWrapperRef = useRef(null);
  const settingsWrapperRef = useRef(null);
  const saveWrapperRef = useRef(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [pathGuided, setPathGuided] = useState(false);
  useEffect(() => {if (importMenuOpen) {setSaveOpen(false);setSettingsOpen(false);}}, [importMenuOpen]);
  useEffect(() => {
    const handleClickOutside = (e) => {
      const target = e.detail?.scrollTarget || e.target;
      if (e.type !== 'keydown' && !importWrapperRef.current?.contains(target) && !target.closest?.('.import-panel,.banlist-select-wrap,[role=listbox][aria-label="BANLIST"]')) setImportMenuOpen(false);
      if (!saveWrapperRef.current?.contains(target) && !target.closest?.('.save-panel')) setSaveOpen(false);
      if (e.type === 'keydown' && e.key === 'Escape') {setImportMenuOpen(false);setSettingsOpen(false);setSaveOpen(false);}
      if (e.type === 'keydown') return;
      if (!settingsWrapperRef.current?.contains(target) && !target.closest?.('.settings-panel')) setSettingsOpen(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("scrollbar-interaction", handleClickOutside);
    document.addEventListener("keydown", handleClickOutside);
    return () => {document.removeEventListener("mousedown", handleClickOutside);document.removeEventListener("scrollbar-interaction", handleClickOutside);document.removeEventListener("keydown", handleClickOutside);};
  }, []);

  return (
    <div
      className={`deck-top-navbar unified-navbar page-${activePage}`}
      style={{
        position: "sticky",
        top: 0,
        left: 0,
        width: "100%",
        boxSizing: "border-box",
        zIndex: 9000,
        display: "grid",
        gridTemplateColumns: "max-content minmax(0, 1fr) max-content",
        alignItems: "center",
        gap: "14px",
        backgroundColor: "#1e1e1e",
        padding: "10px 14px",
        borderBottom: "1px solid #333",
        borderRadius: "0 0 16px 16px",
        boxShadow: "0 2px 6px rgba(0, 0, 0, 0.5)"
      }}
    >
      {/* SINISTRA: tab cambio sezione */}
      <div className="market-bar" inert={activePage!=='packs'?'':undefined} aria-hidden={activePage!=='packs'}>{['TCG','OCG','MD'].map(m=><label key={m} title={m==='MD'?'Master Duel':m}><input type="checkbox" checked={markets.includes(m)} onChange={()=>setMarkets(prev=>prev.includes(m)?prev.filter(v=>v!==m):[...prev,m])}/>{m}</label>)}<button aria-label="Rarity Gallery" className="rg-switch"  role="switch" aria-checked={gallery} onClick={toggleGallery}><i/> <span>RARITY GALLERY</span></button></div>
      <div className={`app-tabs tabs-${activePage}`} onPointerDown={tabDown} onPointerMove={tabMove} onPointerUp={tabUp} onPointerCancel={tabUp} onLostPointerCapture={tabUp} onClickCapture={(e) => {if (suppressTabClick.current) {suppressTabClick.current = false;e.preventDefault();e.stopPropagation();}}}>
        <button
          className={`app-tab ${activePage === "packs" ? "active" : ""}`}
          onClick={() => setPage("packs")}
        >
          PACKS
        </button>
        <button
          className={`app-tab ${activePage === "main" ? "active" : ""}`}
          onClick={() => setPage("main")}
        >
          DECK
        </button>
      </div>

      {activePage === 'main' && <button className="compact-filters-toggle" aria-label={t("Filtri carte")} aria-expanded={compactFiltersOpen} onClick={() => setCompactFiltersOpen((v) => !v)}><Icon kind="settings" /></button>}
      <div
        inert={activePage !== "main" ? "" : undefined} aria-hidden={activePage !== "main"} className={`top-filters ${compactFiltersOpen ? 'compact-open' : ''} ${activePage === "main" ? "filters-visible" : "filters-hidden"}`}
        style={{
          display: "flex",
          alignItems: "center",
          gap: "8px",
          flexWrap: "nowrap",
          justifyContent: "flex-start",
          minWidth: 0,
          overflowX: "visible",
          overflowY: "visible",
          padding: "2px 4px"
        }}
      >
        {/* Categoria */}
        <CustomSelect
          value={filters.category}
          onChange={(val) =>
          updateFilters({
            ...filters,
            category: val, subtype: "", linkMarkers: [], level: "", atk: "", def: "",
            subcategory: "",
            attribute: "",
            type: ""
          })
          }
          placeholder={t("Categoria")}
          options={[
          { label: "RESET", value: "" },
          { label: "Monster", value: "Monster" },
          { label: "Spell", value: "Spell" },
          { label: "Trap", value: "Trap" }]
          }
        />

        {/* Sottocategoria dinamica */}
        {filters.category &&
        <CustomSelect
          placeholder={t("Tipologia")}
          value={filters.subcategory}
          options={
          filters.category === "Monster" ?
          [
          { value: "", label: "RESET" },
          { value: "Normal Monster", label: "Normal" },
          { value: "Effect Monster", label: "Effect" },
          { value: "Fusion Monster", label: "Fusion" },
          { value: "Ritual Monster", label: "Ritual" },
          { value: "Synchro Monster", label: "Synchro" },
          { value: "XYZ Monster", label: "Xyz" },
          { value: "Link Monster", label: "Link" },
          { value: "Pendulum Effect Monster", label: "Pendulum" }] :



          filters.category === "Spell" ?
          [
          { value: "", label: "RESET" },
          { value: "Normal", label: "Normal" },
          { value: "Quick-Play", label: "Quick-Play" },
          { value: "Continuous", label: "Continuous" },
          { value: "Equip", label: "Equip" },
          { value: "Ritual", label: "Ritual" },
          { value: "Field", label: "Field" }] :

          [
          { value: "", label: "RESET" },
          { value: "Normal", label: "Normal" },
          { value: "Continuous", label: "Continuous" },
          { value: "Counter", label: "Counter" }]

          }
          onChange={(value) =>
          updateFilters({ ...filters, subcategory: value })
          }
        />
        }

        {/* Attributo */}
        {filters.category === "Monster" &&
        <CustomSelect
          placeholder={t("Attributo")}
          value={filters.attribute}
          options={[
          { value: "", label: "RESET" },
          { value: "DARK", label: "DARK" },
          { value: "LIGHT", label: "LIGHT" },
          { value: "EARTH", label: "EARTH" },
          { value: "WATER", label: "WATER" },
          { value: "FIRE", label: "FIRE" },
          { value: "WIND", label: "WIND" },
          { value: "DIVINE", label: "DIVINE" }]
          }
          onChange={(value) =>
          updateFilters({ ...filters, attribute: value })
          }
        />
        }

        {/* Tipo */}
        {filters.category === "Monster" &&
        <CustomSelect
          placeholder={t("Tipo")}
          value={filters.type}
          options={[{ value: '', label: '-' }, ...[...new Set((importContext.cards || []).filter((c) => c.type?.includes('Monster')).map((c) => normalizeMonsterType(c.race)).filter(Boolean))].sort().map((value) => ({ value, label: value }))]}
          onChange={(value) => updateFilters({ ...filters, type: value })}
        />
        }

        {filters.category === 'Monster' && <CustomSelect placeholder={t("Sottotipo")} value={filters.subtype || ''} options={[{ value: '', label: '-' }, ...['Flip', 'Tuner', 'Gemini', 'Toon', 'Spirit', 'Union'].map((value) => ({ value, label: value }))]} onChange={(subtype) => updateFilters({ ...filters, subtype })} />}
        {/* Livello, ATK, DEF */}
        {filters.category === "Monster" &&
        <>
            {['level', 'atk', 'def'].map((key) => <NumberFilter key={key} name={key === 'level' ? 'LVL' : key.toUpperCase()} value={filters[key]} step={key === 'level' ? 1 : 100} max={key === 'level' ? 12 : 99999} onChange={(value) => updateFilters({ ...filters, [key]: value })} />)}
          </>
        }

        {filters.category === 'Monster' && <LinkFilter value={filters.linkMarkers || []} onChange={(linkMarkers) => updateFilters({ ...filters, linkMarkers })} />}
        {/* Ordina */}
        <CustomSelect
          placeholder={t("Ordina")}
          value={sortOption}
          options={[{ value: '', label: '-' }, ...(!['Spell', 'Trap'].includes(filters.category) ? [{ value: 'atk', label: 'ATK' }, { value: 'def', label: 'DEF' }, { value: 'level', label: 'LVL' }] : []), { value: 'name', label: t("Nome") }, { value: 'quantity', label: t("Quantit\xE0") }]}
          onChange={(value) => {
            setSortOption(value);
            if (scrollRef?.current?.view) {
              scrollRef.current.view.scrollTop = 0;
            }
          }}
        />

        {/* Reset */}
        <button
          style={{ border: "#7f0f0fa1 solid" }}
          className="button-hover filters-reset"
          onClick={() => {
            updateFilters({
              category: "",
              attribute: "",
              type: "",
              level: "",
              atk: "",
              def: "",
              subcategory: "", subtype: "", linkMarkers: [],
              name: ""
            });
            setSortOption("");
          }}
        >
          Reset
        </button>


      </div>

      {/* DESTRA: ricerca + azioni */}
      <div className="top-actions">
        <div className={`search-field ${(activePage === "packs" ? packSearch : filters.name) ? "search-has-value" : ""}`}><span className="search-placeholder placeholder-cards" aria-hidden="true">{t("Cerca carte...")}</span><span className="search-placeholder placeholder-packs" aria-hidden="true">{(gallery?t("Cerca rarità..."):t("Cerca pacchetti..."))}</span><input
            type="text"
            aria-label={activePage === "packs" ? (gallery?t("Cerca rarità..."):t("Cerca pacchetti")) : t("Cerca carte")}
            placeholder={activePage === "packs" ? (gallery?t("Cerca rarità..."):t("Cerca pacchetti...")) : placeholderSEARCH}

            onBlur={() => activePage === "main" && setPlaceholderSEARCH(t("Cerca carte..."))}
            value={activePage === "packs" ? packSearch : filters.name || ""}
            onChange={(e) =>
            activePage === "packs" ?
            setPackSearch(e.target.value) :
            updateFilters({ ...filters, name: e.target.value })
            }
            className="top-search"
          />
        {(activePage === "packs" ? packSearch : filters.name) && <button className="search-clear" aria-label={t("Cancella ricerca")} onClick={(e) => {activePage === "packs" ? setPackSearch("") : updateFilters({ ...filters, name: "" });e.currentTarget.parentElement.querySelector("input").focus();}}>×</button>}
        </div>

        <button className="command-toggle" aria-label={t("Menu applicazione")} aria-expanded={commandOpen} onClick={() => setCommandOpen((v) => !v)}><Icon kind="menu" /></button>
        <div className={`top-command-group ${commandOpen ? 'commands-open' : ''}`}>
        <div className="top-dropdown-anchor" style={{ position: 'relative' }} ref={saveWrapperRef}>
        <button className="top-action-btn action-save" title={t("Salva")} aria-label={t("Salva")} onClick={() => {setSaveOpen((v) => !v);setSettingsOpen(false);setImportMenuOpen(false);}}><Icon kind="save" /></button>
        {saveOpen && <SaveDropdown anchor={saveWrapperRef} {...{ deckName, setDeckName, deckPath, setDeckPath }} close={() => setSaveOpen(false)} onSave={handleYdkExport} guided={pathGuided && importMenuOpen} />}
        </div>

        <div className="top-dropdown-anchor" style={{ position: "relative", zIndex: 3000 }} ref={importWrapperRef}>
          <button className="top-action-btn action-import" title={t("Importa")} aria-label={t("Importa")} onClick={(e) => {e.stopPropagation();setImportMenuOpen((v) => !v);setSaveOpen(false);setSettingsOpen(false);}}>
            <Icon kind="import" />
          </button>
          {importMenuOpen &&
            <ImportDropdown {...importContext} deckPath={deckPath} obscured={settingsOpen || saveOpen} onPathResolved={() => setPathGuided(false)} onGuidePath={() => {setSaveOpen(true);setSettingsOpen(false);setPathGuided(true);}} anchor={importWrapperRef} close={() => setImportMenuOpen(false)} />
            }
        </div>

        <div className="top-dropdown-anchor settings-menu-anchor" style={{ position: "relative" }} ref={settingsWrapperRef}>
          <button className="top-action-btn action-settings" title={t("Impostazioni")} aria-label={t("Impostazioni")} onClick={(e) => {e.stopPropagation();setSettingsOpen((v) => !v);setSaveOpen(false);setImportMenuOpen(false);}}>
            <Icon kind="settings" />
          </button>
          {settingsOpen &&
            <SettingsDropdown
              anchor={settingsWrapperRef}
              deckPath={deckPath}
              setDeckPath={setDeckPath}
              deckName={deckName}
              setDeckName={setDeckName}
              onUpdateOfflineData={onUpdateOfflineData}
              offlineUpdateStatus={offlineUpdateStatus}
              isUpdatingOffline={isUpdatingOffline}
              close={() => setSettingsOpen(false)}
            />
            }
          <div className={`save-toast ${showSaveNotification ? "show" : ""}`}>{t("Deck Salvato!")}</div>
        </div>
      </div></div>

    </div>);

};

export default TopNavbar;
