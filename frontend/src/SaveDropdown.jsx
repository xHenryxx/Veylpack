import { t } from "./i18n";import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './DeckUI';
import useAnchoredPanel from './AnchoredPanel';
export default function SaveDropdown({ anchor, deckName, setDeckName, deckPath, setDeckPath, onSave, guided, close }) {
  const style = useAnchoredPanel(anchor),[status, setStatus] = useState('');
  const folder=async()=>{const p=await window.electronAPI?.selectFolder();if(p)setDeckPath(p)};
  return createPortal(<div className={`save-panel save-v25 ${guided ? 'path-guided' : ''}`} style={style} role="dialog" aria-label={t("Salva mazzo")}><button className="settings-panel__close" aria-label={t("Chiudi salvataggio")} onClick={close}><Icon kind="close" /></button><label className="settings-field"><span>{t("Nome del mazzo")}</span><input aria-label={t("Nome del mazzo")} value={deckName} onChange={(e) => setDeckName(e.target.value)} /></label><label className="settings-field path-field"><span>{t("Percorso di salvataggio")}</span><div className="path-input"><input aria-label={t("Percorso di salvataggio")} value={deckPath} onChange={(e) => setDeckPath(e.target.value)} placeholder="C:\ProjectIgnis\deck" /><button aria-label={t("Scegli cartella")} title={t("Scegli cartella")} onClick={folder}><Icon kind="folder" /></button></div></label>{guided && <small className="path-guide-note">{t("Indica la cartella EDOPro o la sua sottocartella deck. Il percorso cambia solo se lo modifichi.")}</small>}<button className="save-confirm" disabled={!deckName.trim()} onClick={async () => setStatus((await onSave()) ? t("Salvato \u2713") : t("Salvataggio non riuscito: verifica il percorso."))}><Icon kind="save" />{t("SALVA")}</button>{status && <p role="status">{status}</p>}</div>, document.body);
}
