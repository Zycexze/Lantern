async function selfTest(){
 let step=''
 const wait=async (title,fn)=>{
  step=title
  for(let i=0;i<130;i++){
   if(fn())return
   await new Promise(resolve=>setTimeout(resolve,50))
  }
  throw Error('timeout')
 }
 const screen=r=>{let b=r.term.buffer.active;return Array.from({length:b.length},(_,i)=>b.getLine(i).translateToString(true)).join('\n')}
 try{
  if(restoreTest){
   if(!connectionEvents.some(e=>e.sid===order[0]&&e.reason==='connection reset by peer'))throw Error('lost connection history')
   await wait('restore',()=>order.length===4&&runtime.get(order[0]).state==='paused'&&order.slice(1).every(id=>runtime.get(id).state==='live'))
   if(active!==order[2]||current().host.host!=='web-app')throw Error('wrong restored focus')
   if(leafIds(layout).length!==2||!byId(order[0]).pin||byId(order[0]).alias!=='部署'||byId(order[0]).note!=='後端')throw Error('saved metadata/layout')
   await wait('restart editor',()=>$('fileText')?.value.includes('npm ci')&&$('fileFilter').value==='README')
   send('result',{data:'PASS explorer memory, restart, persisted panes, notes, pin, order, active tab, paused session, auto-attach'})
   return
  }
  await wait('config',()=>loaded&&aliases.length===5)
  const firstBlock={size:2,version:'1',data:'QUI='}
  if(validateFileBlock(firstBlock,0)!==2)throw Error('valid block rejected')
  for(const change of [{version:'2'},{size:3,data:'QUJD'},{data:'QQ=='},{data:'QUI!'},{size:-1}]){
   let rejected=false
   try{validateFileBlock({...firstBlock,...change},0,firstBlock)}catch{rejected=true}
   if(!rejected)throw Error('invalid file block accepted')
  }
  if(aliases.join(',')!=='dev-api,web-app,build-node,staging-01,gpu-lab')throw Error('wrong aliases')
  let captured=false
  bridge.addEventListener('message',e=>{if(e.data.op==='preview')captured=true})
  async function capture(name){captured=false;await new Promise(resolve=>setTimeout(resolve,220));send('preview',{name});await wait('preview',()=>captured)}
  prefs.appearance='dark';appearance()
  await capture('preview')
  aliases.push('example-very-long-dev-host-production-0001');paintHome()
  await capture('narrow')
  aliases.pop();paintHome();await capture('wide')
  $('settings').click();await capture('settings');$('prefs').close()
  $('keys').click();await capture('keys');$('shortcuts').close()
  document.querySelector('.glyph-more').parentElement.click();await capture('menu');$('menu').hidePopover()
  manage();await capture('connect');dlg.close();await new Promise(resolve=>setTimeout(resolve,120))

  $('filter').value='dev-api';paintHome();$('all').click()
  $('filter').value='web-app';paintHome();$('all').click();$('batch').click()
  if(hosts.length!==2||links.size!==0)throw Error('import side effect')
  function assertNone(){
   if(found.some(x=>x.box.checked)||$('pickall').checked||$('pickall').indeterminate||!$('import').disabled||$('picked').textContent!=='已選 0 / '+found.length)throw Error('unexpected tmux selection')
  }
  for(const h of ['dev-api','web-app']){
   $('overview').click()
   Array.from(document.querySelectorAll('.hostrow')).find(row=>row.querySelector('strong').textContent===h).click()
   await wait('scan '+h,()=>found.length===2)
   assertNone();$('pickall').click()
   $('import').click()
   await wait('attach '+h,()=>[...runtime.values()].every(r=>r.state==='live'))
  }
  if(order.length!==4)throw Error('wrong count')
  const four={host:'four',port:0,sessions:[]}
  manage(four)
  await wait('4 tmux scan',()=>found.length===4)
  assertNone()
  found[0].box.click()
  if($('import').disabled||!$('pickall').indeterminate)throw Error('manual selection')
  $('rescan').click()
  await wait('clear selection on rescan',()=>found.length===4)
  assertNone()
  await capture('chooser')
  $('pickall').click()
  const pid=scan.raw.match(/process \d+/)[0]
  $('import').click()
  openShell(four)
  await wait('share scan+4+shell',()=>four.sessions.length===5&&four.sessions.every(s=>screen(runtime.get(s.id)).includes(pid)))
  const manual=current(),shellName=manual.s.name
  const manualEvent=attached=>receiveEvent(manual,{name:'M',data:btoa(JSON.stringify({
   at:Date.now()/1000,user:'test',tmux:[{key:'123_$6_666',name:'manual',clients:attached?1:0},{key:'123_$7_777',name:'background',clients:0}],
   sessions:{[manual.id]:{attached:attached?{key:'123_$6_666',name:'manual'}:null,cwd:'/work'}}
  }))})
  manualEvent(true)
  if(manual.s.shell||manual.s.key!=='123_$6_666'||manual.s.name!=='manual'||document.querySelector('.remoteTmux')||tree.textContent.includes('background'))throw Error('manual tmux mapping')
  manualEvent(false)
  if(!manual.s.shell||manual.s.key||manual.s.name!==shellName)throw Error('manual tmux detach')
  $('overview').click()
  $('start').click()
  $('reuseHost').value='0';$('reuseHost').dispatchEvent(new Event('change'))
  if($('address').value!=='dev-api'||!$('hostform').querySelector('.fields').hidden)throw Error('reuse host')
  dlg.close();await new Promise(resolve=>setTimeout(resolve,100))
  $('quickTmux').click()
  if($('quickHost').options.length!==3||$('quickHost').selectedOptions[0].text!=='four')throw Error('quick host')
  $('quickName').value='quick-api'
  await capture('quicktmux')
  $('quickForm').requestSubmit()
  await wait('quick create',()=>current()?.s.key==='123_$9_999'&&current()?.state==='live'&&screen(current()).includes(pid))
  if(current().host!==four||current().s.name!=='quick-api')throw Error('quick session mismatch')
  await capture('tmuxside')
  for(const s of [...four.sessions])closeTab(s.id)
  hosts=hosts.filter(h=>h!==four)
  select(order[2])
  const a=runtime.get(order[0]),b=runtime.get(order[2])
  const keepId=a.id
  send('lock')
  await wait('lock curtain',()=>sessionLocked)
  send('input',{id:keepId,data:'locked-input-check'})
  send('testUnlock')
  await wait('unlock without re-login',()=>!sessionLocked&&a.id===keepId)
  send('input',{id:keepId,data:'unlocked-input-check'})
  await wait('input restored',()=>screen(a).includes('received unlocked-input-check'))
  if(screen(a).includes('received locked-input-check'))throw Error('locked input')
  step='inline rename'
  const renameKey=key=>document.querySelector('.tabNameInput').dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
  const originalName=b.s.name
  document.querySelector('.tab.selected .renameButton').click()
  document.querySelector('.tabNameInput').value='測試名稱'
  render()
  await capture('renaming')
  renameKey('Enter')
  if(b.s.alias!=='測試名稱'||b.s.name!==originalName||!tree.textContent.includes('測試名稱'))throw Error('rename failed')
  document.querySelector('.tab.selected .renameButton').click()
  document.querySelector('.tabNameInput').value='cancel'
  renameKey('Escape')
  if(b.s.alias!=='測試名稱')throw Error('rename cancel')
  document.querySelector('.tab.selected .renameButton').click()
  document.querySelector('.tabNameInput').value=''
  renameKey('Enter')
  if(titleOf(b.s)!==originalName)throw Error('rename reset')
  step='Zhuyin event order'
  b.term.focus()
  const input=b.term.textarea,received=[]
  const listener=b.term.onData(v=>received.push(v))
  const dispatch=(type,data)=>input.dispatchEvent(new CompositionEvent(type,{bubbles:true,data}))
  const enter=(keys={})=>input.dispatchEvent(new KeyboardEvent('keydown',{
   key:'Enter',code:'Enter',keyCode:13,bubbles:true,cancelable:true,...keys}))
  await new Promise(done=>b.term.write('\x1b[?2004l',done))
  enter({shiftKey:true});enter({ctrlKey:true,code:'NumpadEnter'});enter()
  await new Promise(done=>b.term.write('\x1b[?2004h',done))
  enter({ctrlKey:true});enter({shiftKey:true,keyCode:229,key:'Process'})
  enter({shiftKey:true,repeat:true})
  dispatch('compositionstart','')
  enter({shiftKey:true,isComposing:true});enter({ctrlKey:true})
  dispatch('compositionend','')
  await new Promise(done=>b.term.write('\x1b[?2004l',done))
  if(received.join('|')!=='\n|\n|\r|\x1b[200~\n\x1b[201~|\x1b[200~\n\x1b[201~')throw Error('modified Enter '+JSON.stringify(received))
  received.length=0
  const preview=b.term.element.querySelector('.composition-view')
  const caret=()=>preview.querySelector('.ime-marker')
  input.value='old'
  dispatch('compositionstart','')
  dispatch('compositionupdate','注音選字')
  input.value+='注音選字'
  input.setSelectionRange(4,4)
  await wait('Zhuyin visible caret',()=>caret()?.offsetWidth===2&&caret().previousSibling?.textContent==='注')
  const firstX=caret().offsetLeft
  input.setSelectionRange(6,6)
  await wait('Zhuyin caret move',()=>caret().offsetLeft>firstX)
  input.setSelectionRange(5,7)
  await wait('Zhuyin highlight',()=>caret().textContent==='選字'&&caret().offsetWidth>2)
  dispatch('compositionend','')
  if(preview.classList.contains('active')||received.length)throw Error('Zhuyin cancel')
  for(const text of ['測試','注音','注音','']){
   input.dispatchEvent(new KeyboardEvent('keydown',{keyCode:229,key:'Process',bubbles:true}))
   dispatch('compositionstart','')
   for(const data of ['ㄓ','ㄓㄨ','注','注ㄧ',text]){
    dispatch('compositionupdate',data);input.value=data
    input.dispatchEvent(new InputEvent('input',{data,inputType:'insertCompositionText',isComposing:true,bubbles:true}))
   }
   input.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',keyCode:13,isComposing:true,bubbles:true}))
   dispatch('compositionend',text)
   input.dispatchEvent(new InputEvent('input',{data:text,inputType:'insertFromComposition',bubbles:true}))
  }
  dispatch('compositionstart','');dispatch('compositionupdate','不要送出')
  select(a.s.id);dispatch('compositionend','不要送出');select(b.s.id)
  await new Promise(resolve=>setTimeout(resolve,60));listener.dispose()
  if(received.join('|')!=='測試|注音|注音')throw Error(JSON.stringify(received))
  await wait('Zhuyin transport',()=>screen(b).includes('web-app received 測試'))
  if(screen(b).split('web-app received 注音').length!==3)throw Error('Zhuyin duplicate')
  const clipData=[],clipListener=b.term.onData(v=>clipData.push(v))
  const shortcut=(key,shiftKey=false)=>input.dispatchEvent(new KeyboardEvent('keydown',{key,code:'Key'+key.toUpperCase(),keyCode:key.toUpperCase().charCodeAt(0),ctrlKey:true,shiftKey,bubbles:true,cancelable:true}))
  await new Promise(done=>b.term.write('\r\n貼上OK',done))
  b.term.select(0,b.term.buffer.active.baseY+b.term.buffer.active.cursorY,6)
  if(shortcut('c'))throw Error('copy not intercepted')
  b.term.clearSelection()
  if(shortcut('v')||shortcut('v',true))throw Error('paste not intercepted')
  await wait('clipboard',()=>clipData.length>=2)
  shortcut('c')
  clipListener.dispose()
  if(clipData.join('|')!=='貼上OK|貼上OK|\x03')throw Error('clipboard routing '+JSON.stringify(clipData))
  step='mouse selection then immediate paste'
  const originalAuto=prefs.autoCopy
  prefs.autoCopy=true
  const dragText=(shiftKey=false,remote='')=>{
   const term=b.term,screenBox=term.element.querySelector('.xterm-screen')
   const bounds=screenBox.getBoundingClientRect()
   const clientY=bounds.top+(term.buffer.active.cursorY+.5)*bounds.height/term.rows
   const events=remote==='click'?[['mousedown',0],['mouseup',0]]:[['mousedown',0],['mousemove',6],['mouseup',6]]
   for(const [type,col] of events){
    screenBox.dispatchEvent(new MouseEvent(type,{detail:1,shiftKey,altKey:remote==='alt',view:window,bubbles:true,cancelable:true,
     clientX:bounds.left+(col+.1)*bounds.width/term.cols,clientY,button:0,buttons:type==='mouseup'?0:1}))
   }
   if(!remote&&term.getSelection()!=='選取AB')throw Error('mouse selected '+JSON.stringify(term.getSelection()))
  }
  const pasted=[],pasteWatch=b.term.onData(data=>pasted.push(data))
  await wait('previous paste echoed',()=>screen(b).includes('received 貼上OK'))
  await new Promise(done=>b.term.write('\r\n選取AB',done))
  send('copy',{data:'old clipboard'})
  dragText()
  shortcut('v')
  await wait('paste on release',()=>pasted.length>=1)
  if(pasted[0]!=='選取AB')throw Error('old clipboard pasted')
  await wait('mouse paste echoed',()=>screen(b).includes('received 選取AB'))
  b.term.clearSelection()
  await new Promise(done=>b.term.write('\x1b[?1000h\r\n選取AB',done))
  send('copy',{data:'old clipboard'})
  dragText()
  shortcut('v')
  await wait('plain drag with mouse tracking',()=>pasted.length>=2)
  if(pasted[1]!=='選取AB')throw Error('plain drag paste')
  await new Promise(done=>b.term.write('\x1b[?1000l\x1b[?1002h\x1b[?1006h\r\n選取AB',done))
  dragText()
  if(pasted.length!==2)throw Error('drag sent to remote')
  b.term.clearSelection()
  dragText(true)
  b.term.clearSelection()
  dragText(false,'click')
  if(pasted.length!==4||!pasted[2].endsWith('M')||!pasted[3].endsWith('m'))throw Error('remote click '+JSON.stringify(pasted))
  dragText(false,'alt')
  if(pasted.length!==7||!pasted[6].endsWith('m'))throw Error('remote drag '+JSON.stringify(pasted))
  pasted.splice(2)
  const wheelSelect=async alt=>{
   const t=b.term,el=t.element.querySelector('.xterm-screen'),rect=el.getBoundingClientRect()
   const event=(type,col,deltaY=0)=>{
    const C=type==='wheel'?WheelEvent:MouseEvent
    el.dispatchEvent(new C(type,{view:window,bubbles:true,cancelable:true,buttons:type==='mouseup'?0:1,
     button:0,detail:1,clientX:rect.left+(col+.1)*rect.width/t.cols,clientY:rect.top+rect.height/t.rows/2,deltaY}))
   }
   const before=t.buffer.active.viewportY
   event('mousedown',6);event('mousemove',0);event('wheel',0,-100)
   if(alt){
    await wait('tmux selection history',()=>t.element.querySelector('.selectionHistory .xterm-selection div'))
   }else if(t.buffer.active.viewportY!==before-3||!t.getSelection().includes('local A'))throw Error('local scroll selection '+t.getSelection())
   event('wheel',0,100)
   if(!alt&&t.buffer.active.viewportY!==before)throw Error('reverse scroll selection')
   event('wheel',0,-100)
   event('mouseup',0)
   if(pasted.length!==2||t.element.querySelector('.selectionHistory'))throw Error('wheel leaked')
   if(alt){
    shortcut('v')
    await wait('paste scroll selection',()=>pasted.length===3)
    if(pasted.pop()!=='history A\rhistory B\rhistory C\ranchor')throw Error('tmux scroll clipboard')
   }
  }
  await new Promise(done=>b.term.write('\x1b[?1049h\x1b[Hanchor',done))
  const savedRequest=requestSelectionHistory
  let delayedSeq
  requestSelectionHistory=(_,seq)=>{delayedSeq=seq;return true}
  const dragEl=b.term.element.querySelector('.xterm-screen')
  dragEl.dispatchEvent(new MouseEvent('mousedown',{detail:1,buttons:1,bubbles:true}))
  dragEl.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,buttons:1,bubbles:true,cancelable:true}))
  dragEl.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}))
  requestSelectionHistory=savedRequest
  b.historyReply({seq:delayedSeq,history:['late']})
  if(!delayedSeq||b.term.element.querySelector('.selectionHistory'))throw Error('late history')
  await wheelSelect(true)
  await new Promise(done=>b.term.write('\x1b[?1049l\r\nlocal A\r\nlocal B\r\nlocal C\r\nanchor'+'\r\n'.repeat(b.term.rows-1),done))
  await wheelSelect(false)
  b.term.scrollToBottom()
  await new Promise(done=>b.term.write('\x1b[?1002l\x1b[?1006l',done))
  b.term.clearSelection()
  prefs.autoCopy=false
  await new Promise(done=>b.term.write('\r\n選取AB',done))
  send('copy',{data:'external text'})
  dragText()
  input.dispatchEvent(new KeyboardEvent('keydown',{key:'Process',keyCode:229,code:'KeyV',ctrlKey:true,bubbles:true,cancelable:true}))
  await wait('manual clipboard',()=>pasted.length>=3)
  if(pasted.join('|')!=='選取AB|選取AB|external text')throw Error('manual copy preference')
  b.term.clearSelection();pasteWatch.dispose();prefs.autoCopy=originalAuto
  findOpen();$('needle').value='注音';searchText()
  if(!b.term.hasSelection())throw Error('search')
  clearFind();b.term.clearSelection()
  detach(b);await wait('float window',()=>floating.has(b.s.id))
  send('dock',{id:b.s.id});await wait('dock window',()=>!floating.has(b.s.id))
  editSession(a.s);$('alias').value='部署';$('memo').value='後端';$('pinned').checked=true;$('editSave').click()
  step='pane snap'
  const stageBounds=$('stage').getBoundingClientRect()
  const {left:sx,top:sy,width:sw,height:sh}=stageBounds
  const tabFor=id=>tabs.querySelector('[data-work-id="'+id+'"]')
  function pointer(el,type,x,y,shiftKey=false){
   el.dispatchEvent(new PointerEvent(type,{shiftKey,isPrimary:true,pointerId:17,bubbles:true,cancelable:true,button:0,buttons:type==='pointerup'?0:1,clientX:x,clientY:y}))
  }
  async function dragPane(el,x,y,preview='',cancel=false,shift=false){
   const r=el.getBoundingClientRect()
   pointer(el,'pointerdown',r.left+r.width/2,r.top+r.height/2)
   pointer(window,'pointermove',x,y,shift)
   if(preview){
    await wait('preview '+preview,()=>document.querySelector('.snapPreview span')?.textContent===preview)
    if(preview==='左側')await capture('snap')
   }
   if(cancel)window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}))
   else pointer(window,'pointerup',x,y,shift)
   await new Promise(done=>setTimeout(done,10))
   if(document.querySelector('.paneGhost,.snapPreview'))throw Error('preview cleanup')
  }
  select(b.s.id)
  const originalTabs=order.slice()
  const dropOnTab=async(from,to)=>{
   const bounds=tabFor(to).getBoundingClientRect()
   await dragPane(tabFor(from),bounds.left+bounds.width/2,bounds.top+bounds.height/2)
  }
  await dropOnTab(originalTabs[1],originalTabs[2])
  if(order[2]!==originalTabs[1])throw Error('drag tab reorder')
  await dropOnTab(originalTabs[1],originalTabs[2])
  if(order.join()!==originalTabs.join())throw Error('restore tab order')
  $('toast').hidden=true
  await dragPane(tabFor(a.s.id),sx+8,sy+sh/2,'左側')
  if(layout.a!==a.s.id||layout.b!==b.s.id)throw Error('left split')
  await dragPane(a.paneBar,sx+6,sy+sh/2,'左側 1/3',false,true)
  if(layout.ratio!==1/3)throw Error('shift third')
  await dragPane(document.querySelector('.divider.x'),sx+sw*2/3,sy+sh/2)
  if(layout.ratio!==2/3)throw Error('snap two thirds')
  document.querySelector('.divider.x').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))
  await dragPane(a.paneBar,sx+sw*.75,sy+sh/2,'交換位置')
  if(layout.a!==b.s.id||layout.b!==a.s.id)throw Error('swap')
  await dragPane(tabFor(order[1]),sx+sw-9,sy+8,'右上角')
  if(layout.b.a!==order[1]||new Set(leafIds(layout)).size!==3)throw Error('corner')
  await capture('corners')
  const beforeCancel=layout
  await dragPane(b.paneBar,sx+sw/2,sy+sh-6,'下方',true)
  if(layout!==beforeCancel)throw Error('escape drag')
  const bar=document.querySelector('.divider.x')
  await dragPane(bar,sx+sw*.37,sy+sh/2)
  if(Math.abs(layout.ratio-.37)>.02||bar!==document.querySelector('.divider.x'))throw Error('resize')
  bar.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))
  if(layout.ratio!==.5)throw Error('balance')
  await dragPane(b.paneBar,-100,sy+40)
  await wait('detach by drag',()=>floating.has(b.s.id)&&!leafIds(layout).includes(b.s.id))
  send('dock',{id:b.s.id})
  await wait('redock after drag',()=>!floating.has(b.s.id))
  const liveIds=order.map(id=>runtime.get(id).id).join()
  for(const [preset,dir] of [['columnsPreset','x'],['rowsPreset','y']]){
   splitDialog(b.s.id);$(preset).click()
   if(layout.dir!==dir||leafIds(layout).length!==2)throw Error('split preset '+dir)
  }
  await capture('rows')
  for(const [preset,axis] of [['thirdColumns','w'],['thirdRows','h']]){
   splitDialog(b.s.id)
   if(axis==='w')await capture('presets')
   $(preset).click()
   const spans=[...paneRects(layout,sw,sh).panes.values()].map(p=>p[axis])
   if(spans.length!==3||Math.max(...spans)-Math.min(...spans)>1)throw Error('unequal thirds '+spans)
   await capture(axis==='w'?'thirdcolumns':'thirdrows')
  }
  splitDialog(b.s.id);$('gridPreset').click()
  if(leafIds(layout).join()!==order.join()||document.querySelectorAll('.divider').length!==3)throw Error('grid preset')
  await capture('grid')
  if(order.map(id=>runtime.get(id).id).join()!==liveIds)throw Error('preset reconnected')
  await dragPane(a.paneBar,sx+sw-6,sy+sh-6,'右下角')
  if(layout.b.b!==a.s.id||leafIds(layout).length!==4)throw Error('grid corner move')
  for(const [x,y,dir,before] of [[0,300,'x',true],[899,300,'x',false],[450,0,'y',true],[450,599,'y',false]]){
   const t=snapPlan('a','b',x,y,900,600).tree
   if(t.dir!==dir||(t.a==='b')!==before)throw Error('edge snap')
  }
  layout=null;select(b.s.id)
  split(a.s.id,b.s.id,'x')
  split(b.s.id,order[1],'y')
  await wait('split',()=>document.querySelectorAll('.divider').length===2&&a.term.cols<75&&b.term.rows<30)
  const checkLights=()=>{
   const green=document.body.classList.contains('dark')?'rgb(70, 216, 130)':'rgb(22, 131, 75)'
   for(const selector of ['.item','.tab','.paneLabel']){
    const lights=document.querySelectorAll(selector+' .dot.live')
    if(!lights.length||[...lights].some(el=>getComputedStyle(el).backgroundColor!==green))throw Error('connection light '+selector)
   }
  }
  checkLights();$('theme').click();checkLights();$('theme').click()
  toggleZoom(order[1]);if(document.querySelector('.divider'))throw Error('zoom')
  toggleZoom(order[1]);layout=null;select(b.s.id);layoutChanged()
  await capture('terminal')
  const original=[b.term.cols,b.term.rows]
  const synced=()=>[...runtime.values()].every(r=>screen(r).includes('PTY '+b.term.cols+'x'+b.term.rows))
  await capture('maximized')
  await wait('maximized PTY sizes',synced)
  const expanded=[b.term.cols,b.term.rows]
  if(expanded[0]<=original[0]||expanded[1]<=original[1])throw Error('PTY did not expand '+original+' / '+expanded)
  const bounds=b.box.querySelector('.xterm-screen').getBoundingClientRect()
  if(b.box.clientWidth-bounds.width>35||b.box.clientHeight-bounds.height>25)throw Error('unused space')
  $('toggle').click()
  await wait('collapsed sidebar',()=>b.term.cols>expanded[0]&&synced())
  $('toggle').click()
  await wait('expanded sidebar',()=>b.term.cols===expanded[0]&&synced())
  await capture('restored')
  await wait('restore PTY sizes',()=>b.term.cols===original[0]&&b.term.rows===original[1]&&synced())
  const delayed={host:'delayed',port:0,sessions:[]}
  openShell(delayed)
  const pending=current()
  pending.term.resize(72,21)
  pending.term.resize(88,29)
  await wait('latest resize retained while authenticating',()=>screen(pending).includes('PTY 88x29'))
  closeTab(active);hosts=hosts.filter(h=>h!==delayed)
  select(b.s.id)
  step='switch'
  const times=[]
  for(let i=0;i<200;i++){
   const t=performance.now();select(order[i%4]);times.push(performance.now()-t)
  }
  select(order[0]);a.term.input('log\r')
  select(order[2]);b.term.input('marker\r')
  await wait('input routing',()=>screen(b).includes('web-app received marker')&&screen(a).includes('background line 999'))
  if(screen(a).includes('marker'))throw Error('wrong tab')
  select(order[0])
  const beforeDrop=a.id
  a.term.input('silent-drop\r')
  await wait('silent reconnect',()=>a.state==='live'&&a.id!==beforeDrop)
  if(!connectionEvents.some(e=>e.sid===a.s.id&&e.reason==='unknown'&&e.code===255))throw Error('unclassified exit')
  const probeHost={}
  recordProbe(probeHost,1000);recordProbe(probeHost,4000);recordProbe(probeHost,7000)
  if(probeSummary(probeHost,7100).missed!==2)throw Error('missed probes')
  pulse(a.host)
  await wait('probe reply',()=>probeSummary(a.host).ms!=null)
  const beforeReset=a.id
  a.term.input('drop\r')
  await wait('reconnect',()=>a.state==='live'&&a.id!==beforeReset)
  $('diagnose').click()
  const report=$('connectionList').textContent
  if(!report.includes('connection reset by peer')||!report.includes('第 1 次重連成功')||!report.includes('最近回應'))throw Error('diagnostics '+report.slice(0,230))
  if(localStorage.getItem(historyKey)||localStorage.getItem('desktop')||JSON.stringify(connectionEvents).includes('private-test-endpoint'))throw Error('diagnostic privacy')
  await capture('diagnostics')
  $('connections').close()
  if(!screen(b).includes('web-app received marker'))throw Error('lost other tab')
  pause(a.s);restore()
  if(a.state!=='paused')throw Error('paused was resumed')
  const h={host:'gone',port:0,sessions:[{key:'123_$1_111',name:'api',id:uid()}]}
  hosts.push(h);openSession(h.sessions[0])
  await wait('missing',()=>current().state==='missing')
  await capture('missing')
  $('diagnose').click()
  $('clearConnections').click()
  if(connectionEvents.some(e=>e.sid===active)||!connectionEvents.some(e=>e.sid===a.s.id))throw Error('diagnostic clear scope')
  $('connections').close()
  closeTab(active);hosts.pop();select(order[2])
  const packet=(name,data)=>receiveEvent(b,{name,data:btoa(JSON.stringify(data))})
  $('filesButton').click()
  await wait('list remote files',()=>document.querySelector('.fileRow'))
  function checkRight(){
   const side=document.querySelector('#files .fileSide').getBoundingClientRect()
   if(Math.abs(side.right-innerWidth)>2||Math.abs(side.left-$('stage').getBoundingClientRect().right)>2)throw Error('explorer alignment')
  }
  checkRight();await capture('explorer')
  document.querySelector('.fileRow [title="README.md"]').click()
  await wait('open remote file',()=>$('fileText').value.includes('npm ci'))
  const view=document.querySelector('.filePreview'),flip=document.querySelector('.previewToggle')
  if(view.hidden||view.querySelector('h1')?.textContent!=='Web App'||!view.querySelector('pre'))throw Error('Markdown preview '+view.textContent)
  const sample=node('div')
  renderMarkdown(sample,'|a|b|\n|---|---|\n|1|2|\n\n- **bold**\n\n<script>throw 1</script>\n\n![pic](https://example.invalid/pic)')
  if(!sample.querySelector('td')||!sample.querySelector('strong')||sample.querySelector('script,img'))throw Error('Markdown safety')
  previewTable(sample,'name,qty\n"a,b",2',',')
  if(!sample.textContent.includes('a,b')||!prettyJSON('{"id":1234567890123456789}').includes('1234567890123456789'))throw Error('data preview')
  const demo=node('div')
  demo.innerHTML='<div id="fileBar"><button id="fileSave"></button></div><div id="fileBody"><textarea id="fileText"></textarea></div>'
  const picture=fileViewer(demo,()=>{},()=>{})
  picture.open('test.png',decodeBytes('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='))
  await picture.view.querySelector('img').decode();picture.reset()
  await capture('filesnarrow');checkRight();await capture('fileswide');checkRight();await capture('files')
  flip.click();if(!view.hidden)throw Error('source mode')
  $('fileText').value+='測試';$('fileText').dispatchEvent(new Event('input'))
  flip.click();if(!view.textContent.includes('測試'))throw Error('draft preview')
  flip.click()
  if($('stage').clientHeight<100||!b.box.clientWidth)throw Error('terminal hidden')
  $('fileFilter').value='read';$('fileFilter').dispatchEvent(new Event('input'))
  $('fileText').setSelectionRange(4,8);$('fileText').scrollTop=40
  const scroll=$('fileText').scrollTop
  const checkDraft=()=>{
   if(!$('fileText')?.value.endsWith('測試')||$('fileSave').disabled||$('fileFilter').value!=='read'||$('fileText').selectionStart!==4||$('fileText').scrollTop!==scroll)throw Error('lost file state')
  }
  $('filesButton').click()
  if(!document.querySelector('.tab.selected.unsaved')||!$('filesButton').classList.contains('unsaved'))throw Error('missing draft indicator')
  $('filesButton').click();checkDraft()
  select(order[1])
  if($('files'))throw Error('file session leak')
  $('filesButton').click()
  await wait('second explorer',()=>document.querySelector('.fileRow'))
  if($('fileText').value)throw Error('cross-host draft')
  $('filesButton').click();select(b.s.id);checkDraft()
  showHome('mine');select(b.s.id);checkDraft()
  $('fileFilter').value='';$('fileFilter').dispatchEvent(new Event('input'))
  document.querySelector('[title="刪除 README.md"]').click()
  if(!$('fileMessage').textContent.includes('未儲存'))throw Error('dirty delete')
  $('fileSave').click()
  await wait('save file',()=>$('fileMessage').textContent.includes('已儲存'))
  const drop=(el,...names)=>{
   const dataTransfer=new DataTransfer()
   for(const name of names)dataTransfer.items.add(new File(['hello'],name))
   for(const type of ['dragover','drop']){
    if(el.dispatchEvent(new DragEvent(type,{dataTransfer,bubbles:true,cancelable:true})))throw Error(type+' not handled')
   }
  }
  drop($('fileText'),'甲.txt','乙.txt')
  await wait('multiple file drop',()=>document.querySelector('[title="甲.txt"]')&&document.querySelector('[title="乙.txt"]'))
  drop(document.querySelector('.fileRow [title="src"]'),'in.txt')
  await wait('folder drop',()=>document.querySelector('[title="src/in.txt"]'))
  const mockDir=(name,children)=>({name,isDirectory:true,createReader(){
   const batches=children.map(child=>[child])
   return {readEntries:ok=>ok(batches.shift()||[])}
  }})
  const folder=mockDir('資料',[mockDir('empty',[]),mockDir('inner',[new File([new Uint8Array(524291)],'large.bin')])])
  $('files').ondrop({preventDefault(){},target:$('fileList'),dataTransfer:{types:['Files'],items:[{kind:'file',webkitGetAsEntry:()=>folder}]}})
  await wait('recursive multi-batch folder upload',()=>document.querySelector('[title="資料/empty"]')&&document.querySelector('[title="資料/inner/large.bin"]'))
  document.querySelector('[title="下載 資料/inner/large.bin"]').click()
  await wait('native download',()=>$('fileMessage').textContent.includes('已下載'))
  const nativeConfirm=window.confirm
  try{
   window.confirm=()=>false
   document.querySelector('[title="刪除 甲.txt"]').click()
   if(!document.querySelector('[title="甲.txt"]'))throw Error('cancel delete')
   window.confirm=msg=>msg.includes('/work/web-app/甲.txt')
   document.querySelector('[title="刪除 甲.txt"]').click()
   await wait('confirmed deletion',()=>!document.querySelector('[title="甲.txt"]')&&$('fileMessage').textContent.includes('已刪除'))
  }finally{window.confirm=nativeConfirm}
  document.querySelector('#files .glyph-close').parentNode.click()
  aiDialog(b)
  const sid='aaaa1234-1111-2222-3333-eeeeeeeeeeee'
  packet('M',{user:'test',at:1234,sessions:{[b.id]:{detected:'claude',ai:{tool:'claude',source:'registry',sid,cwd:'/work/web-app',state:'active',at:1234,start:1200}}}})
  if($('resumeAI').hidden||!$('conversation').textContent.includes(sid)||$('hookOptions').open)throw Error('auto detection')
  await capture('conversation')
  packet('M',{user:'test',at:1235,sessions:{[b.id]:{detected:'ambiguous'}}})
  if(!$('resumeAI').hidden)throw Error('stale session')
  $('aiDialog').close()
  for(const [i,state] of ['running','waiting','done'].entries()){
   const at=Math.floor(Date.now()/1000)+i
   packet('M',{user:'test',at,stats:{total:100+10*i,idle:50+5*i,ram:8388608,used:2097152,gpu:44,tx:5000*i,rx:9000*i},sessions:{[b.id]:{ai:{tool:'codex',state,start:at-10,at,sid:'fixture-1234',cwd:'/work'}}}})
   if(b.s.ai.state!==state)throw Error('AI status')
  }
  if(!$('metricsText').textContent.includes('CPU 50%'))throw Error('metrics')
  aiDialog(b);$('resumeAI').click()
  await wait('resume',()=>current().s.key==='122_$8_999'&&current().state==='live')
  closeTab(active)
  split(order[1],order[2],'x');await capture('split')
  $('filesButton').click()
  if(!$('fileText')?.value.includes('npm ci'))throw Error('missing cached editor')
  $('fileFilter').value='README';$('fileFilter').dispatchEvent(new Event('input'));save()
  send('result',{data:'PASS immediate mouse paste and manual clipboard, empty tmux picker, rescan, sidebar, quick create and manual tmux, Markdown/JSON/CSV/images, recursive drop, chunked upload/download, remote files, AI discovery, Zhuyin, search, float/dock, split, AI events/resume, stats, 4 PTYs '+original+' -> '+expanded+' -> '+original+', shared login, routing, reconnect, pause. JS switch p95 ms '+times.sort((a,b)=>a-b)[189].toFixed(2)})
 }catch(e){send('result',{data:step+' '+e.stack+' '+scan?.raw+' '+current()?.raw+' '+current()?.state+' '+$('toast').textContent})}
}
selfTest()

