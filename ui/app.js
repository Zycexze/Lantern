'use strict'
const $=id=>document.getElementById(id), bridge=window.chrome.webview
const send=(op,data={})=>bridge.postMessage({op,...data})
const tree=$('tree'),tabs=$('tabs'),dlg=$('dlg'),notice=$('notice')
const links=new Map(),queue=[],runtime=new Map()
let hosts=[],order=[],active='',previous='',scan,editing,found=[],serial=0,test=false,restoreTest=false,toastTimer
const items=()=>hosts.flatMap(h=>h.sessions)
const byId=id=>items().find(s=>s.id===id)
const owner=s=>hosts.find(h=>h.sessions.includes(s))
const current=()=>runtime.get(active)
const uid=()=>crypto.randomUUID()
const label=h=>h.host+(h.port?' :'+h.port:'')
const stateText={connecting:'正在連線',live:'已連線',waiting:'等待重試',queued:'等待連線',missing:'找不到原工作',paused:'已暫停',failed:'連線失敗',closed:'已分離'}
function node(tag,cls='',text='',click){
 const el=document.createElement(tag);el.className=cls;el.textContent=text
 if(click)el.onclick=e=>{e.stopPropagation();click()}
 return el
}
function button(text,title,fn){const b=node('button','',text,fn);b.title=title;return b}
function warn(text){
 $('toast').textContent=text;$('toast').hidden=false
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2500)
}
let workspaceReady=false,sessionLocked=false
function save(){
 if(workspaceReady)send('save',{data:JSON.stringify({hosts,order,active,layout,prefs,connectionEvents})})
}
function focus(){
 if(document.activeElement?.closest('#files'))return
 if(dlg.open){if(scan?.id)scan.term.focus();return}
 if(!overview&&!floating.has(active)&&!document.querySelector('dialog[open]'))current()?.term.focus()
}
function render(){
 window.syncExplorer?.()
 document.body.classList.toggle('overview',overview)
 $('empty').hidden=!overview
 for(const k in titleFor)$(k).classList.toggle('picked',overview&&k===page)
 $('sessionCount').textContent=order.length
 $('restore').disabled=!order.length
 $('back').hidden=!overview||!active
 const query=$('search').value.toLowerCase().trim()
 const liveHosts=connectedHosts()
 $('quickTmux').hidden=!liveHosts.length
 tree.replaceChildren()
 const renaming=tabs.querySelector('.tab.renaming:has(.tabNameInput)')
 const keepName=renaming&&renaming.dataset.workId===active&&!overview
 if(!keepName)tabs.replaceChildren()
 for(const h of hosts){
  if(!h.sessions.length)continue
  const visible=h.sessions.filter(s=>[label(h),s.name,s.alias,s.note,s.cwd].join(' ').toLowerCase().includes(query))
  if(query&&!visible.length&&!label(h).toLowerCase().includes(query))continue
  const host=node('div','host','',()=>chooseHost(h))
  const collapse=ib(h.fold?'right':'down','展開或收合',()=>{h.fold=!h.fold;render();save()})
  host.append(collapse,node('span','',label(h)),ib('plus','新增 tmux 或 SSH',()=>liveHosts.includes(h)?quickSession(h):manage(h)),ib('more','管理與匯入工作',()=>manage(h)))
  host.title=label(h);tree.append(host)
  if(h.fold&&!query)continue
  for(const s of visible){
   const state=runtime.get(s.id)?.state||'closed'
   const row=node('div','item'+(s.id===active?' selected':''),'',()=>openSession(s))
   row.title=s.name+' · '+stateText[state]
   row.append(node('i','dot '+state),node('span','',titleOf(s)))
   if(!runtime.has(s.id)){
    row.append(ib('close','從本機清單移除',()=>{
     if(confirm('從本機清單移除 '+s.name+'？遠端工作會保留。')){
      h.sessions=h.sessions.filter(x=>x!==s);save();render()
     }
    }))
   }else{
    const up=['connecting','queued','live','waiting'].includes(state)
    row.append(ib(up?'pause':'reload',up?'暫停連線':'接回',()=>up?pause(s):enqueue(runtime.get(s.id))))
   }
   decorate(row,s,false);tree.append(row)
  }
 }
 if(!tree.children.length){
  const blank=node('div','noWork',query?'沒有相符的工作':'開啟的終端會顯示在這裡')
  blank.prepend(icon('terminal'));tree.append(blank)
 }
 if(overview){notice.hidden=true;$('docked').hidden=true;document.querySelectorAll('.divider,.paneLabel').forEach(el=>el.remove());paintHome();return}
 paintPanes();updateFooter();showConnections()
 if(!keepName)for(const id of order){
  const s=byId(id),r=runtime.get(id)
  const tab=node('div','tab'+(active===id?' selected':''),'',()=>select(id))
  tab.title=label(owner(s))+' / '+s.name
  const caption=node('span','caption')
  caption.append(node('em','',label(r.host)),node('b','',titleOf(s)))
  tab.append(node('i','dot '+r.state),caption,ib('close',s.shell?'關閉 Shell':'關閉分頁，保留遠端工作',()=>closeTab(id)))
  if(active===id){
   const rename=ib('config','重新命名',()=>renameTab(tab,s))
   rename.className='renameButton'
   tab.insertBefore(rename,tab.lastChild)
  }
  decorate(tab,s,true);tabs.append(tab)
 }
 tabs.querySelector('.selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
 const r=current()
 $('status').textContent=hosts.length+' 台主機　·　'+[...runtime.values()].filter(t=>t.state==='live').length+' / '+order.length+' 已連線'
 $('detail').textContent=r?label(r.host)+'  /  '+titleOf(r.s)+(r.s.shell?' · 斷線後開新 Shell':'')+'　·　'+(r.auth&&r.state==='connecting'?'等待 SSH 驗證':stateText[r.state]):'OpenSSH   /   tmux'
 notice.replaceChildren();notice.hidden=!r||r.state==='live'||(r.state==='connecting'&&(!r.slow||r.auth))
 if(!notice.hidden){
  notice.append((r.message||stateText[r.state])+'　')
  if(r.s.ai)notice.append(button('恢復對話','',()=>aiDialog(r)))
  if(r.state==='connecting')notice.append(button('輸入 SSH 驗證','',()=>{r.auth=true;pump();focus()}))
  else if(r.state==='queued'){
   const login=[...runtime.values()].find(x=>x.host===r.host&&x.state==='connecting')
   if(login)notice.append(button('前往登入分頁','',()=>select(login.s.id)))
   notice.append(button('暫停','',()=>pause(r.s)))
  }
  else if(r.state==='missing')notice.append(button('重掃主機','',()=>manage(r.host)))
  else {
   notice.append(button(r.s.shell?'開新 Shell':'重新接回','',()=>enqueue(r)))
   if(r.state==='failed')notice.append(button('原生 SSH','不用 Python 或 tmux',()=>openShell(r.host,true)))
  }
 }
}
function chooseHost(h){
 const s=h.sessions.find(s=>s.id===h.last)||h.sessions[0]
 if(s)openSession(s);else manage(h)
}
function select(id){
 if(id!==active){current()?.cancelIME?.();clearFind();if(zoom!==id)zoom=''}
 if(byId(id))byId(id).unread=false
 if(innerWidth<=800)document.body.classList.add('compact')
 overview=!id
 document.body.classList.toggle('overview',overview)
 if(overview){page='overview';mode=hosts.length?'mine':'from'}
 if(id!==active){current()?.term.blur();previous=active;active=id}
 $('search').value=''
 const r=current()
 if(r){r.host.last=id;r.host.lastUsed=Date.now();r.host.fold=false}
 render();fitTerminal(r);save();focus()
}
function openSession(s){
 if(!runtime.has(s.id)){
  mount(s);select(s.id);enqueue(current())
 }else select(s.id)
}
function openShell(h,direct=false){
 if(dlg.open)dlg.close()
 if(!hosts.includes(h))hosts.push(h)
 marked.delete(h.host)
 let n=1
 while(h.sessions.some(x=>x.name==='SSH '+n))n++
 const s={id:uid(),name:'SSH '+n,shell:true,direct}
 h.sessions.push(s);openSession(s)
}
function release(r,kind='close'){
 r.retryPending=false
 if(r.s)recordConnection(r,kind)
 r.files?.disconnected()
 clearTimeout(r.authTimer)
 clearTimeout(r.timer)
 if(r.id){links.delete(r.id);send('stop',{id:r.id});r.id=null}
 const i=queue.indexOf(r);if(i>=0)queue.splice(i,1)
}
function pause(s){
 const r=runtime.get(s.id);release(r,'pause');s.paused=true;r.state='paused';r.message=''
 save();render();pump()
}
function closeTab(id,checked=false){
 const files=runtime.get(id)?.files
 if(!checked&&files&&!files.canClose())return
 files?.dispose()
 if(floating.has(id)||detaching.has(id))send('dock',{id})
 floating.delete(id);detaching.delete(id)
 layout=without(layout,id);zoom=''
 const r=runtime.get(id),at=order.indexOf(id)
 if(active===id)r.term.blur()
 release(r);runtime.delete(id);order.splice(at,1)
 if(r.s.shell&&!r.s.ai&&!r.s.alias&&!r.s.note&&!r.s.pin)r.host.sessions=r.host.sessions.filter(x=>x!==r.s)
 r.term.dispose();r.box.remove()
 select(id===active?(order[at]||order.at(-1)||''):active);pump()
}
function writable(r){
 if(!r?.id)return false
 if(dlg.open)return r===scan
 return !overview&&!floating.has(active)&&current()===r&&(r.state==='live'||(r.state==='connecting'&&r.auth))
}
function terminal(box,isScan=false){
 const term=new Terminal({fontFamily:'Consolas, "Microsoft JhengHei UI", monospace',fontSize:isScan?14:prefs.font,
  theme:{background:'#101010',foreground:'#dedede',cursor:'#ffac6a',selectionBackground:'#454545'},
  cursorBlink:false,scrollback:isScan?250:2000,allowProposedApi:true,windowsPty:{backend:'conpty',buildNumber:22621}})
 const fit=new FitAddon.FitAddon();term.loadAddon(fit);term.open(box);fit.fit()
 const r={term,fit,box,tries:0}
 if(!isScan){term.options=termOptions();terminalTools(r);r.cancelIME=bindIME(term)}
 term.onData(data=>{
  if(!writable(r))return
  send('input',{id:r.id,data})
  if(r.shellName&&r.state==='live'&&data==='\r')schedulePulse(r.host)
 })
 term.onResize(({cols,rows})=>{if(r.id)send('resize',{id:r.id,cols,rows})})
 term.attachCustomKeyEventHandler(e=>{
  if(clipboardKey(term,e,data=>send('copy',{data}),()=>{if(writable(r))send('paste',{id:r.id})}))return false
  return !(e.ctrlKey&&(e.key==='Tab'||e.shiftKey&&['KeyK','KeyP'].includes(e.code)))
 })
 return r
}
function mount(s){
 const box=node('div','term on');$('stage').append(box)
 const r=terminal(box);box.classList.remove('on')
 Object.assign(r,{s,host:owner(s),state:'paused'});order.push(s.id);runtime.set(s.id,r)
 if(s.pin)order.sort((i,j)=>Number(!!byId(j).pin)-Number(!!byId(i).pin))
}
function connect(r,op,name=''){
 if(r!==scan){
  const retry=r.retryPending
  r.retryPending=false
  if(!retry)r.tries=0
  recordConnection(r,retry?'retry':op==='direct'?'direct':'opening',{attempt:r.tries})
  if(r.box.clientWidth)fitTerminal(r)
  else if(current())r.term.resize(current().term.cols,current().term.rows)
 }
 const id=r.id=String(++serial);links.set(id,r)
 r.detected=null;r.unresolved=false;r.shellName=op==='shell'?r.s.name:null
 r.raw='';r.decoder=new TextDecoder();r.message='';r.term.reset()
 send(op,{id,host:r.host.host,port:r.host.port,cols:r.term.cols,rows:r.term.rows,key:op==='shell'?r.s.id:r.s?.key,name,data:op==='resume'?JSON.stringify(r.s.pendingResume):undefined})
}
function enqueue(r){
 if(!r||['live','connecting','queued'].includes(r.state))return
 clearTimeout(r.timer);r.message='';r.state='queued'
 if(r.s.paused){r.s.paused=false;save()}
 queue.push(r);pump()
}
function pump(){
 if(sessionLocked)return
 let n=0;const counts=new Map()
 for(const r of runtime.values())if(r.state==='connecting'){
  if(!r.auth)n++
  counts.set(r.host,(counts.get(r.host)||0)+1)
 }
 while(n<4){
  const i=queue.findIndex(r=>!counts.has(r.host))
  if(i<0)break
  const r=queue.splice(i,1)[0]
  r.state='connecting';r.auth=false;r.slow=false
  r.authTimer=setTimeout(()=>{r.slow=true;if(r.state==='connecting')render()},2500)
  connect(r,r.s.pendingResume?'resume':r.s.direct?'direct':r.s.shell?'shell':'attach')
  if(r.s.direct){r.state='live';clearTimeout(r.authTimer);continue}
  n++;counts.set(r.host,(counts.get(r.host)||0)+1)
 }
 render()
}
function restore(){
 for(const id of [active,...order]){
  const r=runtime.get(id)
  if(r&&!r.s.paused&&!['missing','failed'].includes(r.state))enqueue(r)
 }
}
function exit(r,code,error){
 r.files?.disconnected()
 clearTimeout(r.authTimer)
 r.id=null
 if(r===scan){finishScan(r,code,error);return}
 mirror(r,{status:'連線已結束，請收回主視窗重新連線'})
 if(r.s.pendingResume){r.state='failed';r.message='對話恢復失敗';r.s.paused=true;save();pump();return}
 if(!r.s.shell&&(code===42||r.raw.includes('LTN_MISSING')))r.state='missing'
 else if(r.s.shell&&code===255){r.state='paused';r.message='SSH 已中斷，原本的 Shell 無法接回'}
 else if(code===0){r.state='paused';r.s.paused=true;save()}
 else if(error||code!==255||/permission denied|host key verification failed|identification has changed|bad configuration|too many authentication/i.test(r.raw)){
  r.state='failed';r.message=error||'連線失敗，請檢查上方訊息'
 }else{
  const delay=Math.min(30,2**Math.min(r.tries++,5))
  r.state='waiting';r.message='連線中斷，'+delay+' 秒後重試'
  r.timer=setTimeout(()=>{r.retryPending=true;enqueue(r)},delay*1000+Math.random()*300)
 }
 pump()
}
function decodeBytes(encoded){
 const raw=atob(encoded),bytes=new Uint8Array(raw.length)
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
 return bytes
}
function schedulePulse(host){
 clearTimeout(host._scanTimer)
 Object.defineProperty(host,'_scanTimer',{value:setTimeout(()=>pulse(host),350),configurable:true})
}
function consume(r,m){
 let bytes=decodeBytes(m.data)
 if(r.state!=='live'){
  r.raw=(r.raw+r.decoder.decode(bytes,{stream:true})).slice(-262144)
  if(r!==scan){
   const ready='LTN_READY\r\n'
   if(m.shared&&r.raw.includes(ready)){
    bytes=bytes.subarray(ready.length)
    if(![...runtime.values()].some(x=>x.host===r.host&&x.state==='live'&&!x.s.direct))probes.delete(r.host)
    recordConnection(r,'ready',{attempt:r.tries})
    clearTimeout(r.authTimer);r.state='live';r.raw='';r.tries=0;pump()
    if(r===current())fitTerminal(r)
    send('resize',{id:r.id,cols:r.term.cols,rows:r.term.rows})
    schedulePulse(r.host)
   }else if(!r.auth&&/password:|passphrase|yes\/no|verification code|one.time|otp|authentication code/i.test(r.raw)){r.auth=true;pump()}
  }
 }
 if(r.s&&floating.has(r.s.id))mirror(r,{data:m.data,status:stateText[r.state]})
 r.term.write(bytes,m.shared?undefined:()=>send('ack',{id:m.id}))
}

const validTmux=key=>/^\d+_\$\d+_\d+$/.test(key)
function connectedHosts(){
 return [...new Set([...runtime.values()].filter(r=>r.state==='live'&&!r.s.direct).map(r=>r.host))]
}
function syncShell(r,attached){
 if(!r.shellName||r.state!=='live')return false
 const s=r.s
 if(attached){
  if(!validTmux(attached.key)||typeof attached.name!=='string')return false
  if(s.key===attached.key&&s.name===attached.name)return false
  s.name=attached.name;s.key=attached.key;delete s.shell
 }else{
  if(s.shell)return false
  s.name=r.shellName;s.shell=true;delete s.key
 }
 delete s.ai;delete s.unread
 return true
}
function openTmux(host,key,name){
 if(!hosts.includes(host))hosts.push(host)
 marked.delete(host.host)
 let s=host.sessions.find(s=>s.key===key)
 if(!s){s={key,name,id:uid()};host.sessions.push(s)}
 s.name=name;s.paused=false
 if(dlg.open)dlg.close()
 openSession(s);enqueue(runtime.get(s.id))
}
let quickHosts=[]
function quickSession(preferred=current()?.host){
 quickHosts=connectedHosts()
 if(!quickHosts.length)return manage()
 $('quickHost').replaceChildren(...quickHosts.map((h,i)=>new Option(label(h),String(i))))
 $('quickHost').selectedIndex=Math.max(0,quickHosts.indexOf(preferred))
 $('quickName').value=''
 $('heading').textContent='新增 tmux 工作'
 $('badge').replaceChildren(icon('panes'))
 $('hostform').hidden=$('scanner').hidden=true
 $('quickForm').hidden=false
 dlg.showModal();$('quickName').focus()
}
function quickTarget(){
 const h=quickHosts[$('quickHost').selectedIndex]
 if(connectedHosts().includes(h))return h
 dlg.close();warn('這台主機已斷線，請先重新連線')
}
$('quickForm').onsubmit=e=>{
 e.preventDefault()
 const h=quickTarget()
 if(h)scanHost(h,$('quickName').value)
}
$('quickShell').onclick=()=>{const h=quickTarget();if(h)openShell(h)}
$('quickList').onclick=()=>{const h=quickTarget();if(h)scanHost(h)}
$('quickNew').onclick=()=>manage()
$('quickTmux').onclick=()=>quickSession()
window.addEventListener('keydown',e=>{
 if(!e.isComposing&&e.ctrlKey&&e.shiftKey&&e.code==='KeyT'&&!document.querySelector('dialog[open],:popover-open')){
  e.preventDefault();e.stopImmediatePropagation();quickSession()
 }
},true)
function manage(h){
 $('quickForm').hidden=true
 $('toast').hidden=true
 $('badge').replaceChildren(icon(h?'panes':'server'))
 editing=h
 $('heading').textContent=h?label(h):'新增 SSH 連線'
 const live=connectedHosts()
 $('reuseLabel').hidden=!live.length
 $('reuseHost').replaceChildren(new Option('輸入其他主機',''),...live.map((host,i)=>new Option(label(host),String(i))))
 $('reuseHost').onchange=()=>{
  const existing=live[$('reuseHost').value]
  $('address').value=existing?.host||''
  $('port').value=existing?.port||''
  $('address').setCustomValidity('')
  $('hostform').querySelector('.fields').hidden=!!existing
 }
 $('reuseHost').onchange()
 $('hostform').hidden=!!h;$('scanner').hidden=!h
 dlg.showModal()
 if(h)scanHost(h)
 else{$('address').value='';$('port').value='';$('address').focus()}
}
function clearScan(){
 if(scan){
  const {host,port}=scan.host
  release(scan);send('unpin',{host,port});scan.term.dispose();scan=null
 }
 $('console').replaceChildren()
}
function scanHost(h,name){
 $('quickForm').hidden=true
 clearScan();editing=h;found=[]
 $('badge').replaceChildren(icon('panes'));$('pick').hidden=true
 $('console').hidden=false
 $('plain').hidden=false
 $('heading').textContent=label(h)+' · tmux'
 $('scanner').hidden=false;$('hostform').hidden=true
 $('choices').replaceChildren();updateChoices()
 $('remove').hidden=!hosts.includes(h)
 $('hint').textContent='正在連線，如需驗證請在下方終端輸入。'
 $('createform').hidden=true
 scan=terminal($('console'),true);scan.host=h;scan.creating=name
 connect(scan,name?'create':'scan',name);focus()
}
function finishScan(r,code,error){
 if(r.creating&&code===0&&r.raw.includes('LTN_CREATED')){
  $('newname').value=''
  const key=r.raw.match(/LTN_NEW:(\d+_\$\d+_\d+):END/)?.[1]
  if(key)openTmux(r.host,key,r.creating)
  else scanHost(r.host)
  return
 }
 $('createform').hidden=!!error||code===255
 const plain=r.raw.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'').replace(/[\r\n]/g,'')
 for(const match of plain.matchAll(/LTN:(\d+_\$\d+_\d+):(\d+):(\d+):(.+?):END/g)){
  const [,key,windows,clients,name]=match
  if(found.some(x=>x.key===key))continue
  const label=node('label'),box=node('input');box.type='checkbox'
  box.checked=false
  label.append(box,icon('panes'),node('b','',name),node('small','',windows+' 個視窗'+(+clients?' · 已附著，共用輸入':'')))
  box.onchange=updateChoices
  $('choices').append(label);found.push({key,name,box,clients:+clients})
 }
 const ok=!code&&plain.includes('LTN_DONE')&&found.length>0
 if(ok)$('console').hidden=true
 $('hint').textContent=ok?'請勾選要開啟的工作。':error||'未讀取到工作，請確認 Python 3 和 tmux 是否可用。也可以改用原生 SSH。'
 $('plain').hidden=ok
 $('pick').hidden=!ok
 if(ok)updateChoices()
}
function updateChoices(){
 const count=found.filter(x=>x.box.checked).length,free=found.filter(x=>!x.clients)
 $('pickall').disabled=!free.length
 $('pickall').checked=free.length>0&&free.every(x=>x.box.checked)
 $('pickall').indeterminate=!$('pickall').checked&&free.some(x=>x.box.checked)
 $('picked').textContent='已選 '+count+' / '+found.length
 $('import').disabled=!count;$('import').textContent=count?'開啟 '+count+' 個工作':'開啟工作'
}
$('pickall').onchange=()=>{for(const x of found)if(!x.clients)x.box.checked=$('pickall').checked;updateChoices()}
$('dismiss').onclick=()=>dlg.close()
$('hostform').onsubmit=e=>{
 e.preventDefault()
 const host=$('address').value.trim(),port=+$('port').value
 if(!/^[a-zA-Z0-9_][a-zA-Z0-9_.@:-]{0,253}$/.test(host)){$('address').setCustomValidity('請輸入 SSH 別名或 user@host');$('address').reportValidity();return}
 const h=hosts.find(h=>h.host===host&&h.port===port)||{host,port,sessions:[]}
 const method=e.target.elements.namedItem('method').value
 if(method!=='tmux')return openShell(h,method==='direct')
 scanHost(h)
}
$('plain').onclick=()=>openShell(editing,true)
$('address').oninput=()=>$('address').setCustomValidity('')
$('createform').onsubmit=e=>{e.preventDefault();scanHost(editing,$('newname').value)}
$('cancel').onclick=()=>dlg.close()
dlg.onclose=()=>{clearScan();focus()}
$('rescan').onclick=()=>scanHost(editing)
$('remove').onclick=()=>forget(editing)
function forget(editing){
 if(!confirm('移除本機設定並分離這台主機的所有分頁？遠端工作會保留。'))return
 if(editing.sessions.some(s=>runtime.get(s.id)?.files?.canClose()===false))return
 for(const s of [...editing.sessions])if(runtime.has(s.id))closeTab(s.id,true)
 hosts=hosts.filter(h=>h!==editing);if(dlg.open)dlg.close();save();render()
}
$('import').onclick=()=>{
 const selected=found.filter(x=>x.box.checked)
 if(!selected.length){$('hint').textContent='請先勾選至少一個工作。';return}
 if(!hosts.includes(editing))hosts.push(editing)
 marked.delete(editing.host)
 const list=selected.map(({key,name})=>{
  let s=editing.sessions.find(s=>s.key===key)
  if(!s){s={key,name,id:uid()};editing.sessions.push(s)}
  s.name=name;s.paused=false
  if(!runtime.has(s.id))mount(s)
  return s
 })
 dlg.close();select(list[0].id);list.forEach(s=>enqueue(runtime.get(s.id)))
}
$('add').onclick=()=>quickSession()
$('start').onclick=()=>manage()
$('restore').onclick=()=>{
 for(const r of runtime.values())if(!r.s.paused&&r.state!=='missing')enqueue(r)
 focus()
}
$('search').oninput=render
$('search').onkeydown=e=>{
 if(e.key==='Enter')(tree.querySelector('.item')||tree.querySelector('.host'))?.click()
 if(e.key==='Escape'){$('search').value='';render();focus()}
}
window.addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||!e.ctrlKey)return
 if(overview&&e.key==='Tab'&&active){e.preventDefault();select(active);return}
 if(e.key==='Tab'&&order.length>1){e.preventDefault();select(order.includes(previous)?previous:order.find(x=>x!==active))}
 if(e.shiftKey&&['KeyK','KeyP'].includes(e.code)){e.preventDefault();document.body.classList.remove('compact');$('search').focus();$('search').select()}
},true)
function fitTerminal(r){
 if(!r||!r.box.clientWidth||!r.box.clientHeight)return
 r.fit.fit()
}
let fitFrame,backgroundFit
function layoutChanged(){
 cancelAnimationFrame(fitFrame)
 fitFrame=requestAnimationFrame(()=>{
  if(!overview){paintPanes();fitTerminal(current())}
  fitTerminal(scan)
  clearTimeout(backgroundFit)
  backgroundFit=setTimeout(()=>{
   const front=current()
   if(!front||overview||!front.box.clientWidth)return
   for(const r of runtime.values()){
    if(r!==front&&!r.box.clientWidth&&!floating.has(r.s.id)&&!floating.has(active)&&(r.term.cols!==front.term.cols||r.term.rows!==front.term.rows))
     r.term.resize(front.term.cols,front.term.rows)
   }
  },140)
 })
}
const layoutObserver=new ResizeObserver(layoutChanged)
layoutObserver.observe($('stage'))
window.addEventListener('resize',layoutChanged)
document.fonts.ready.then(layoutChanged)
window.addEventListener('online',restore)
bridge.addEventListener('message',({data:m})=>{
 if(m.op==='locked'){
  sessionLocked=m.value
  if(sessionLocked)cancelPaneGesture?.()
  if(!sessionLocked&&workspaceReady){pump();focus()}
  return
 }
 if(m.op==='lockedTransfer'){links.get(m.id)?.files?.locked();return}
 if(m.op==='hello'){
  $('hello').checked=prefs.hello=m.enabled
  $('securityHint').textContent=m.ok?(m.enabled?'已啟用 Windows Hello。':'已關閉 Windows Hello。'):'驗證未完成，請確認 Windows Hello 已設定。'
  save();return
 }
 if(m.op==='activate'){if(runtime.has(m.id)){if(floating.has(m.id))send('dock',{id:m.id});select(m.id)}return}
 if(m.op==='tick'){pulse();return}
 if(m.op==='child'||m.op==='dock'){childEvent(m);return}
 if(m.op==='config'){
  hints=m.hints||{};aliases=m.names;configWarning=m.warning;loaded=true
  for(const name of marked)if(!aliases.includes(name)||existing(name))marked.delete(name)
  if(overview)paintHome()
  return
 }
 if(m.op==='error'){warn(m.data);return}
 if(m.op==='protected'){
  localStorage.removeItem('desktop');localStorage.removeItem(historyKey);return
 }
 if(m.op==='init'){
  test=m.test;restoreTest=m.restore
  const saved=m.data?JSON.parse(m.data):null
  if(saved?.prefs)Object.assign(prefs,saved.prefs)
  if(Array.isArray(saved?.connectionEvents))connectionEvents=saved.connectionEvents.slice(-300)
  setupHome();setupTools();send('config')
  if(m.data){
   try{
    hosts=saved.hosts
    for(const id of saved.order)if(byId(id)){if(byId(id).pendingResume)byId(id).paused=true;mount(byId(id))}
    if(saved.layout&&leafIds(saved.layout).every(id=>runtime.has(id)))layout=saved.layout
    select(order.includes(saved.active)?saved.active:order[0]||'');restore()
   }catch{warn('工作區讀取失敗，已暫停儲存');return}
  }else render()
  workspaceReady=true;save()
  if(m.recovered)warn('已從備份還原工作區')
  if(test){const script=node('script');script.src='smoke.js';document.body.append(script)}
  return
 }
 const r=links.get(m.id)
 if(!r)return
 if(m.op==='event'){receiveEvent(r,m);return}
 if(m.op==='paste'&&r.s&&floating.has(r.s.id)){mirror(r,{paste:m.data});return}
 if(m.op==='out')consume(r,m)
 if(m.op==='paste'&&writable(r))r.term.paste(m.data)
 if(m.op==='exit'){recordExit(r,m);links.delete(m.id);exit(r,m.code,m.data)}
})
send('init')




