import {fieldGuide} from './field-guide.js';

// Progressive enhancement: never alter a field's value, checked state, name or validation.
export function installFieldHelp({app='',root=document}={}){
  let sequence=0,current=null,pinned=false,hoverTimer;
  const entries=new Set();
  const controls='input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="reset"]),textarea,select';
  const words=value=>value.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[-_]/g,' ').trim();
  function labelFor(control){
    const label=control.labels?.[0]||control.closest('label');
    if(control.getAttribute('aria-label'))return {label,text:control.getAttribute('aria-label')};
    if(label){const copy=label.cloneNode(true);copy.querySelectorAll('input,select,textarea,button,small,.field-help-tooltip').forEach(el=>el.remove());const text=copy.textContent.replace(/\s+/g,' ').trim();if(text)return {label,text};}
    const described=control.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim();
    return {label,text:described||words(control.name||control.id)||'Field value'};
  }
  function guideFor(control,text){
    const form=control.closest('form'),dialog=control.closest('[role="dialog"]');
    const context=[form?.id,dialog?.querySelector('h2')?.textContent,root.querySelector?.('main h1,h1')?.textContent].filter(Boolean).join(' ');
    return fieldGuide({app,label:text,name:control.name||control.id,type:control.type||control.tagName.toLowerCase(),context,options:control.options?[...control.options].map(o=>({value:o.value,text:o.textContent.trim()})):[]});
  }
  function position(){
    if(!current)return;
    const {button,tooltip}=current,rect=button.getBoundingClientRect();
    if(!button.isConnected||!rect.width||!rect.height||rect.bottom<0||rect.top>innerHeight){hide();return;}
    const width=Math.min(340,innerWidth-24);tooltip.style.width=width+'px';
    const left=Math.max(12,Math.min(innerWidth-width-12,rect.right-width));
    tooltip.style.left=left+'px';const height=tooltip.offsetHeight;
    const below=rect.bottom+9,top=below+height<=innerHeight-12?below:Math.max(12,rect.top-height-9);
    tooltip.style.top=top+'px';
  }
  function hide(){clearTimeout(hoverTimer);if(!current)return;current.tooltip.hidden=true;current.button.setAttribute('aria-expanded','false');current=null;pinned=false;}
  function show(record,pin=false){
    clearTimeout(hoverTimer);if(current!==record)hide();
    const guide=guideFor(record.control,record.label);record.purpose.textContent=guide.purpose;record.example.textContent=guide.example;
    current=record;pinned=pin;record.tooltip.hidden=false;record.button.setAttribute('aria-expanded','true');position();
  }
  function laterHide(record){clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{if(current===record&&!pinned&&!record.button.matches(':hover,:focus')&&!record.tooltip.matches(':hover'))hide();},120);}
  function enhance(control){
    if(control.dataset.fieldHelp||control.closest('[data-no-field-help]')||control.closest('[hidden]'))return;
    const {label,text}=labelFor(control),guide=guideFor(control,text);
    control.dataset.fieldHelp='true';
    if(!control.getAttribute('aria-label')&&!control.getAttribute('aria-labelledby'))control.setAttribute('aria-label',text);
    if(!control.hasAttribute('placeholder')&&guide.placeholder&&!['checkbox','radio','file','date','time','datetime-local','color','range','select-one','select-multiple'].includes(control.type))control.setAttribute('placeholder',control.type==='password'?guide.placeholder:'e.g. '+guide.placeholder);
    const anchor=label||control;let wrapper=anchor.parentElement?.classList.contains('field-help-wrap')?anchor.parentElement:null;
    if(!wrapper){wrapper=document.createElement('div');wrapper.className='field-help-wrap';if(anchor.classList.contains('full')||anchor.classList.contains('cd-full')||getComputedStyle(anchor).gridColumnEnd==='-1')wrapper.classList.add('field-help-full');anchor.replaceWith(wrapper);wrapper.append(anchor);}
    if(['checkbox','radio'].includes(control.type))wrapper.classList.add('field-help-check');
    if(!label)wrapper.classList.add('field-help-unlabelled');
    const button=document.createElement('button');button.type='button';button.className='field-help-button';button.textContent='?';button.setAttribute('aria-label','Explain this field');button.dataset.helpLabel=text;button.setAttribute('aria-expanded','false');
    const tooltip=document.createElement('div');tooltip.id='field-help-'+(++sequence);tooltip.className='field-help-tooltip';tooltip.role='tooltip';tooltip.hidden=true;
    const title=document.createElement('strong');title.className='field-help-title';title.textContent=text;
    const purpose=document.createElement('p');purpose.textContent=guide.purpose;
    const exampleLabel=document.createElement('strong');exampleLabel.className='field-help-example-label';exampleLabel.textContent='Example';
    const example=document.createElement('p');example.className='field-help-example';example.textContent=guide.example;
    tooltip.append(title,purpose,exampleLabel,example);document.body.append(tooltip);wrapper.append(button);
    button.setAttribute('aria-controls',tooltip.id);button.setAttribute('aria-describedby',tooltip.id);
    const descriptions=new Set((control.getAttribute('aria-describedby')||'').split(/\s+/).filter(Boolean));descriptions.add(tooltip.id);control.setAttribute('aria-describedby',[...descriptions].join(' '));
    const record={control,label:text,button,tooltip,purpose,example};entries.add(record);
    button.addEventListener('click',event=>{event.preventDefault();event.stopPropagation();if(current===record&&pinned)hide();else show(record,true);});
    button.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.stopPropagation();button.click();}});
    button.addEventListener('pointerenter',event=>{if(event.pointerType==='mouse'){if(current!==record)show(record);else clearTimeout(hoverTimer);}});
    button.addEventListener('pointerleave',()=>laterHide(record));
    button.addEventListener('focus',()=>{if(current!==record)show(record);});
    button.addEventListener('blur',()=>{if(current===record&&!record.tooltip.matches(':hover'))hide();});
    tooltip.addEventListener('pointerenter',()=>clearTimeout(hoverTimer));tooltip.addEventListener('pointerleave',()=>laterHide(record));
  }
  function scan(node){if(node.nodeType===1&&node.matches(controls))enhance(node);node.querySelectorAll?.(controls).forEach(enhance);}
  const observer=new MutationObserver(changes=>{
    if(current&&current.control.closest('[hidden]'))hide();
    for(const r of entries)if(!r.control.isConnected){if(current===r)hide();r.tooltip.remove();r.button.remove();delete r.control.dataset.fieldHelp;entries.delete(r);}
    for(const change of changes){if(change.type==='attributes')scan(change.target);for(const node of change.addedNodes)if(node.nodeType===1)scan(node);}
  });
  scan(root);observer.observe(root===document?document.documentElement:root,{childList:true,subtree:true,attributes:true,attributeFilter:['hidden']});
  document.addEventListener('pointerdown',event=>{if(current&&!current.button.contains(event.target)&&!current.tooltip.contains(event.target))hide();},true);
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&current){event.preventDefault();event.stopImmediatePropagation();hide();}},true);
  document.addEventListener('scroll',position,true);window.addEventListener('resize',position);
  return {refresh:()=>scan(root),close:hide};
}
