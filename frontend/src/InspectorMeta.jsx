import {linkDirections} from './LinkFilter';
function statLabel(value) {
 return value == null || value === -1 || value === '-1' ? '?' : value;
}
function SpellKind({card}){
 const type=card.type.includes('Spell')?'Spell':'Trap',race=card.race,lang=currentLanguage();
 const label=lang==='it'&&race==='Counter'?'Contro-Trappola':lang==='en'?term(race)+' '+term(type):lang==='de'?term(race)+'-'+term(type):term(type)+' '+(lang==='fr'&&type==='Spell'&&race==='Continuous'?'Continue':term(race));
 return <><b>{label}</b>{['Quick-Play','Continuous','Counter','Ritual','Equip','Field'].includes(race)&&<img className="card-symbol" alt="" src={'ygo-data://media/icons/SPELL-TRAP/'+race.toUpperCase()+'.png'}/>}</>
}
function Markers({card}){return <span className="link-map" aria-label={card.linkmarkers?.join(', ')}>{Array.from('↖↑↗←◆→↙↓↘').map((arrow,i)=><i key={i} className={i!==4&&card.linkmarkers?.includes(linkDirections[i>4?i-1:i])?'lit':''}>{arrow}</i>)}</span>}
import {cardText,term,currentLanguage} from './i18n';
import { t } from "./i18n";import React from 'react';
const raceFiles = { 'Aqua': 'ACQUA', 'Beast': 'BESTIA', 'Winged Beast': 'BESTIA ALATA', 'Cyberse': 'CYBERSO', 'Fiend': 'DEMONE', 'Dinosaur': 'DINOSAURO', 'Divine-Beast': 'DIVINITÀ-BESTIA', 'Dragon': 'DRAGO', 'Fairy': 'FATA', 'Warrior': 'GUERRIERO', 'Beast-Warrior': 'GUERRIERO-BESTIA', 'Illusion': 'ILLUSIONE', 'Spellcaster': 'INCANTATORE', 'Insect': 'INSETTO', 'Machine': 'MACCHINA', 'Fish': 'PESCE', 'Plant': 'PIANTA', 'Psychic': 'PSICHICO', 'Pyro': 'PYRO', 'Reptile': 'RETTILE', 'Rock': 'ROCCIA', 'Sea Serpent': 'SERPENTE MARINO', 'Thunder': 'TUONO', 'Wyrm': 'WYRM', 'Zombie': 'ZOMBIE' };
const kinds = { Normal: 'Normale', Effect: 'Effetto', Ritual: 'Rituale', Fusion: 'Fusione', Synchro: 'Synchro', XYZ: 'Xyz', Pendulum: 'Pendulum', Link: 'Link' };
const symbols = { DARK: 'DARk', Spell: 'SPELl', Trap: 'TRAP', level: 'LVL', atk: 'ATK', def: 'DEF' };
export function CardSymbol({ name, race = false, kind = false, subtype = false }) {const file = race ? raceFiles[name] : kind ? kinds[name] : subtype ? name : symbols[name] || name;if (!file) return null;
 return <img draggable="false" alt="" aria-hidden="true" className="card-symbol" src={`ygo-data://media/icons/${race ? '25_MONSTER_TYPES' : kind ? '8_TIPOLOGIE' : subtype ? '6_SOTTOTIPI' : '12_SYMBOLS'}/${encodeURIComponent(file)}.png`} />;}
export function InspectorMeta({ card }) {const monster = card.type?.includes('Monster'),link = card.type?.includes('Link'),xyz = card.type?.includes('XYZ'),types = Object.keys(kinds).filter((k) => card.type?.includes(k)),subtypes = ['Flip', 'Tuner', 'Gemini', 'Toon', 'Spirit', 'Union'].filter((k) => card.type?.includes(k));return <div className="inspector-facts"><h2>{cardText(card)}</h2>{monster ? <><div className="inspector-triad"><div><CardSymbol race name={card.race} /><span><small>{t("Tipo")}</small><b>{term(card.race)}</b></span></div><div><CardSymbol name={card.attribute} /><span><small>{t("Attributo")}</small><b>{term(card.attribute)}</b></span></div><div><CardSymbol name="level" /><span><small>{link ? 'Link' : xyz ? t("Rango") : t("Livello")}</small><b>{link ? card.linkval ?? card.level ?? '—' : card.level ?? '—'}</b></span></div></div><div className="inspector-second-row"><div className="inspector-kinds">{[...types.map((name) => ({ name, kind: true })), ...subtypes.map((name) => ({ name, subtype: true }))].map(({ name, ...props }) => <span key={name}><small>{term(name)}</small><span>{name === 'Pendulum' && <b className="scale-left">{card.scale ?? '?'}</b>}<CardSymbol name={name} {...props} />{name === 'Pendulum' && <b className="scale-right">{card.scale ?? '?'}</b>}</span></span>)}</div><div className="inspector-combat"><span><CardSymbol name="atk" /><small>ATK</small><b>{statLabel(card.atk)}</b></span>{link?<Markers card={card}/>:<span><CardSymbol name="def" /><small>DEF</small><b>{statLabel(card.def)}</b></span>}</div></div></> : <div className="inspector-spell-kind"><CardSymbol name={card.type?.includes('Spell') ? 'Spell' : 'Trap'} /><SpellKind card={card}/></div>}</div>;}
export function InspectorEffects({ card, format }) {
 card={...card,effect:cardText(card,'effect'),pend_desc:cardText(card,'pend_desc'),monster_desc:cardText(card,'monster_desc')};
 const isPendulum=card.type?.includes('Pendulum');
 const normal=/^(?:Normal (?:Tuner )?|Pendulum Normal )Monster$/.test(card.type);
 const match=card.effect?.match(/\[\s*Pendulum Effect\s*\]\s*([\s\S]*?)\[\s*Monster Effect\s*\]\s*([\s\S]*)/i);
 const pend=card.pend_desc||match?.[1],monster=card.monster_desc||match?.[2];
 // Only the monster half of a Normal Pendulum card contains flavour text.
 const sections=isPendulum&&pend ? [
  [t("Effetto Pendulum"),pend,false],
  [normal?term('Normal'):t("Effetto Mostro"),monster||card.effect,normal&&!!monster]
 ] : [['',isPendulum&&monster||card.effect,normal&&(!isPendulum||!!monster)]];
 return <div className={`inspector-effects ${(card.effect?.length || 0) > 750 ? 'long-text' : ''}`}>{sections.map(([title, text, flavour]) => <section className="card-effect" data-flavour={flavour||undefined} key={title}>{title && <h3>{title}</h3>}<div dangerouslySetInnerHTML={{ __html: format(text, { ...card, type: title === t('Effetto Pendulum') ? 'Spell Card' : card.type }) }} /></section>)}</div>;}
