'use strict'
let fileReply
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
 const panel=node('dialog')
 panel.id='files'
 panel.innerHTML='<div class="fileTop"><b id="fileHost"></b><div id="fileNav"></div><input id="filePath" aria-label="遠端目錄" spellcheck="false"></div>'+
 '<div class="fileSide"><div id="fileActions"><input id="fileFilter" placeholder="篩選檔名" aria-label="篩選檔名"></div><div id="fileList"></div></div>'+
 '<div class="fileMain"><div id="fileBar"><span id="fileName"></span><input id="fileSearch" placeholder="尋找文字" hidden><button id="fileSave">儲存</button></div>'+
 '<div id="fileBody"><pre id="fileLines"></pre><textarea id="fileText" aria-label="遠端文件內容" spellcheck="false" wrap="off" readonly></textarea><div id="fileEmpty">選擇左側檔案以開啟</div></div></div>'+
 '<div class="fileBottom"><span id="fileMessage" role="status"></span><span id="fileMeta"></span></div><input type="file" id="fileUpload" hidden>'
 document.body.append(panel)
 const text=$('fileText'),list=$('fileList'),path=$('filePath'),filter=$('fileFilter'),save=$('fileSave'),search=$('fileSearch'),upload=$('fileUpload')
 let r,id,dir,entries=[],doc,busy,seq=0,dirty=false,limited=false
 const join=name=>dir.replace(/\/$/,'')+'/'+name
 const message=(s,error=false)=>{$('fileMessage').textContent=s;$('fileMessage').classList.toggle('error',error)}
 const fail=e=>message(e.message||String(e),true)
 function update(){
  save.disabled=!!busy||!dirty
  text.readOnly=!!busy||!doc||doc.locked
  $('fileName').textContent=doc?(dirty?'●  ':'')+doc.path:''
  $('fileName').title=doc?.path||''
  $('fileEmpty').hidden=!!doc
  $('fileMeta').textContent=doc?(doc.locked?'唯讀  ·  ':'')+'UTF-8  ·  '+(doc.crlf?'CRLF':'LF'):''
 }
 function mark(flag){
  if(flag!==dirty){dirty=flag;send('fileDirty',{data:dirty?'yes':'no'})}
  update()
 }
 function request(op,fields){
  if(busy)throw Error('請等候目前操作完成')
  if(!id||id!==r.id||r.state!=='live')throw Error('連線已中斷，請複製未儲存內容後重新開啟檔案總管')
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>finish(null,Error('操作逾時，請重新整理並確認遠端狀態')),18000)
   function finish(data,err){
    clearTimeout(timer);busy=null;update()
    if(err)reject(err);else resolve(data)
   }
   busy={seq:++seq,finish};update();message('處理中…')
   send('files',{id,data:JSON.stringify({op,seq,...fields})})
  })
 }
 fileReply=(target,d)=>{
  if(target===r&&busy&&d.seq===busy.seq)busy.finish(d,d.error?Error(d.error):null)
 }
 function renderList(limit=300){
  list.replaceChildren()
  const q=filter.value.toLowerCase()
  let shown=0
  for(const [name,folder,link] of entries){
   if(!name.toLowerCase().includes(q))continue
   if(++shown>limit){list.append(button('顯示更多…','繼續載入',()=>renderList(limit+300)));break}
   const full=join(name),row=node('div','fileRow'+(full===doc?.path?' selected':''))
   const b=ib(folder?'folder':'document',name,()=>folder?browse(full):openFile(full))
   b.append(node('span','',name+(link?' ↗':'')));row.append(b)
   if(!folder)row.append(ib('save','下載 '+name,()=>download(full,name)))
   list.append(row)
  }
  if(!list.childElementCount)list.append(node('p','',q?'沒有符合的檔案':'空資料夾'))
  if(limited)list.append(node('p','','僅列出前 3,000 筆'))
 }
 async function browse(where){
  try{
   const d=await request('list',{path:where})
   filter.value='';path.value=dir=d.path;limited=d.limited
   entries=d.items.sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))
   renderList();list.scrollTop=0;message(entries.length+' 個項目')
  }catch(e){path.value=dir;fail(e)}
 }
 const discard=()=>!dirty||confirm('要放棄尚未儲存的修改嗎？')
 function lines(){
  const n=text.value.split('\n').length
  if(n!==Number($('fileLines').dataset.count)){
   $('fileLines').dataset.count=n
   $('fileLines').textContent=Array.from({length:Math.min(n,20000)},(_,i)=>i+1).join('\n')
  }
 }
 async function openFile(full){
  if(busy||!discard())return
  try{
   const d=await request('read',{path:full})
   const raw=Uint8Array.from(atob(d.data),c=>c.charCodeAt(0))
   if(raw.includes(0))throw Error('二進位檔案，請使用下載')
   let value
   try{value=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(raw)}
   catch{throw Error('非 UTF-8 文件，請使用下載')}
   const crlf=value.includes('\r\n')
   const mixed=/\r(?!\n)/.test(value)||(crlf&&/(^|[^\r])\n/.test(value))
   doc={path:full,version:d.version,locked:d.locked||mixed,crlf,bom:value.startsWith('\uFEFF')}
   text.value=doc.bom?value.slice(1):value;doc.original=text.value
   text.scrollTop=text.scrollLeft=0;search.hidden=true
   mark(false);lines();renderList();text.focus();text.setSelectionRange(0,0)
   message(mixed?'混合換行格式，僅供讀取':doc.locked?'此檔案僅供讀取':'Ctrl + S 儲存    ·    Ctrl + F 尋找')
  }catch(e){fail(e)}
 }
 function encode(bytes){
  if(bytes.length>524288)throw Error('檔案超過 512 KiB')
  let s=''
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
 }
 save.onclick=async()=>{
  if(!dirty||!doc||busy)return
  try{
   const content=(doc.bom?'\uFEFF':'')+(doc.crlf?text.value.replace(/\n/g,'\r\n'):text.value)
   const d=await request('save',{path:doc.path,version:doc.version,data:encode(new TextEncoder().encode(content))})
   doc.version=d.version;doc.original=text.value;mark(false);message('已儲存到遠端');text.focus()
  }catch(e){fail(e)}
 }
 async function create(folder,file){
  if(!dir||busy)return
  const name=file?.name??prompt(folder?'新增資料夾':'新增檔案')
  if(!name)return
  if(/[/\0\r\n]/.test(name)||name==='.'||name==='..')return message('請輸入單一檔名',true)
  const full=join(name),channel=id
  try{
   if(file&&file.size>524288)throw Error('檔案超過 512 KiB')
   const data=file?encode(new Uint8Array(await file.arrayBuffer())):''
   if(!panel.open||channel!==id)return
   await request(folder?'mkdir':'create',{path:full,data})
   await browse(dir)
   if(!folder&&!file&&!dirty)await openFile(full)
   else message((file?'已上傳 ':'已建立 ')+name)
  }catch(e){fail(e)}
 }
 async function download(full,name){
  try{
   const d=await request('read',{path:full})
   send('downloadFile',{name,data:d.data});message('請選擇本機儲存位置')
  }catch(e){fail(e)}
 }
 function close(){
  if(busy)return message('請等候目前操作完成')
  if(!discard())return
  doc=null;mark(false);text.value='';search.value='';panel.close();current()?.term.focus()
 }
 function show(){
  r=current()
  if(!r||r.s.direct||r.state!=='live')return warn('請先連上共用 SSH 或 tmux 分頁')
  id=r.id;dir='';entries=[];list.replaceChildren();filter.value=path.value='';search.hidden=true
  $('fileHost').textContent=label(r.host)+'  /  '+titleOf(r.s)
  $('fileLines').textContent='';delete $('fileLines').dataset.count
  update();panel.showModal();browse('')
 }
 $('filesButton').append(icon('folder'));$('filesButton').onclick=show
 $('fileNav').append(ib('up','上一層',()=>browse(join('..'))),ib('root','家目錄',()=>browse('~')),ib('terminal','目前終端目錄',()=>browse('')))
 panel.querySelector('.fileTop').append(ib('reload','重新整理',()=>browse(dir)),ib('close','返回終端 · Esc',close))
 $('fileActions').append(ib('newdoc','新增檔案',()=>create(false)),ib('newdir','新增資料夾',()=>create(true)),ib('upload','上傳檔案',()=>upload.click()))
 upload.onchange=()=>{if(upload.files[0])create(false,upload.files[0]);upload.value=''}
 panel.oncancel=e=>{e.preventDefault();if(!search.hidden){search.hidden=true;text.focus()}else close()}
 filter.oninput=()=>renderList()
 path.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)browse(path.value)}
 text.onscroll=()=>{$('fileLines').scrollTop=text.scrollTop}
 text.oninput=()=>{mark(text.value!==doc.original);lines();message(dirty?'尚未儲存':'')}
 search.onkeydown=e=>{
  if(e.key!=='Enter'||e.isComposing||!search.value)return
  const p=text.value.indexOf(search.value,text.selectionEnd)
  const start=p<0?text.value.indexOf(search.value):p
  if(start<0)return message('找不到文字')
  text.focus();text.setSelectionRange(start,start+search.value.length)
  text.scrollTop=Math.max(0,(text.value.slice(0,start).split('\n').length-4)*22)
  message('')
 }
 window.addEventListener('keydown',e=>{
  if(e.isComposing||!e.ctrlKey)return
  if(panel.open){
   if(e.code==='KeyS'){e.preventDefault();save.click()}
   if(e.code==='KeyF'){e.preventDefault();search.hidden=false;search.focus();search.select()}
  }else if(e.shiftKey&&e.code==='KeyE'&&!overview&&!document.querySelector('dialog[open]')){
   e.preventDefault();e.stopImmediatePropagation();show()
  }
 },true)
})()
