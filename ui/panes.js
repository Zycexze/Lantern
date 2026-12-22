'use strict'
let layout=null,zoom='',floating=new Set(),detaching=new Set()
let lastTap={id:'',time:0}
// Tabs are rebuilt on selection, so track double clicks across DOM replacements.
function doubleTap(id){
 const now=performance.now(),matched=lastTap.id===id&&now-lastTap.time<425
 lastTap={id:matched?'':id,time:now}
 return matched
}
const titleOf=s=>s.alias||s.name
const leafIds=t=>!t?[]:typeof t==='string'?[t]:[...leafIds(t.a),...leafIds(t.b)]
function without(t,id){
 if(!t||typeof t==='string')return t===id?null:t
 const a=without(t.a,id),b=without(t.b,id)
 return a&&b?{...t,a,b}:a||b
}
function divide(t,id,next){
 if(typeof t==='string')return t===id?next:t
 return {...t,a:divide(t.a,id,next),b:divide(t.b,id,next)}
}
function split(id,other,dir){
 if(id===other||!runtime.has(id)||!runtime.has(other)||floating.has(other)||floating.has(id))return
 const t=leafIds(layout).includes(id)?without(layout,other):id
 layout=divide(t,id,{a:id,b:other,dir,ratio:.5})
 zoom='';select(other)
}
function toggleZoom(id){
 if(!leafIds(layout).includes(id))return
 zoom=zoom===id?'':id;select(id)
}
function paintPanes(){
 const stage=$('stage')
 const ids=leafIds(layout)
 const multi=ids.length>1&&ids.includes(active)&&!zoom
 const visible=multi?ids:[active]
 for(const [id,r] of runtime){
  const on=visible.includes(id)&&!floating.has(id)
  r.box.classList.toggle('on',on)
  if(!multi&&r.box.style.inset)r.box.style.removeProperty('inset')
 }
 const old=stage.querySelectorAll('.divider,.paneLabel')
 old.forEach(el=>el.remove())
 $('docked').hidden=!floating.has(active)
 $('zoomout').hidden=!zoom
 if(!multi)return
 const W=stage.clientWidth,H=stage.clientHeight
 function place(t,x,y,w,h){
  if(typeof t==='string'){
   const r=runtime.get(t)
   if(!r)return
   const labelBar=node('div','paneLabel'+(active===t?' selected':''),'')
   labelBar.append(node('i','dot '+r.state),node('span','',label(r.host)+' / '+titleOf(r.s)),ib('close','移出分割，保留分頁',()=>{
    layout=without(layout,t);select(leafIds(layout)[0]||active)
   }))
   labelBar.title='雙擊放大或還原'
   labelBar.onclick=()=>{if(doubleTap('pane:'+t))toggleZoom(t);else if(active!==t)select(t)}
   Object.assign(labelBar.style,{left:x+'px',top:y+'px',width:w+'px'})
   stage.append(labelBar)
   r.box.style.inset=(y+33)+'px '+(W-x-w+3)+'px '+(H-y-h+4)+'px '+(x+9)+'px'
   fitTerminal(r)
   return
  }
  const side=t.dir==='x',len=side?w:h
  const n=Math.round((len-5)*t.ratio)
  place(t.a,x,y,side?n:w,side?h:n)
  place(t.b,side?x+n+5:x,side?y:y+n+5,side?w-n-5:w,side?h:h-n-5)
  const d=node('div','divider '+t.dir)
  Object.assign(d.style,{left:(side?x+n:x)+'px',top:(side?y:y+n)+'px',width:(side?5:w)+'px',height:(side?h:5)+'px'})
  d.onpointerdown=e=>{
   e.preventDefault()
   const bounds=stage.getBoundingClientRect()
   const move=ev=>{
    const fraction=(side?ev.clientX-bounds.left-x:ev.clientY-bounds.top-y)/len
    const min=Math.min(.45,(side?165:105)/len)
    t.ratio=Math.max(min,Math.min(1-min,fraction));layoutChanged()
   }
   const up=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',up);window.removeEventListener('blur',up);save()}
   window.addEventListener('pointermove',move);window.addEventListener('pointerup',up);window.addEventListener('blur',up)
  }
  stage.append(d)
 }
 place(layout,0,0,W,H)
}
function splitDialog(id){
 const dialog=$('splitDialog'),choices=$('splitChoices')
 choices.replaceChildren()
 const origin=runtime.get(id)
 $('splitTitle').textContent='分割 · '+titleOf(origin.s)
 for(const k of order){
  if(k===id||floating.has(k))continue
  const r=runtime.get(k)
  const row=node('div','pickRow')
  row.append(node('span','',label(r.host)+' / '+titleOf(r.s)))
  for(const dir of ['x','y'])row.append(button(dir==='x'?'放右側':'放下方','',()=>{dialog.close();split(id,k,dir)}))
  choices.append(row)
 }
 $('newRight').onclick=()=>{dialog.close();openShell(origin.host);split(id,active,'x')}
 $('newBelow').onclick=()=>{dialog.close();openShell(origin.host);split(id,active,'y')}
 $('unsplit').disabled=!layout
 $('unsplit').onclick=()=>{dialog.close();layout=null;zoom='';select(id)}
 dialog.showModal()
}
function reorder(from,to){
 const a=order.indexOf(from),b=order.indexOf(to)
 if(a<0||b<0)return
 order.splice(b,0,...order.splice(a,1))
 order.sort((i,j)=>Number(!!byId(j).pin)-Number(!!byId(i).pin))
 render();save()
}
function sessionMenu(e,r){
 e.preventDefault();e.stopPropagation()
 const menu=$('menu'),id=r.s.id
 menu.replaceChildren()
 const entry=(key,text,fn)=>menu.append(ib(key,text,()=>{menu.hidePopover();fn()},text))
 entry('config','名稱與備註 · F2',()=>editSession(r.s))
 entry('star',r.s.pin?'取消釘選':'釘選到最前面',()=>{r.s.pin=!r.s.pin;reorder(id,id)})
 if(!r.s.direct&&r.state==='live')entry('plus','新增 tmux 工作',()=>quickSession(r.host))
 entry('panes','分割畫面',()=>splitDialog(id))
 if(leafIds(layout).includes(id))entry('home',zoom?'還原分割':'放大分割',()=>toggleZoom(id))
 entry('side',floating.has(id)?'收回視窗':'移到獨立視窗',()=>floating.has(id)?send('dock',{id}):detach(r))
 entry('search','搜尋終端',()=>{select(id);findOpen()})
 if(!r.s.direct)entry('terminal','AI 監控與恢復',()=>aiDialog(r))
 entry('close','關閉分頁',()=>closeTab(id))
 menu.showPopover()
 menu.style.left=Math.max(0,Math.min(e.clientX,innerWidth-menu.offsetWidth-5))+'px'
 menu.style.top=Math.max(0,Math.min(e.clientY,innerHeight-menu.offsetHeight-5))+'px'
}
function renameTab(tab,s){
 if(tab.classList.contains('renaming'))return
 const input=node('input','tabNameInput')
 input.value=titleOf(s);input.placeholder=s.name;input.maxLength=70
 input.setAttribute('aria-label','工作階段顯示名稱')
 input.autocomplete='off';input.spellcheck=false
 tab.classList.add('renaming');tab.draggable=false
 tab.append(input)
 lastTap.id=''
 let finished=false
 function finish(commit,restoreFocus){
  if(finished)return
  finished=true
  if(commit){
   const name=input.value.trim()
   s.alias=name===s.name?'':name
   save()
  }
  if(restoreFocus){
   input.remove();render();focus()
  }else{
   // Wait for the click to land before replacing other tabs or toolbar buttons.
   const repaint=()=>{if(tab.isConnected){input.remove();render()}}
   if(pointerOutside){
    const done=()=>{
     window.removeEventListener('pointerup',done,true)
     window.removeEventListener('pointercancel',done,true)
     window.removeEventListener('blur',done)
     setTimeout(repaint,0)
    }
    window.addEventListener('pointerup',done,true)
    window.addEventListener('pointercancel',done,true)
    window.addEventListener('blur',done)
   }else setTimeout(repaint,0)
  }
  window.removeEventListener('pointerdown',outside,true)
 }
 let pointerOutside=false
 function outside(e){pointerOutside=e.target!==input}
 window.addEventListener('pointerdown',outside,true)
 input.onclick=input.oncontextmenu=e=>e.stopPropagation()
 input.onblur=()=>finish(true,false)
 input.onkeydown=e=>{
  e.stopPropagation()
  if(e.isComposing||e.keyCode===229)return
  if(e.key==='Enter'||e.key==='Escape'){
   e.preventDefault();finish(e.key==='Enter',true)
  }
 }
 input.focus();input.select()
 input.scrollIntoView({block:'nearest',inline:'nearest'})
}
function editSession(s){
 $('original').textContent=label(owner(s))+' / '+s.name
 $('alias').value=s.alias||'';$('alias').placeholder=s.name
 $('memo').value=s.note||'';$('pinned').checked=!!s.pin
 $('editSave').onclick=()=>{
  s.alias=$('alias').value.trim();s.note=$('memo').value.trim();s.pin=$('pinned').checked
  $('editDialog').close()
  if(order.includes(s.id))reorder(s.id,s.id)
  else{save();render()}
 }
 $('editDialog').showModal();$('alias').select()
}
function decorate(el,s,tab){
 const r=runtime.get(s.id)
 el.dataset.workId=s.id
 el.classList.toggle('unsaved',!!r?.fileDirty)
 el.title=[label(owner(s))+' / '+s.name,s.note,s.cwd||s.ai?.cwd,stateText[r?.state||'closed'],!r?.unresolved&&s.ai?.state&&aiLabel(s.ai)].filter(Boolean).join('\n')
 el.addEventListener('click',e=>{
  if(e.target.closest('button,input'))return
  if(doubleTap((tab?'tab:':'item:')+s.id)){
   e.stopImmediatePropagation()
   if(tab&&s.id===active)renameTab(el,s)
   else editSession(s)
  }
 },true)
 el.oncontextmenu=e=>{e.preventDefault();r?sessionMenu(e,r):editSession(s)}
 if(s.pin)el.prepend(icon('pin'))
 if(s.unread)el.classList.add('unread')
 if(s.ai&&!r?.unresolved){
  const status=node('small','aiState '+s.ai.state,tab?aiShort(s.ai):aiLabel(s.ai))
  status.dataset.job=s.id
  el.insertBefore(status,el.lastChild)
 }
 if(!tab)return
 el.ondragstart=e=>{e.dataTransfer.setData('text/plain',s.id);e.dataTransfer.effectAllowed='move'}
 el.ondrop=e=>{e.preventDefault();reorder(e.dataTransfer.getData('text/plain'),s.id)}
 el.ondragend=e=>{
  if(e.dataTransfer.dropEffect==='none'&&(e.clientX<0||e.clientY<0||e.clientX>innerWidth||e.clientY>innerHeight))detach(r)
 }
}
function detach(r){
 if(!r||r.state!=='live'){warn('請先連線再移到獨立視窗');return}
 const id=r.s.id
 detaching.add(id)
 send('detach',{id,data:label(r.host)+' / '+titleOf(r.s)})
}
function mirror(r,obj){
 if(r&&floating.has(r.s.id))send('mirror',{id:r.s.id,data:JSON.stringify(obj)})
}
function childEvent(m){
 const r=runtime.get(m.id)
 if(!r)return
 if(m.op==='dock'){
  floating.delete(m.id);detaching.delete(m.id);if(!overview)select(m.id);return
 }
 const msg=JSON.parse(m.data)
 if(msg.op==='ready'){
  layout=without(layout,m.id);zoom='';floating.add(m.id);detaching.delete(m.id)
  mirror(r,{snapshot:r.serializer.serialize({scrollback:500}),cols:r.term.cols,rows:r.term.rows,options:termOptions(),autoCopy:!!prefs.autoCopy})
  if(active===m.id){const next=order.find(k=>!floating.has(k));if(next)select(next);else render()}
 }else if(msg.op==='resize'&&floating.has(m.id))r.term.resize(msg.cols,msg.rows)
 else if(msg.op==='input'&&r.state==='live'&&floating.has(m.id))send('input',{id:r.id,data:msg.data})
 else if(msg.op==='dock')send('dock',{id:m.id})
 else if(msg.op==='copy')send('copy',{data:msg.data})
 else if(msg.op==='selectionHistory'&&floating.has(r.s.id)){
  if(!requestSelectionHistory(r,msg.data))mirror(r,{historyReply:{seq:msg.data}})
 }
 else if(msg.op==='paste'&&r.state==='live')send('paste',{id:r.id})
 else if(msg.op==='url')send('url',{data:msg.data})
}

