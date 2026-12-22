'use strict'
Object.assign(paths,{pin:'M8 3h8l-1 7 4 4H5l4-4zM12 14v7',config:'M3 20l5-1 13-13-4-4L4 15zM14 5l4 4',focus:'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6'})
const statsByHost=new Map()
const agentStates={active:'已辨識',waiting:'等確認',running:'執行中',done:'已完成',failed:'錯誤',idle:'待命',ended:'已退出'}
const prettyTool=t=>t==='claude'?'Claude':'Codex'
function aiShort(a){return agentStates[a.state]||''}
function aiLabel(a){
 if(a.state==='active')return prettyTool(a.tool)+' · 已辨識'
 const d=Math.max(0,Math.floor(((a.state==='running'?Date.now()/1000:a.at)-a.start)||0))
 return prettyTool(a.tool)+' · '+aiShort(a)+(d?' '+(d>=60?Math.floor(d/60)+'m':d+'s'):'')
}
function termOptions(){
 return {fontFamily:prefs.family||'Consolas, "Microsoft JhengHei UI", monospace',fontSize:prefs.font,lineHeight:prefs.spacing||1,cursorStyle:prefs.cursor||'block'}
}
function applyTools(){
 for(const r of runtime.values()){
  r.term.options=termOptions()
  mirror(r,{options:termOptions(),autoCopy:!!prefs.autoCopy})
 }
 layoutChanged();save()
 send('tray',{data:prefs.tray?'yes':'no'})
 updateFooter()
}
function changeFont(delta){
 prefs.font=Math.min(28,Math.max(10,prefs.font+delta));$('font').value=prefs.font
 applyTools()
}
function findOpen(){
 if(!current()||overview)return
 $('findBar').hidden=false;$('needle').focus();$('needle').select()
}
function searchText(reverse=false){
 const query=$('needle').value,r=current()
 if(!r)return
 if(!query){r.search.clearDecorations();$('matches').textContent='';return}
 const opts={decorations:{matchBackground:'#784423',activeMatchBackground:'#c46b2b',matchOverviewRuler:'#aa6633',activeMatchColorOverviewRuler:'#ffac6a'}}
 const ok=reverse?r.search.findPrevious(query,opts):r.search.findNext(query,opts)
 if(!ok)$('matches').textContent='沒有結果'
}
function clearFind(){
 $('findBar').hidden=true;current()?.search.clearDecorations();$('matches').textContent=''
}
function terminalTools(r){
 const t=r.term
 r.search=new SearchAddon.SearchAddon()
 r.serializer=new SerializeAddon.SerializeAddon()
 t.loadAddon(r.search);t.loadAddon(r.serializer)
 r.search.onDidChangeResults(e=>{if(current()===r)$('matches').textContent=(e.resultIndex+1)+' / '+e.resultCount})
 t.loadAddon(new WebLinksAddon.WebLinksAddon((e,url)=>{if(e.ctrlKey)send('url',{data:url})}))
 r.box.addEventListener('pointerdown',()=>{
  if(current()!==r&&r.s)select(r.s.id)
 },true)
 r.box.oncontextmenu=e=>{
  e.preventDefault()
  if(t.hasSelection()){send('copy',{data:t.getSelection()});t.clearSelection()}
  else if(writable(r))send('paste',{id:r.id})
 }
 r.historyReply=bindSelectionCopy(t,()=>prefs.autoCopy&&current()===r&&!overview&&!floating.has(r.s.id),
  data=>send('copy',{data}),seq=>requestSelectionHistory(r,seq),warn,()=>{if(writable(r))send('paste',{id:r.id})})
 r.box.addEventListener('wheel',e=>{
  if(e.ctrlKey){e.preventDefault();e.stopPropagation();changeFont(e.deltaY<0?1:-1)}
 },{passive:false,capture:true})
}
function requestSelectionHistory(r,seq){
 if(!r.id||r.state!=='live'||r.s.direct)return false
 send('files',{id:r.id,data:JSON.stringify({op:'selectionHistory',seq})})
 return true
}
function toggleFocus(){
 document.body.classList.toggle('zen');layoutChanged();focus()
}
function setupTools(){
 prefs.confirmPaste??=true
 prefs.idleMinutes??=0
 $('confirmPaste').checked=prefs.confirmPaste
 $('confirmPaste').onchange=e=>{
  prefs.confirmPaste=e.target.checked;send('confirmPaste',{data:prefs.confirmPaste?'on':'off'});save()
 }
 $('idleMinutes').value=String(prefs.idleMinutes)
 $('idleMinutes').onchange=e=>{prefs.idleMinutes=+e.target.value;send('idle',{rows:prefs.idleMinutes});save()}
 $('hello').checked=!!prefs.hello
 $('hello').onchange=()=>{$('hello').checked=!!prefs.hello;send('hello')}
 $('lockNow').onclick=()=>{$('prefs').close();send('lock')}
 Object.assign(prefs,{metrics:prefs.metrics??true,tracking:prefs.tracking??true,alerts:prefs.alerts??true})
 for(const id of ['focusMode','split','find','sessionTools','aiButton','zoomout']){
  $(id).append(icon(({focusMode:'focus',split:'panes',find:'search',sessionTools:'more',aiButton:'terminal',zoomout:'home'})[id]))
 }
 $('split').onclick=()=>splitDialog(active)
 $('zoomout').onclick=()=>toggleZoom(active)
 $('sessionTools').onclick=e=>sessionMenu(e,current())
 $('focusMode').onclick=toggleFocus
 $('aiButton').onclick=()=>aiDialog(current())
 $('docked').onclick=()=>send('dock',{id:active})
 $('find').onclick=findOpen
 $('findNext').onclick=()=>searchText()
 $('findPrev').onclick=()=>searchText(true)
 $('findClose').onclick=()=>{clearFind();focus()}
 $('needle').oninput=()=>searchText()
 $('needle').onkeydown=e=>{if(e.key==='Enter')searchText(e.shiftKey);if(e.key==='Escape')$('findClose').click()}
 for(const k of ['autoCopy','tray','metrics','tracking','alerts','family','spacing','cursor']){
  const el=$(k),check=el.type==='checkbox'
  if(check)el.checked=!!prefs[k];else if(prefs[k])el.value=prefs[k]
  el.onchange=()=>{
   prefs[k]=check?el.checked:k==='spacing'?+el.value:el.value
   applyTools()
   if(k==='metrics'||k==='tracking'){statsByHost.clear();pulse();updateFooter()}
  }
 }
 for(const d of document.querySelectorAll('dialog.tool')){
  d.querySelector('.dismiss').append(icon('close'))
  d.querySelector('.dismiss').onclick=()=>d.close()
  d.onclose=focus
 }
 const newline=node('label','','終端換行')
 newline.append(node('kbd','','Shift + Enter / Ctrl + Enter'))
 $('shortcuts').append(newline)
 for(const [name,keys] of [['新增 tmux 或 SSH','Ctrl + Shift + T'],['遠端檔案','Ctrl + Shift + E'],['編輯名稱與備註','F2'],['搜尋終端','Ctrl + F'],['網址','Ctrl + 點擊'],['縮放終端字體','Ctrl + 滾輪'],['專注模式','F11 / Esc'],['分割或移出視窗','分頁右鍵']]){
  const line=node('label','',name);line.append(node('kbd','',keys));$('shortcuts').append(line)
 }
 window.addEventListener('keydown',e=>{
  if(overview||!current()||e.target.closest?.('#files,.tabNameInput')||document.querySelector('dialog[open],:popover-open'))return
  let fn
  if(e.key==='F2')fn=()=>editSession(current().s)
  if(e.key==='F11'||(e.key==='Escape'&&document.body.classList.contains('zen')&&$('findBar').hidden))fn=toggleFocus
  if(e.ctrlKey&&e.code==='KeyF')fn=findOpen
  if(fn){e.preventDefault();e.stopImmediatePropagation();fn()}
 },true)
 window.addEventListener('focus',()=>{if(current()?.s.unread&&!overview){current().s.unread=false;render();save()}})
 setupConnections()
 if(test)setInterval(pulse,3000)
 setInterval(()=>{
  for(const el of document.querySelectorAll('.aiState.running')){
   const a=byId(el.dataset.job)?.ai
   if(a&&el.closest('.item'))el.textContent=aiLabel(a)
  }
 },1000)
 applyTools()
}
function pulse(only){

 const seen=new Set()
 for(const r of runtime.values()){
  if((only&&r.host!==only)||!r.id||r.state!=='live'||r.s.direct||seen.has(r.host))continue
  seen.add(r.host)
  const at=Date.now()
  recordProbe(r.host,at)
  send('pulse',{id:r.id,data:(prefs.metrics?'m':'-')+(prefs.tracking?'a':'-')+' '+at})
 }
 showConnections()
}
function updateFooter(){
 const r=current(),el=$('metricsText')
 if(!r||!prefs.metrics||r.s.direct||r.state!=='live'){el.textContent='';return}
 const v=statsByHost.get(r.host)
 el.textContent=v?.text&&Date.now()-v.time<12000?v.text:''
 el.title=el.textContent
}
function metrics(h,d){
 const old=statsByHost.get(h)||{},s=d.stats||{},a=old.stats,dt=d.at-old.at
 let text=[]
 if(old.ms!=null)text.push(old.ms+' ms')
 if(a&&s.total>a.total)text.push('CPU '+Math.round(100*(1-(s.idle-a.idle)/(s.total-a.total)))+'%')
 if(s.ram)text.push('RAM '+(s.used/1048576).toFixed(1)+'/'+(s.ram/1048576).toFixed(1)+'G')
 if(s.gpu!=null)text.push('GPU '+s.gpu+'%')
 if(a&&dt>0&&s.rx>=a.rx&&s.tx>=a.tx)text.push('↑'+Math.round((s.tx-a.tx)/dt/1024)+' ↓'+Math.round((s.rx-a.rx)/dt/1024)+' KiB/s')
 statsByHost.set(h,{...old,...d,text:text.join('   '),time:Date.now()});updateFooter()
}
let editingAI=null
function receiveEvent(r,m){
 if(m.name==='P'){
  answerProbe(r.host,Number(m.data))
  showConnections()
  const old=statsByHost.get(r.host)||{}
  old.ms=Math.max(0,Date.now()-Number(m.data));statsByHost.set(r.host,old);return
 }
 let d
 try{d=JSON.parse(new TextDecoder().decode(decodeBytes(m.data)))}catch{return}
 if(m.name==='F'){
  if(typeof d.seq==='string'&&d.seq.startsWith('selection-')){
   if(floating.has(r.s.id))mirror(r,{historyReply:d})
   else r.historyReply?.(d)
  }else fileReply(r,d)
  return
 }
 if(m.name==='H'){
  const text=d.ok?(d.enabled?'已啟用。請重開 AI 工具並確認 Hook 信任設定。':'已停用。')+' '+d.path:'設定失敗 · '+d.error
  if($('aiDialog').open&&editingAI===r)$('hookResult').textContent=text;else warn(text)
  return
 }
 if(m.name==='R'&&r.s.pendingResume){
  r.s.key=d.key;r.s.name=d.name;delete r.s.pendingResume;save();render();return
 }
 if(m.name!=='M')return
 if(prefs.metrics)metrics(r.host,d)
 let changed=false
 for(const [id,info] of Object.entries(d.sessions||{})){
  const target=links.get(id)
  if(!target?.s||r.host!==target.host)continue
  const s=target.s
  if('attached' in info&&syncShell(target,info.attached))changed=true
  if(info.cwd&&info.cwd!==s.cwd){s.cwd=info.cwd;changed=true}
  if(!prefs.tracking)continue
  const a=info.ai
  const detected=info.detected||a?.tool||'none'
  const unresolved=!a&&detected!=='none'
  if(target.unresolved!==unresolved){target.unresolved=unresolved;changed=true}
  if(target.detected!==detected){target.detected=detected;changed=true}
  if(!a&&s.ai&&s.ai.state==='active'&&detected==='none'){
   s.ai.state='ended';s.ai.at=d.at;changed=true
  }
  if(!prefs.tracking||!a||!['codex','claude'].includes(a.tool)||!agentStates[a.state]||!a.sid||!a.cwd||!d.user)continue
  if(s.ai?.at===a.at&&s.ai.sid===a.sid&&s.ai.state===a.state&&s.ai.cwd===a.cwd)continue
  const before=s.ai
  s.ai={tool:a.tool,user:d.user,at:a.at,start:a.start,cwd:a.cwd,sid:a.sid,state:a.state,source:a.source||'hook'}
  changed=true
  if(['done','waiting','failed'].includes(a.state)&&(!before||before.state!==a.state||before.start!==a.start)&&d.at-a.at<30){
   s.unread=active!==s.id||overview||!document.hasFocus()
   if(s.unread&&prefs.alerts)send('alert',{id:s.id,data:(label(target.host)+' / '+titleOf(s)+' · '+aiLabel(a)).slice(0,220)})
  }else if(a.state==='running')s.unread=false
 }
 if(changed){save();render()}
 if(changed&&$('aiDialog').open&&editingAI?.host===r.host)paintConversation(editingAI)
}
function paintConversation(r){
 const a=r.s.ai
 const reason=r.detected
 const notes={ambiguous:'這個分頁有多個對話，無法確認目前使用哪一個。',none:'目前沒有偵測到 Codex 或 Claude Code。',unavailable:'目前無法讀取遠端程序資訊。',codex:'已偵測到 Codex，等待可核對的對話 ID。',claude:'已偵測到 Claude Code，等待可核對的對話 ID。'}
 const live=r.state==='live'
 const status=!prefs.tracking?'自動辨識已關閉，可在偏好設定開啟。':!live?'分頁未連線。':notes[reason]||'正在辨識此分頁的 AI 工具…'
 const stale=live&&(!prefs.tracking||!reason||reason==='ambiguous'||reason==='unavailable'||(a&&reason!==a.tool&&reason!=='none')||r.unresolved)
 const area=$('conversation')
 area.replaceChildren()
 if(!a||stale)area.append(node('p','',status))
 if(a&&!stale){
  const last=!live||reason==='none'||a.state==='ended'
  area.append(node('strong','',prettyTool(a.tool)+' · '+(last?'上次的對話':aiShort(a))))
  for(const [k,v] of [['主機',a.user+' @ '+label(r.host)],['目錄',a.cwd],['對話 ID',a.sid]]){
   const row=node('div','aiDetail');row.append(node('span','',k),node('code','',v));area.append(row)
  }
 }
 $('resumeAI').hidden=!a||!!stale
 $('resumeAI').disabled=!a||!!stale
}
function aiDialog(r){
 if(!r||!r.s||r.s.direct){warn('AI 整合需要共用 SSH 連線');return}
 editingAI=r
 $('aiTitle').textContent=titleOf(r.s)+' · AI'
 $('hookOptions').open=false
 paintConversation(r)
 pulse(r.host)
 $('hookResult').textContent=r.state==='live'?'':'設定 Hook 需要已連線的分頁。'
 for(const b of document.querySelectorAll('[data-hook]')){
  b.disabled=r.state!=='live'
  b.onclick=()=>{
   if(!r.id||r.state!=='live')return
   $('hookResult').textContent=''
   send('hooks',{id:r.id,data:b.dataset.hook})
  }
 }
 $('resumeAI').onclick=()=>{
  const a=r.s.ai
  if(!a||$('resumeAI').disabled)return
  $('aiDialog').close()
  const s={id:uid(),name:'Resume',alias:titleOf(r.s)+' · 恢復',pendingResume:{tool:a.tool,sid:a.sid,user:a.user,cwd:a.cwd}}
  r.host.sessions.push(s);openSession(s)
 }
 $('aiDialog').showModal()
}
