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
   await wait('restore',()=>order.length===4&&runtime.get(order[0]).state==='paused'&&order.slice(1).every(id=>runtime.get(id).state==='live'))
   if(active!==order[2]||current().host.host!=='web-app')throw Error('wrong restored focus')
   if(leafIds(layout).length!==2||!byId(order[0]).pin||byId(order[0]).alias!=='部署'||byId(order[0]).note!=='後端')throw Error('saved metadata/layout')
   send('result',{data:'PASS restart, persisted panes, notes, pin, order, active tab, paused session, auto-attach'})
   return
  }
  await wait('config',()=>loaded&&aliases.length===5)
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
  for(const h of ['dev-api','web-app']){
   $('overview').click()
   Array.from(document.querySelectorAll('.hostrow')).find(row=>row.querySelector('strong').textContent===h).click()
   await wait('scan '+h,()=>!$('import').disabled&&found.length===2)
   $('import').click()
   await wait('attach '+h,()=>[...runtime.values()].every(r=>r.state==='live'))
  }
  if(order.length!==4)throw Error('wrong count')
  const four={host:'four',port:0,sessions:[]}
  manage(four)
  await wait('4 tmux scan',()=>!$('import').disabled&&found.length===4)
  await capture('chooser')
  const pid=scan.raw.match(/process \d+/)[0]
  $('import').click()
  openShell(four)
  await wait('share scan+4+shell',()=>four.sessions.length===5&&four.sessions.every(s=>screen(runtime.get(s.id)).includes(pid)))
  for(const s of [...four.sessions])closeTab(s.id)
  hosts=hosts.filter(h=>h!==four)
  select(order[2])
  const a=runtime.get(order[0]),b=runtime.get(order[2]),old=a.id
  step='Zhuyin event order'
  b.term.focus()
  const input=b.term.textarea,received=[]
  const listener=b.term.onData(v=>received.push(v))
  const dispatch=(type,data)=>input.dispatchEvent(new CompositionEvent(type,{bubbles:true,data}))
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
  findOpen();$('needle').value='注音';searchText()
  if(!b.term.hasSelection())throw Error('search')
  clearFind();b.term.clearSelection()
  detach(b);await wait('float window',()=>floating.has(b.s.id))
  send('dock',{id:b.s.id});await wait('dock window',()=>!floating.has(b.s.id))
  editSession(a.s);$('alias').value='部署';$('memo').value='後端';$('pinned').checked=true;$('editSave').click()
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
  select(order[0]);a.term.input('drop\r')
  await wait('reconnect',()=>a.state==='live'&&a.id!==old)
  if(!screen(b).includes('web-app received marker'))throw Error('lost other tab')
  pause(a.s);restore()
  if(a.state!=='paused')throw Error('paused was resumed')
  const h={host:'gone',port:0,sessions:[{key:'123_$1_111',name:'api',id:uid()}]}
  hosts.push(h);openSession(h.sessions[0])
  await wait('missing',()=>current().state==='missing')
  await capture('missing')
  closeTab(active);hosts.pop();select(order[2])
  const packet=(name,data)=>receiveEvent(b,{name,data:btoa(JSON.stringify(data))})
  $('filesButton').click()
  await wait('list remote files',()=>document.querySelector('.fileRow'))
  document.querySelector('.fileRow [title="README.md"]').click()
  await wait('open remote file',()=>$('fileText').value.includes('npm ci'))
  await capture('filesnarrow');await capture('fileswide');await capture('files')
  $('fileText').value+='測試';$('fileText').dispatchEvent(new Event('input'))
  $('fileSave').click()
  await wait('save file',()=>$('fileMessage').textContent.includes('已儲存'))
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
  send('result',{data:'PASS remote files, AI discovery, Zhuyin, search, float/dock, split, AI events/resume, stats, 4 PTYs '+original+' -> '+expanded+' -> '+original+', shared login, routing, reconnect, pause. JS switch p95 ms '+times.sort((a,b)=>a-b)[189].toFixed(2)})
 }catch(e){send('result',{data:step+' '+e.stack+' '+scan?.raw+' '+current()?.raw+' '+current()?.state+' '+$('toast').textContent})}
}
selfTest()

