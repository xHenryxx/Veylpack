// Portals are siblings of the app. A dialog with no search is a barrier.
document.documentElement.spellcheck=false;
const scopes='[role=dialog],dialog[open],[aria-modal=true],.save-panel,.import-panel,.settings-panel,.packs-loading-overlay,[role=listbox],[data-search-scope]';
const inputs='[data-search],input[type=search],input[role=searchbox]';
const field='textarea,input:not([type=button],[type=checkbox],[type=range],[type=file],[type=radio]),[contenteditable]:not([contenteditable=false])';
const visible=el=>!el.closest('[inert],[hidden],[aria-hidden=true]')&&el.checkVisibility({visibilityProperty:true});
function target(){
 const stack=[...document.querySelectorAll(scopes)].filter(visible);
 const scope=stack.find(el=>el.matches('.rg-view'))||stack.find(el=>el.matches('.pack-pool-popover.rg-nested'))||stack.at(-1)||document;
 return [...scope.querySelectorAll(inputs)].find(el=>!el.disabled&&!el.readOnly&&visible(el));
}
function focusSearch(select=false){
 const el=target();
 if(!el)return;
 el.focus({preventScroll:true});
 if(select)el.select();
 return el;
}
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing)return;
 const active=e.target.closest?.(field);
 if(e.key==='Tab'){
  if(!active)e.preventDefault();
  else{
   const group=active.closest('form,'+scopes)||document;
   const fields=[...group.querySelectorAll(field)].filter(el=>visible(el)&&!el.disabled);
   e.preventDefault();
   const i=fields.indexOf(active);
   if(i>=0)fields[(i+(e.shiftKey?-1:1)+fields.length)%fields.length].focus();
  }
  return;
 }
 if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='f'){
  if(!active||active.matches(inputs))focusSearch(true);
  e.preventDefault();return;
 }
 if(active||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key===' '&&e.target.closest?.('button,[role=button],[role=switch]'))return;
 // Let Chromium deliver the native text event, including dead keys and IME.
 if(e.key==='Dead'||e.key==='Process'||[...e.key].length===1)focusSearch();
},true);
document.addEventListener('compositionstart',e=>{
 if(!e.target.closest?.(field))focusSearch();
},true);
document.addEventListener('paste',e=>{
 if(e.defaultPrevented||e.target.closest?.(field))return;
 const text=e.clipboardData?.getData('text/plain');
 if(!text)return;
 const el=focusSearch();
 if(!el)return;
 e.preventDefault();
 const start=el.selectionStart??el.value.length,end=el.selectionEnd??start;
 const value=el.value.slice(0,start)+text+el.value.slice(end);
 Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
 el.setSelectionRange(start+text.length,start+text.length);
 el.dispatchEvent(new InputEvent('input',{bubbles:true,data:text,inputType:'insertFromPaste'}));
},true);
