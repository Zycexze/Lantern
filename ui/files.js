'use strict'
function fileReply(target,data){target.files?.reply(data)}
function validateFileBlock(d,offset,first){
 if(!Number.isSafeInteger(d.size)||d.size<offset||typeof d.version!=='string'||!d.version||
    d.version.length>256||first&&(d.size!==first.size||d.version!==first.version))
  throw Error('傳輸期間檔案資訊變更或不完整')
 const n=Math.min(524288,d.size-offset)
 const padding=(3-n%3)%3
 if(typeof d.data!=='string'||d.data.length!==Math.ceil(n/3)*4||
    !d.data.endsWith('='.repeat(padding))||/[^A-Za-z0-9+/]/.test(d.data.slice(0,d.data.length-padding)))
  throw Error('遠端檔案區塊不完整')
 return n
}
;(()=>{
 Object.assign(paths,{
  folder:'M3 6a1 1 0 0 1 1-1h6l2 2h8a1 1 0 0 1 1 1v11H3z',
  document:'M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 16h5',
  up:'M12 20V4m-7 7 7-7 7 7',
  upload:'M12 16V3M7 8l5-5 5 5M4 15v5h16v-5',
  newdir:'M3 6h7l2 2h9v11H3zM9 13h6m-3-3v6',
  newdoc:'M5 3h9l5 5v13H5zM14 3v6h5M9 14h6m-3-3v6',
  root:'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10'
 })
 const workspace=$('workspace'),toggle=$('filesButton')
 let mounted=null,downloadOwner=null,ack=null
 const dirtyPanels=new Set()
 toggle.append(icon('folder'))
 toggle.onclick=toggleFiles
 function toggleFiles(){
  const r=current()
  if(!r||overview||r.s.direct||floating.has(active))return warn('請先開啟共用 SSH 或 tmux 分頁')
  if(!r.files&&r.state!=='live')return warn('請等候連線完成')
  r.s.explorer??={}
  r.s.explorer.visible=!r.s.explorer.visible
  syncExplorer();save()
  if(!mounted)focus()
 }
 bridge.addEventListener('message',({data})=>{
  if(data.op==='downloadAck'&&ack){const finish=ack;ack=null;finish(data)}
 })
 window.syncExplorer=function(){
  const r=current()
  const wanted=r&&!overview&&!r.s.direct&&!floating.has(active)&&r.s.explorer?.visible
  if(wanted&&!r.files&&r.state==='live')r.files=makeExplorer(r)
  const next=wanted?r.files||null:null
  toggle.setAttribute('aria-pressed',String(!!next))
  toggle.classList.toggle('unsaved',!!r?.fileDirty)
  if(next!==mounted){
   mounted?.detach()
   mounted=next
   workspace.classList.toggle('hasFiles',!!next)
   next?.attach()
   layoutChanged()
  }
  next?.connect()
 }
 window.addEventListener('keydown',e=>{
  if(e.isComposing||document.querySelector('dialog[open],:popover-open'))return
  if(e.ctrlKey&&e.shiftKey&&e.code==='KeyE'&&!overview){
   document.body.classList.remove('zen')
   e.preventDefault();e.stopImmediatePropagation();toggleFiles()
  }else if(mounted&&e.target.closest?.('#files'))mounted.key(e)
 },true)
 function makeExplorer(r){
 const state=r.s.explorer
 const panel=node('section')
 const $=id=>panel.querySelector('#'+id)
 let persistTimer,initialized=false,restoring=false,limitShown=300
 const persist=(now=false)=>{
  clearTimeout(persistTimer)
  if(now)save()
  else persistTimer=setTimeout(save,250)
 }
 function remember(){
  if(restoring||!panel.isConnected)return
  state.filter=filter.value
  state.top=list.scrollTop
  state.limit=limitShown
  if(doc){
   state.file=doc.path;state.preview=!viewer.view.hidden
   if(state.preview)state.previewTop=viewer.view.scrollTop
   state.line=text.scrollTop;state.left=text.scrollLeft
   state.start=text.selectionStart;state.end=text.selectionEnd
  }else delete state.file
  persist()
 }
 function position(){
  list.scrollTop=state.top||0
  if(doc){
   if(!viewer.view.hidden)viewer.view.scrollTop=state.previewTop||0
   text.setSelectionRange(state.start||0,state.end||0)
   text.scrollTop=state.line||0;text.scrollLeft=state.left||0
  }
 }

 panel.id='files'
 panel.innerHTML='<div class="fileTop"><b id="fileHost"></b><div id="fileNav"></div><input id="filePath" aria-label="遠端目錄" spellcheck="false"></div>'+
 '<div class="fileSide"><div id="fileActions"><input id="fileFilter" placeholder="篩選檔名" aria-label="篩選檔名"></div><div id="fileList"></div></div>'+
 '<div class="fileMain"><div id="fileBar"><span id="fileName"></span><input id="fileSearch" placeholder="尋找文字" hidden><button id="fileSave">儲存</button></div>'+
 '<div id="fileBody"><pre id="fileLines"></pre><textarea id="fileText" aria-label="遠端文件內容" spellcheck="false" wrap="off" readonly></textarea><div id="fileEmpty">選擇左側檔案以開啟</div></div></div>'+
 '<div class="fileBottom"><span id="fileMessage" role="status"></span><span id="fileMeta"></span></div><input type="file" id="fileUpload" hidden>'

 const text=$('fileText'),list=$('fileList'),path=$('filePath'),filter=$('fileFilter'),saveButton=$('fileSave'),search=$('fileSearch'),upload=$('fileUpload')
 let id,dir,entries=[],doc,busy,seq=0,dirty=false,limited=false,transferring=false
 const join=name=>dir.replace(/\/$/,'')+'/'+name
 const message=(s,error=false)=>{$('fileMessage').textContent=s;$('fileMessage').title=s;$('fileMessage').classList.toggle('error',error)}
 const viewer=fileViewer(panel,message,remember)
 viewer.view.onscroll=()=>remember()
 const fail=e=>message(e.message||String(e),true)
 function update(){
  saveButton.disabled=!!busy||transferring||!dirty
  text.readOnly=!!busy||transferring||!doc||doc.locked
  const name=doc?.path.split('/').pop()||''
  if($('fileName').title!==(doc?.path||'')){
   $('fileName').replaceChildren(node('b','',name),node('span','',doc?.path.slice(0,-name.length)||''))
  }
  $('fileName').classList.toggle('unsaved',dirty)
  $('fileName').title=doc?.path||''
  if(panel.isConnected)workspace.classList.toggle('hasEditor',!!doc)
  $('fileEmpty').hidden=!!doc
  $('fileEmpty').textContent='選取檔案以開啟，或拖入檔案及資料夾'
  saveButton.hidden=!!doc?.image
  $('fileMeta').textContent=doc?.image?'圖片 · 唯讀':doc?(doc.locked?'唯讀  ·  ':'')+'UTF-8  ·  '+(doc.crlf?'CRLF':'LF'):''
 }
 function mark(flag){
  if(flag!==dirty){
   dirty=flag
   r.fileDirty=flag
   document.querySelectorAll('[data-work-id]').forEach(el=>{
    if(el.dataset.workId===r.s.id)el.classList.toggle('unsaved',flag)
   })
   if(current()===r)toggle.classList.toggle('unsaved',flag)
   if(dirty)dirtyPanels.add(panel);else dirtyPanels.delete(panel)
   send('fileDirty',{data:dirtyPanels.size?'yes':'no'})
  }
  update()
 }
 const chunk=512*1024,editorLimit=8*1024*1024
 let cancelled=false
 const cancel=button('取消','取消傳輸',()=>{cancelled=true;cancel.disabled=true})
 panel.querySelector('.fileBottom').append(cancel)
 cancel.hidden=true
 function transfer(active){
  transferring=active;cancel.hidden=!active;cancel.disabled=cancelled=false;update()
 }
 function check(){
  if(cancelled)throw Error('已取消')
  if(r.id!==id||r.state!=='live')throw Error('連線中斷')
 }
 const bytes=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KiB':(n/1048576).toFixed(1)+' MiB'
 function request(op,fields,internal=false){
  if(busy||(transferring&&!internal))throw Error('請等候目前操作完成')
  if(!id||id!==r.id||r.state!=='live')throw Error('目前未連線，修改內容已保留，請等候重新連線')
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish(null,Error('操作逾時，請重新整理並確認遠端狀態')),op==='delete'?300000:op==='previewDelete'?125000:65000)
   function finish(data,err){
    clearTimeout(timer);busy=null;update()
    if(err)reject(err);else resolve(data)
   }
   busy={seq:++seq,finish};update();if(!transferring)message('處理中…')
   send('files',{id,data:JSON.stringify({op,seq,...fields})})
  })
 }
 function reply(d){
  if(busy&&d.seq===busy.seq)busy.finish(d,d.error?Error(d.error):null)
 }
 function renderList(limit=300){
  limitShown=limit
  list.replaceChildren()
  const q=filter.value.toLowerCase()
  let shown=0
  for(const entry of entries){
   const [name,folder,link,version]=entry
   if(!name.toLowerCase().includes(q))continue
   if(++shown>limit){list.append(button('顯示更多…','繼續載入',()=>renderList(limit+300)));break}
   const full=join(name),row=node('div','fileRow'+(full===doc?.path?' selected':''))
   if(folder&&!link)row.dataset.destination=full
   const b=ib(folder?'folder':'document',name,()=>folder?browse(full):openFile(full))
   b.append(node('span','',name+(link?' ↗':'')));row.append(b)
   if(!folder)row.append(ib('save','下載 '+name,()=>download(full,name)))
   if(version){
    row.append(ib('trash','刪除 '+name,()=>removeEntry(entry)))
    row.onkeydown=e=>{if(e.key==='Delete'&&!e.repeat){e.preventDefault();removeEntry(entry)}}
   }
   list.append(row)
  }
  if(!list.childElementCount)list.append(node('p','',q?'沒有符合的檔案':'空資料夾'))
  if(limited)list.append(node('p','','僅列出前 3,000 筆'))
 }
 async function browse(where,keep=where===dir){
  try{
   const d=await request('list',{path:where})
   const scroll=keep?(restoring?state.top:list.scrollTop):0
   filter.value=keep?(restoring?state.filter||'':filter.value):''
   path.value=dir=state.dir=d.path;limited=d.limited
   entries=d.items.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
   renderList(keep?(state.limit||limitShown):300);list.scrollTop=scroll||0;remember();message(entries.length+' 個項目')
   return true
  }catch(e){path.value=dir;fail(e)}
 }
 async function removeEntry(entry){
  if(busy||transferring||!entries.includes(entry))return
  const [name,folder,link,version]=entry,full=join(name)
  const opened=doc?.path===full||(folder&&!link&&doc?.path.startsWith(full+'/'))
  if(opened&&dirty)return message('此檔案有未儲存的修改，請先儲存或放棄修改',true)
  if(opened&&!folder&&!link&&doc.version!==version)return message('檔案版本不同，請重新整理並開啟確認',true)
  const kind=link?'符號連結':folder?'資料夾':'檔案'
  try{
   let token,detail=link?'只會移除連結，保留目標。':'此操作無法復原。'
   if(folder&&!link){
    const info=await request('previewDelete',{path:full,version})
    token=info.token
    detail=info.files+' 個檔案或連結、'+info.dirs+' 個子資料夾，共 '+bytes(info.size)+'。\n將永久刪除所有內容，無法復原。'
   }
   if(!panel.isConnected)return
   if(!confirm('永久刪除遠端'+kind+'？\n\n'+label(r.host)+'\n'+full+'\n\n'+detail)){message('已取消刪除');return}
   await request('delete',{path:full,version,token})
   if(opened){doc=null;viewer.reset();text.value='';search.hidden=true;mark(false)}
   if(await browse(dir))message('已刪除 '+name)
  }catch(e){fail(e)}
 }
 const discard=()=>!dirty||confirm('要放棄尚未儲存的修改嗎？')
 function lines(){
  const n=text.value.split('\n').length
  if(n!==Number($('fileLines').dataset.count)){
   $('fileLines').dataset.count=n
   $('fileLines').textContent=Array.from({length:Math.min(n,20000)},(_,i)=>i+1).join('\n')
  }
 }
 async function openFile(full,resume=false){
  if(doc?.path===full&&dirty){(viewer.view.hidden?text:viewer.view).focus();return}
  if(busy||transferring||!discard())return
  try{
   const focusEditor=!resume&&panel.isConnected
   const d=await request('read',{path:full,offset:0})
   validateFileBlock(d,0)
   if(d.size>editorLimit)throw Error('編輯器限 8 MiB，請使用下載')
   const first=decodeBytes(d.data)
   const raw=new Uint8Array(d.size)
   raw.set(first)
   for(let offset=first.length;offset<raw.length;offset+=chunk){
    const next=await request('read',{path:full,offset,version:d.version})
    validateFileBlock(next,offset,d)
    raw.set(decodeBytes(next.data),offset)
   }
   const image=viewer.isImage(full)
   if(!image&&raw.includes(0))throw Error('二進位檔案，請使用下載')
   let value
   try{value=image?'':new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw)}
   catch{throw Error('非 UTF-8 文件，請使用下載')}
   const crlf=value.includes('\r\n')
   const mixed=/\r(?!\n)/.test(value)||(crlf&&/(^|[^\r])\n/.test(value))
   doc={path:full,version:d.version,image,locked:image||d.locked||mixed,crlf,bom:value.startsWith('\uFEFF')}
   text.value=doc.bom?value.slice(1):value;doc.original=text.value
   text.scrollTop=text.scrollLeft=0;search.hidden=true
   const top=list.scrollTop
   mark(false);lines();renderList(limitShown);list.scrollTop=top
   viewer.open(full,raw,resume?state.preview:undefined,resume?state.previewTop:0)
   if(!resume){
    if(focusEditor&&panel.isConnected&&!r.box.contains(document.activeElement))(viewer.view.hidden?text:viewer.view).focus()
    text.setSelectionRange(0,0);state.file=full;state.start=state.end=state.line=state.left=0;remember()
   }
   message(image?'圖片預覽':mixed?'混合換行格式，僅供讀取':doc.locked?'此檔案僅供讀取':'Ctrl + S 儲存    ·    Ctrl + F 尋找')
  }catch(e){fail(e)}
 }
 function encode(bytes){
  if(bytes.length>chunk)throw Error('傳輸區塊過大')
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
 }
 saveButton.onclick=async()=>{
  if(!dirty||!doc||busy||transferring)return
  transfer(true)
  try{
   const content=(doc.bom?'\uFEFF':'')+(doc.crlf?text.value.replace(/\n/g,'\r\n'):text.value)
   const blob=new Blob([content])
   if(blob.size>editorLimit)throw Error('編輯器限 8 MiB')
   const d=await writeFile(blob,doc.path,doc.version)
   const entry=entries.find(([name])=>join(name)===doc.path)
   if(entry)entry[3]=d.version
   doc.version=d.version;doc.original=text.value;mark(false);message('已儲存到遠端');if(panel.contains(document.activeElement))(viewer.view.hidden?text:viewer.view).focus()
  }catch(e){fail(e)}finally{transfer(false)}
 }
 async function create(folder){
  if(!dir||busy||transferring)return
  const name=prompt(folder?'新增資料夾':'新增檔案')
  if(!name)return
  if(/[/\0\r\n]/.test(name)||name==='.'||name==='..')return message('請輸入單一檔名',true)
  const full=join(name)
  try{
   await request(folder?'mkdir':'create',{path:full,data:''})
   if(!await browse(dir))return
   if(!folder&&!dirty)await openFile(full)
   else message('已建立 '+name)
  }catch(e){fail(e)}
 }
 async function writeFile(blob,full,version){
  let part,stamp
  try{
   for(let offset=0;offset<blob.size||offset===0;offset+=chunk){
    check()
    const end=Math.min(blob.size,offset+chunk),more=end<blob.size
    const data=encode(new Uint8Array(await blob.slice(offset,end).arrayBuffer()))
    check()
    message((version?'儲存 ':'上傳 ')+full.split('/').pop()+'  ·  '+bytes(offset)+' / '+bytes(blob.size))
    const reply=await request(version?'save':'create',{path:full,data,offset,more,part,stamp,version},true)
    if(!more)return reply
    if(!reply.part||!reply.stamp)throw Error('遠端不支援分塊傳輸')
    part=reply.part;stamp=reply.stamp
   }
  }catch(e){
   if(part)try{await request('abort',{path:full,part,stamp},true)}catch{}
   throw e
  }
 }
 async function uploadFiles(roots,destination){
  if(!roots.length)return
  if(!dir||busy||transferring)return message('請等候目前操作完成',true)
  transfer(true)
  let done=0,folders=0
  const errors=[]
  async function visit(entry,base){
   check()
   const name=entry.name
   try{
    if(!name||/[/\0\r\n]/.test(name)||['.','..'].includes(name))throw Error('檔名無效')
    const full=base.replace(/\/$/,'')+'/'+name
    if(entry.isDirectory){
     message('建立資料夾 '+name)
     await request('mkdir',{path:full},true)
     folders++
     const reader=entry.createReader()
     while(true){
      check()
      const batch=await new Promise((ok,no)=>reader.readEntries(ok,no))
      if(!batch.length)break
      for(const child of batch)await visit(child,full)
     }
    }else{
     const file=entry.isFile?await new Promise((ok,no)=>entry.file(ok,no)):entry
     await writeFile(file,full)
     done++
    }
   }catch(e){
    check()
    errors.push(name+'  ·  '+e.message)
   }
  }
  try{
   for(const entry of roots)await visit(entry,destination)
  }catch(e){errors.push(e.message)}finally{transfer(false)}
  if((done||folders)&&id===r.id&&!await browse(dir))return
  const report='已上傳 '+done+' 個檔案、'+folders+' 個資料夾'
  message(errors.length?report+'  ·  '+errors[0]:report+'  →  '+destination,!!errors.length)
  if(errors.length)$('fileMessage').title=errors.join('\n')
 }
 function local(op,fields){
  return new Promise((resolve,reject)=>{
   ack=d=>d.error?reject(Error(d.error)):resolve(d)
   send(op,fields)
  })
 }
 async function download(full,name){
  if(busy||transferring)return
  if(downloadOwner)return message('另一個分頁正在下載，請稍候',true)
  downloadOwner=panel
  const channel=id
  transfer(true)
  try{
   if((await local('downloadStart',{id:channel,name:name.split('/').pop()})).cancel)return message('已取消下載')
   let offset=0,first
   for(;;){
    check()
    const d=await request('read',{path:full,offset,version:first?.version},true)
    check()
    const length=validateFileBlock(d,offset,first)
    if(!first)first={size:d.size,version:d.version}
    offset+=length
    const last=offset===d.size
    await local('downloadChunk',{id:channel,name:last?'last':'more',data:d.data})
    message('下載 '+name+'  ·  '+bytes(offset)+' / '+bytes(d.size))
    if(last)break
   }
   message('已下載 '+name)
  }catch(e){send('downloadCancel',{id:channel});fail(e)}finally{downloadOwner=null;transfer(false)}
 }
 function close(){
  if(panel.isConnected)toggleFiles()
 }
 function attach(){
  workspace.append(panel)
  workspace.classList.toggle('hasEditor',!!doc)
  workspace.style.setProperty('--explorer-width',state.width?state.width+'px':'clamp(208px,22vw,262px)')
  workspace.style.setProperty('--editor-height',(state.height||56)+'%')
  position()
 }
 function detach(){
  remember()
  panel.remove()
  workspace.classList.remove('hasEditor')
 }
 function disconnected(){
  if(busy)busy.finish(null,Error('連線中斷，請重新確認遠端狀態'))
  if(transferring)cancelled=true
  id=null
  message('連線中斷，已保留編輯內容',true)
 }
 async function restorePanel(){
  restoring=true
  try{
   const savedFile=state.file
   const ok=await browse(state.dir||'',true)
   if(!ok&&state.dir&&r.state==='live')await browse('',true)
   if(savedFile&&!doc&&r.state==='live')await openFile(savedFile,true)
   position()
  }finally{restoring=false;if(id)remember()}
 }
 function connect(){
  $('fileHost').textContent='檔案總管'
  $('fileHost').title=label(r.host)+' / '+titleOf(r.s)
  if(r.state!=='live'||id===r.id||transferring||busy||restoring)return
  id=r.id
  if(!initialized){initialized=true;restorePanel()}
  else{
   if(dir)browse(dir,true)
   else restorePanel()
  }
 }
 function canClose(){
  if(busy||transferring){warn('檔案操作進行中，請稍候再關閉分頁');return false}
  return !dirty||confirm(label(r.host)+' / '+titleOf(r.s)+'\n'+doc.path+'\n關閉分頁並放棄尚未儲存的修改？')
 }
 function dispose(){
  if(panel.isConnected)detach()
  clearTimeout(persistTimer)
  viewer.reset();mark(false)
  r.files=null
 }
 function resize(handle,horizontal){
  handle.onpointerdown=e=>{
   e.preventDefault()
   handle.setPointerCapture(e.pointerId)
   const bounds=workspace.getBoundingClientRect()
   handle.onpointermove=ev=>{
    if(horizontal){
     state.width=Math.round(Math.max(205,Math.min(bounds.width*.48,bounds.right-ev.clientX)))
     workspace.style.setProperty('--explorer-width',state.width+'px')
    }else{
     state.height=Math.round(Math.max(25,Math.min(78,(ev.clientY-bounds.top)*100/bounds.height)))
     workspace.style.setProperty('--editor-height',state.height+'%')
    }
   }
   handle.onlostpointercapture=()=>{handle.onpointermove=null;persist(true)}
  }
 }
 const sideGrip=node('div','sideGrip'),editorGrip=node('div','editorGrip')
 panel.querySelector('.fileSide').append(sideGrip)
 panel.querySelector('.fileMain').append(editorGrip)
 resize(sideGrip,true);resize(editorGrip,false)
 $('fileBar').append(ib('close','關閉檔案',()=>{
  if(busy||transferring||!discard())return
  doc=null;viewer.reset();text.value='';search.hidden=true;mark(false);renderList(limitShown);remember();r.term.focus()
 }))
 list.addEventListener('scroll',()=>remember())
 text.addEventListener('select',()=>remember())
 text.addEventListener('blur',()=>remember())
 $('fileNav').append(ib('up','上一層',()=>browse(join('..'))),ib('root','家目錄',()=>browse('~')),ib('terminal','目前終端目錄',()=>browse('')))
 panel.querySelector('.fileTop').append(ib('reload','重新整理',()=>browse(dir)),ib('close','收合檔案總管 · Ctrl+Shift+E',close))
 $('fileActions').append(ib('newdoc','新增檔案',()=>create(false)),ib('newdir','新增資料夾',()=>create(true)),ib('upload','上傳檔案',()=>upload.click()))
 upload.multiple=true
 upload.onchange=()=>{uploadFiles([...upload.files],dir);upload.value=''}
 const dropTarget=e=>e.target.closest('[data-destination]')
 function clearDrop(){
  panel.classList.remove('dropping')
  list.querySelector('.dropFolder')?.classList.remove('dropFolder')
 }
 panel.ondragover=e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault()
  if(!dir||busy||transferring){e.dataTransfer.dropEffect='none';return}
  e.dataTransfer.dropEffect='copy'
  const row=dropTarget(e)
  list.querySelector('.dropFolder')?.classList.remove('dropFolder')
  row?.classList.add('dropFolder')
  panel.classList.add('dropping')
  message('放開以上傳至 '+(row?.dataset.destination||dir))
 }
 panel.ondragleave=e=>{
  if(!panel.contains(e.relatedTarget)&&panel.classList.contains('dropping')){clearDrop();message('')}
 }
 panel.ondrop=e=>{
  if(!e.dataTransfer.types.includes('Files'))return
  e.preventDefault();clearDrop()
  const roots=[...e.dataTransfer.items].filter(item=>item.kind==='file')
   .map(item=>item.webkitGetAsEntry?.()||item.getAsFile()).filter(Boolean)
  uploadFiles(roots.length?roots:[...e.dataTransfer.files],dropTarget(e)?.dataset.destination||dir)
 }

 filter.oninput=()=>{renderList();remember()}
 path.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)browse(path.value)}
 text.onscroll=()=>{$('fileLines').scrollTop=text.scrollTop;remember()}
 text.oninput=()=>{mark(text.value!==doc.original);lines();remember();message(dirty?'尚未儲存':'')}
 search.onkeydown=e=>{
  if(e.key!=='Enter'||e.isComposing||!search.value)return
  const p=text.value.indexOf(search.value,text.selectionEnd)
  const start=p<0?text.value.indexOf(search.value):p
  if(start<0)return message('找不到文字')
  text.focus();text.setSelectionRange(start,start+search.value.length)
  text.scrollTop=Math.max(0,(text.value.slice(0,start).split('\n').length-4)*22)
  message('')
 }
 function key(e){
  if(e.key==='Escape'){
   e.preventDefault()
   if(!search.hidden){search.hidden=true;text.focus()}else r.term.focus()
  }
  if(!e.ctrlKey)return
  if(e.code==='KeyS'){e.preventDefault();saveButton.click()}
  if(e.code==='KeyF'&&doc&&!doc.image){e.preventDefault();viewer.source();search.hidden=false;search.focus();search.select()}
 }
 update()
 function locked(){
  if(busy)busy.finish(null,Error('Lantern 已鎖定，傳輸已停止'))
  if(transferring)cancelled=true
 }
 return {attach,detach,connect,disconnected,canClose,dispose,key,reply,locked}
 }
})()
