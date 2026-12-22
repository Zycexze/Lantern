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
// Both the drag preview and committed layout use the same geometry.
const gutter=4
function measurePanes(t){
 if(typeof t==='string')return {w:164,h:100}
 const a=measurePanes(t.a),b=measurePanes(t.b)
 return t.dir==='x'?{w:a.w+b.w+gutter,h:Math.max(a.h,b.h)}:{w:Math.max(a.w,b.w),h:a.h+b.h+gutter}
}
function paneRects(tree,width,height){
 const panes=new Map(),bars=[]
 function place(t,x,y,w,h){
  if(typeof t==='string'){panes.set(t,{x,y,w,h});return}
  const side=t.dir==='x',axis=side?'w':'h',len=Math.max(1,(side?w:h)-gutter)
  const a=measurePanes(t.a)[axis],b=measurePanes(t.b)[axis]
  const low=len<a+b?len*a/(a+b):a,high=len<a+b?low:len-b
  // Exclude the inner divider as well when three terminals share an axis.
  const span=t.ratio===1/3&&t.b.dir===t.dir?(len-gutter)/3:
   t.ratio===2/3&&t.a.dir===t.dir?len-(len-gutter)/3:len*t.ratio
  const n=Math.round(Math.max(low,Math.min(high,span)))
  bars.push({t,side,len,low,high,n,x:side?x+n:x,y:side?y:y+n,w:side?gutter:w,h:side?h:gutter})
  place(t.a,x,y,side?n:w,side?h:n)
  place(t.b,side?x+n+gutter:x,side?y:y+n+gutter,side?len-n:w,side?h:len-n)
 }
 place(tree,0,0,width,height)
 return {panes,bars}
}
function joinPanes(first,second,dir,reverse=false){
 return {a:reverse?second:first,b:reverse?first:second,dir,ratio:.5}
}
function fourPanes([a,b,c,d]){
 return joinPanes(joinPanes(a,b,'x'),joinPanes(c,d,'x'),'y')
}
function snapPlan(tree,source,x,y,w,h,third=false){
 if(x<0||y<0||x>=w||y>=h||!tree)return
 const ids=leafIds(tree)
 const found=[...paneRects(tree,w,h).panes].find(([,p])=>x>=p.x-2&&x<p.x+p.w+2&&y>=p.y-2&&y<p.y+p.h+2)
 if(!found)return
 const [target,p]=found
 const rest=without(tree,source)
 if(!rest)return
 let next,title
 const corner=Math.min(58,w*.1,h*.13)
 const outer=Math.min(x,w-x,y,h-y)<22
 const dx=(x-p.x)/p.w,dy=(y-p.y)/p.h
 if(!third&&Math.min(x,w-x)<corner&&Math.min(y,h-y)<corner&&leafIds(rest).length>=2){
  const left=x<w/2,top=y<h/2
  const others=leafIds(rest)
  const partner=target!==source?target:others[left?0:others.length-1]
  if(others.length===3){
   others.splice((top?0:2)+(left?0:1),0,source)
   next=fourPanes(others)
  }else next=joinPanes(joinPanes(source,partner,'y',!top),without(rest,partner),'x',!left)
  title=(left?'左':'右')+(top?'上':'下')+'角'
 }else if(!outer&&Math.min(dx,1-dx,dy,1-dy)>.26&&ids.includes(source)){
  if(target===source)return
  const swap=t=>typeof t==='string'?(t===target?source:t===source?target:t):{...t,a:swap(t.a),b:swap(t.b)}
  next=swap(tree);title='交換位置'
 }else{
  const distances=outer?[x,w-x,y,h-y]:[dx,1-dx,dy,1-dy]
  const edge=distances.indexOf(Math.min(...distances))
  if(target===source&&!outer)return
  const base=outer?rest:target
  const pair=joinPanes(source,base,edge<2?'x':'y',edge%2===1)
  if(third)pair.ratio=edge%2===1?2/3:1/3
  next=outer?pair:divide(rest,target,pair)
  title=['左側','右側','上方','下方'][edge]+(third?' 1/3':'')
 }
 const min=measurePanes(next)
 if(min.w>w||min.h>h)return
 return {tree:next,title,rect:paneRects(next,w,h).panes.get(source)}
}
function position(el,p){
 Object.assign(el.style,{left:p.x+'px',top:p.y+'px',width:p.w+'px',height:p.h+'px'})
}
let cancelPaneGesture=null
function pointerGesture(start,move,done){
 cancelPaneGesture?.()
 const id=start.pointerId,owner=start.currentTarget
 function drag(e){if(e.pointerId===id)move(e)}
 function end(e){if(e.pointerId===id)finish(e)}
 function escape(e){if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel()}}
 function cancel(){finish(null)}
 function finish(e){
  cancelPaneGesture=null
  window.removeEventListener('pointermove',drag,true)
  window.removeEventListener('pointerup',end,true)
  window.removeEventListener('pointercancel',cancel,true)
  window.removeEventListener('blur',cancel)
  window.removeEventListener('keydown',escape,true)
  if(owner.hasPointerCapture(id))owner.releasePointerCapture(id)
  done(e)
 }
 cancelPaneGesture=cancel
 if(start.isTrusted)owner.setPointerCapture(id)
 window.addEventListener('pointermove',drag,true)
 window.addEventListener('pointerup',end,true)
 window.addEventListener('pointercancel',cancel,true)
 window.addEventListener('blur',cancel)
 window.addEventListener('keydown',escape,true)
}
function paneDrag(el,id){
 el.onpointerdown=e=>{
  if(e.button!==0||!e.isPrimary||e.target.closest('button,input')||el.classList.contains('renaming')||floating.has(id))return
  const stage=$('stage')
  let preview,ghost,hover,frame=0
  function plan(ev){
   const b=stage.getBoundingClientRect()
   let tree=leafIds(layout).includes(active)&&!zoom?layout:active
   if(tree===id)tree=[previous,...order].find(k=>k!==id&&runtime.has(k)&&!floating.has(k))
   return snapPlan(tree,id,ev.clientX-b.left,ev.clientY-b.top,b.width,b.height,ev.shiftKey)
  }
  function tabAt(ev){return document.elementFromPoint(ev.clientX,ev.clientY)?.closest('.tab')}
  function show(ev){
   const p=plan(ev)
   preview.hidden=!p
   if(p){position(preview,p.rect);preview.firstChild.textContent=p.title}
   ghost.style.transform='translate('+Math.max(0,Math.min(innerWidth-ghost.offsetWidth,ev.clientX+14))+'px,'+Math.max(0,ev.clientY-36)+'px)'
   hover?.classList.remove('tabTarget')
   hover=tabAt(ev);hover?.classList.add('tabTarget')
  }
  pointerGesture(e,ev=>{
   if(!preview){
    if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<6)return
    lastTap.id=''
    preview=node('div','snapPreview');preview.append(node('span'));preview.hidden=true;stage.append(preview)
    ghost=node('div','paneGhost',titleOf(runtime.get(id).s));document.body.append(ghost)
    document.body.classList.add('dragPane')
   }
   cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>show(ev))
  },ev=>{
   if(!preview)return
   cancelAnimationFrame(frame);preview.remove();ghost.remove()
   hover?.classList.remove('tabTarget');document.body.classList.remove('dragPane')
   // The click that follows pointerup must not select or rename the old tab.
   const block=click=>{click.preventDefault();click.stopImmediatePropagation()}
   window.addEventListener('click',block,true)
   setTimeout(()=>window.removeEventListener('click',block,true),0)
   if(!ev||!runtime.has(id)||overview)return
   const p=plan(ev),tab=tabAt(ev)
   if(p){layout=p.tree;zoom='';select(id)}
   else if(tab)reorder(id,tab.dataset.workId)
   else if(ev.clientX<0||ev.clientY<0||ev.clientX>=innerWidth||ev.clientY>=innerHeight)detach(runtime.get(id),true)
  })
 }
}
let resizing=false
function resizePane(d,e){
 if(e.button!==0||resizing)return
 e.preventDefault()
 const {t,side,n,len,low,high}=d.bar,old=t.ratio
 const axis=side?'clientX':'clientY'
 const cursor=side?'col-resize':'row-resize'
 let frame=0,timer=0
 resizing=true;d.classList.add('moving');document.body.style.cursor=cursor
 function move(ev){
  const size=Math.max(low,Math.min(high,n+ev[axis]-e[axis]))
  const snap=[1/3,2/3].find(r=>len*r>=low&&len*r<=high&&Math.abs(size-len*r)<8)
  t.ratio=ev[axis]===e[axis]?old:(snap??size/len)
  if(snap)d.dataset.snap=snap===1/3?'1/3':'2/3'
  else delete d.dataset.snap
  if(!frame)frame=requestAnimationFrame(()=>{frame=0;paintPanes()})
  clearTimeout(timer)
  timer=setTimeout(()=>{for(const r of runtime.values())if(r.box.clientWidth)fitTerminal(r)},90)
 }
 pointerGesture(e,move,ev=>{
  if(ev)move(ev);else t.ratio=old
  clearTimeout(timer);cancelAnimationFrame(frame)
  resizing=false;delete d.dataset.snap;d.classList.remove('moving');document.body.style.cursor=''
  paintPanes();if(ev)save();focus()
 })
}
function paintPanes(){
 const stage=$('stage'),ids=leafIds(layout)
 const multi=ids.length>1&&ids.includes(active)&&!zoom
 const visible=multi?ids:[active]
 for(const [id,r] of runtime){
  r.box.classList.toggle('on',visible.includes(id)&&!floating.has(id))
  if(!multi&&r.box.style.inset)r.box.style.removeProperty('inset')
 }
 $('docked').hidden=!floating.has(active)
 $('zoomout').hidden=!zoom
 for(const el of stage.querySelectorAll('.paneLabel'))if(!multi||!ids.includes(el.dataset.pane))el.remove()
 const existing=[...stage.querySelectorAll('.divider')]
 if(!multi){existing.forEach(el=>el.remove());return}
 const W=stage.clientWidth,H=stage.clientHeight
 const {panes,bars}=paneRects(layout,W,H)
 for(const [id,{x,y,w,h}] of panes){
  const r=runtime.get(id)
  if(!r)continue
  let bar=r.paneBar
  if(!bar){
   bar=r.paneBar=node('div','paneLabel')
   bar.dataset.pane=id
   bar.append(node('i'),node('span'),ib('close','移出分割，保留分頁',()=>{
    layout=without(layout,id);select(active===id?leafIds(layout)[0]||id:active)
   }))
   bar.title='拖曳重新排列 · 雙擊放大或還原'
   bar.onclick=()=>{if(doubleTap('pane:'+id))toggleZoom(id);else if(active!==id)select(id)}
   paneDrag(bar,id)
  }
  if(!bar.isConnected)stage.append(bar)
  bar.classList.toggle('selected',active===id)
  bar.firstChild.className='dot '+r.state
  const title=label(r.host)+' / '+titleOf(r.s)
  if(bar.children[1].textContent!==title)bar.children[1].textContent=title
  position(bar,{x,y,w,h:28})
  r.box.style.inset=(y+33)+'px '+(W-x-w+3)+'px '+(H-y-h+4)+'px '+(x+9)+'px'
  if(!resizing)fitTerminal(r)
 }
 bars.forEach((b,i)=>{
  const d=existing[i]||node('div')
  if(!existing[i]){
   d.title='拖曳可吸附至 1/3 或 2/3 · 雙擊均分'
   d.onpointerdown=e=>resizePane(d,e)
   d.ondblclick=()=>{d.bar.t.ratio=.5;paintPanes();save();focus()}
   stage.append(d)
  }
  d.bar=b
  d.className='divider '+b.t.dir+(d.classList.contains('moving')?' moving':'')
  position(d,b)
 })
 existing.slice(bars.length).forEach(el=>el.remove())
}
function splitDialog(id){
 const dialog=$('splitDialog'),choices=$('splitChoices')
 choices.replaceChildren()
 const origin=runtime.get(id)
 $('splitTitle').textContent='分割 · '+titleOf(origin.s)
 for(const [key,dir,count] of [['columnsPreset','x',2],['rowsPreset','y',2],['thirdColumns','x',3],['thirdRows','y',3],['gridPreset','grid',4]]){
  const btn=$(key)
  // Keep visible sessions first, then fill from open tabs without reconnecting.
  const visible=leafIds(layout)
  const chosen=[...new Set([id,...visible,...order])].filter(k=>runtime.has(k)&&!floating.has(k)).slice(0,count)
  const ids=order.filter(k=>chosen.includes(k))
  btn.disabled=ids.length<count||!ids.includes(id)
  btn.title=btn.disabled?'請先在主視窗開啟 '+count+' 個分頁':ids.map(k=>titleOf(byId(k))).join(' · ')
  btn.onclick=()=>{
   if(ids.some(k=>!runtime.has(k)||floating.has(k)))return
   dialog.close()
   if(count===4)layout=fourPanes(ids)
   else if(count===3)layout={a:ids[0],b:joinPanes(ids[1],ids[2],dir),dir,ratio:1/3}
   else layout=joinPanes(ids[0],ids[1],dir)
   zoom='';select(id)
  }
 }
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
 paneDrag(el,s.id)
}
function detach(r,dropped=false){
 if(!r||r.state!=='live'){warn('請先連線再移到獨立視窗');return}
 const id=r.s.id
 detaching.add(id)
 send('detach',{id,name:dropped?'drop':'menu',data:label(r.host)+' / '+titleOf(r.s)})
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
  const next=active===m.id&&(leafIds(layout)[0]||order.find(k=>!floating.has(k)))
  if(next)select(next)
  else{render();save();fitTerminal(current())}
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

