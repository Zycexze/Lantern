'use strict'
const paths={
 home:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 plus:'M5 12h14M12 5v14',search:'M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0',
 server:'M5 3.5h14q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2zM5 13.5h14q2 0 2 2v3q0 2-2 2H5q-2 0-2-2v-3q0-2 2-2zM6.5 7h.3m-.3 10h.3M10 7h.3m-.3 10h.3',
 reload:'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
 arrow:'M4 12h16m-6-6 6 6-6 6',terminal:'M4 6l6 6-6 6m9 0h7',
 done:'M4 12l5 5L20 6',panes:'M4 4h16q1 0 1 1v14q0 1-1 1H4q-1 0-1-1V5q0-1 1-1zm6 0v16m0-8h11',
 star:'M12 2.8l2.88 5.86 6.47.94-4.68 4.56 1.11 6.44L12 17.56 6.22 20.6l1.11-6.44-4.68-4.56 6.47-.94Z',
 time:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3.5 2',
 gear:'M9 3l1-1h4l.8 2.6 2 .9 2.5-1 2 3-1.5 2.3.2 2.1 2 1.8-1.4 3.8-2.8.2-1.6 1.4-.4 2.7H9l-.8-2.5-2-1.2-2.3.4-2-3.6 1.8-2.2-.1-2L2 8l2-3.3 2.7.7L9 4ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
 close:'M6 6l12 12M18 6 6 18',pause:'M8 5v14m8-14v14',side:'M3 4h18v16H3zM9 4v16',
 keys:'M2 5h20v14H2zM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.4M3 12h.4M3 18h.4',
 moon:'M21 14A9.3 9.3 0 0 1 10 3a9.2 9.2 0 1 0 11 11z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
 more:'M5 12h.1M12 12h.1M19 12h.1',down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',trash:'M4 6h16m-11 0V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7'
}
function icon(k){
 const s=document.createElementNS('http://www.w3.org/2000/svg','svg')
 s.setAttribute('viewBox','0 0 24 24');s.setAttribute('class','ico glyph-'+k)
 const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[k]);s.append(p);return s
}
function ib(k,title,fn,text=''){
 const b=button(text,title,fn);b.prepend(icon(k));b.setAttribute('aria-label',title);return b
}
let overview=true,mode='',aliases=[],configWarning='',loaded=false,hints={},page='overview'
const marked=new Set(),prefs={}
try{
 const legacy=JSON.parse(localStorage.getItem('desktop')||'{}')
 if(legacy&&typeof legacy==='object'&&!Array.isArray(legacy))Object.assign(prefs,legacy)
}catch{/* Corrupt legacy settings must not prevent workspace startup. */}
prefs.stars??=[];prefs.appearance??='dark';prefs.font??=16
const titleFor={overview:'主機管理',favorites:'我的收藏',recent:'最近使用'}
const ident=h=>JSON.stringify([h.host,h.port])
const starred=h=>prefs.stars.includes(ident(h))
function appearance(){
 send('theme',{data:prefs.appearance})
 document.body.classList.toggle('dark',prefs.appearance==='dark')
 $('theme').replaceChildren(icon(prefs.appearance==='dark'?'sun':'moon'))
 for(const key of ['appearance','font'])$(key).value=prefs[key]
 if(typeof applyTools==='function')applyTools()
 layoutChanged()


}
function setupHome(){
 tabs.addEventListener('wheel',e=>{if(e.deltaY&&tabs.scrollWidth>tabs.clientWidth){e.preventDefault();tabs.scrollLeft+=e.deltaY}},{passive:false})
 for(const [id,k] of Object.entries({overview:'server',favorites:'star',recent:'time',settings:'gear',restore:'reload',toggle:'side',back:'terminal',start:'plus',reload:'reload',add:'plus',cancel:'close',keys:'keys',newtab:'plus',rescan:'reload'}))$(id).prepend(icon(k))
 for(const sel of ['.filter','.search'])document.querySelector(sel).prepend(icon('search'))
 for(const k in titleFor)$(k).onclick=()=>showHome(k==='overview'&&!hosts.length?'from':'mine',k)
 for(const k of ['mine','from'])$(k).onclick=()=>showHome(k)

 for(let value=10;value<=28;value++)$('font').add(new Option(value+' px',value))
 for(const k of ['appearance','font'])$(k).onchange=e=>{prefs[k]=k==='font'?+e.target.value:e.target.value;appearance()}
 for(const [key,id] of [['settings','prefs'],['keys','shortcuts']]){
  $(key).onclick=()=>$(id).showModal()
  const close=$(id).querySelector('button');close.append(icon('close'));close.onclick=()=>$(id).close()
  $(id).onclose=focus
 }
 for(const [name,keys] of [['快速切換工作','Ctrl + Shift + K'],['最近兩個分頁','Ctrl + Tab'],['搜尋主機','/'],['回到終端','Esc'],['複製選取文字','Ctrl + C'],['貼上','Ctrl + V']]){
  const r=node('label','',name);r.append(node('kbd','',keys));$('shortcuts').append(r)
 }
 $('theme').onclick=()=>{prefs.appearance=prefs.appearance==='dark'?'light':'dark';appearance()}
 const narrow=matchMedia('(max-width:800px)')
 const resizeNav=()=>document.body.classList.toggle('compact',narrow.matches)
 resizeNav();narrow.onchange=resizeNav
 $('toggle').onclick=()=>{document.body.classList.toggle('compact');layoutChanged()}
 document.querySelector('main').addEventListener('pointerdown',e=>{
  if(narrow.matches&&!e.target.closest('#toggle'))document.body.classList.add('compact')
 })
 $('back').onclick=()=>select(active)
 $('newtab').onclick=()=>quickSession(current()?.host)
 $('filter').oninput=paintHome
 $('filter').onkeydown=e=>{if(e.key==='Escape'&&$('filter').value){e.stopPropagation();$('filter').value='';paintHome()}}
 $('reload').onclick=()=>{loaded=false;paintHome();send('config')}
 $('all').onchange=()=>{
  for(const name of selectable())if($('all').checked)marked.add(name);else marked.delete(name)
  paintHome()
 }
 $('batch').onclick=()=>{
  const added=[...marked].filter(x=>!existing(x))
  for(const host of added)hosts.push({host,port:0,sessions:[]})
  marked.clear();save();showHome('mine');warn('已匯入 '+added.length+' 台主機')
 }
 window.addEventListener('keydown',e=>{
  if(e.target.closest?.('#files,.tabNameInput')||document.querySelector('dialog[open],:popover-open'))return
  if(e.key==='Escape'&&narrow.matches&&!document.body.classList.contains('compact')){document.body.classList.add('compact');return}
  if(!overview)return
  if(e.key==='Escape'&&active)select(active)
  if(e.key==='/'&&document.activeElement!==$('filter')){e.preventDefault();$('filter').focus()}
  if(e.key==='Enter'&&document.activeElement===$('filter'))document.querySelector('#hostlist .hostrow')?.click()
 })
 appearance()
}
function existing(name){return hosts.find(h=>!h.port&&h.host.toLowerCase()===name.toLowerCase())}
function addressOf(h){
 const d=hints[h.host]||{},port=h.port||d.port
 const addr=d.hostname||h.host
 return (d.user&&!addr.includes('@')?d.user+'@':'')+addr+(port?':'+port:'')
}
function matching(h){return (label(h)+' '+addressOf(h)).toLowerCase().includes($('filter').value.trim().toLowerCase())}
function selectable(){return aliases.filter(host=>matching({host})&&!existing(host))}
function showHome(next,key='overview'){
 if(innerWidth<=800)document.body.classList.add('compact')
 mode=next;page=key;overview=true;$('filter').value='';current()?.term.blur();render()
}
function menuFor(h,target){
 const menu=$('menu');menu.replaceChildren()
 function entry(k,text,fn){menu.append(ib(k,text,()=>{menu.hidePopover();fn()},text))}
 entry('terminal','原生 SSH · 獨立登入',()=>openShell(h,true))
 if(!hosts.includes(h))entry('save','加入我的主機',()=>{hosts.push(h);marked.delete(h.host);save();render()})
 else entry('trash','從我的主機移除',()=>forget(h))
 menu.showPopover()
 const rect=target.getBoundingClientRect()
 menu.style.left=Math.max(4,rect.right-menu.offsetWidth)+'px'
 menu.style.top=(rect.bottom+menu.offsetHeight+6>innerHeight?rect.top-menu.offsetHeight-6:rect.bottom+6)+'px'
}
function paintHome(){
 if(!mode)mode=hosts.length?'mine':'from'
 const config=mode==='from'&&page==='overview'
 $('place').textContent=titleFor[page];$('back').hidden=!active
 $('modes').hidden=page!=='overview'
 for(const k of ['mine','from']){
  $(k).classList.toggle('picked',mode===k)
  $(k).replaceChildren(k==='mine'?'我的主機':'SSH Config',node('span','',String(k==='mine'?hosts.length:aliases.length)))
 }
 $('check').hidden=!config;$('reload').hidden=!config
 $('source').textContent=config?(configWarning||(loaded?'~/.ssh/config':'正在讀取設定…')):''
 document.querySelector('.listhead').hidden=!config

 const list=$('hostlist');list.replaceChildren()
 $('empty').classList.toggle('importing',config)
 const configs=aliases.map(host=>existing(host)||{host,port:0,sessions:[]})
 let rows=config?configs:hosts
 if(page==='favorites')rows=[...hosts,...configs.filter(h=>!hosts.includes(h))].filter(starred)
 if(page==='recent')rows=hosts.filter(h=>h.lastUsed).sort((a,b)=>b.lastUsed-a.lastUsed)
 for(const h of rows.filter(matching)){
  const saved=hosts.includes(h),name=h.host
  const action=()=>h.sessions.length?chooseHost(h):manage(h)
  const row=node('div','hostrow','',action)
  if(config){
   const box=node('input');box.type='checkbox';box.checked=saved||marked.has(name);box.disabled=saved;box.setAttribute('aria-label',name)
   box.onclick=e=>e.stopPropagation()
   box.onchange=()=>{if(box.checked)marked.add(name);else marked.delete(name);updateCount()}
   if(!saved)row.onclick=()=>box.click()
   row.append(box)
  }
  const on=starred(h)
  const star=ib('star',on?'取消收藏':'加入收藏',()=>{
   if(on)prefs.stars=prefs.stars.filter(id=>id!==ident(h));else prefs.stars.push(ident(h))
   appearance();paintHome()
  })
  star.className=on?'starred':'favorite'
  const more=ib('more','其他連線方式與主機管理',()=>menuFor(h,more))
  const col=node('div','identity'),title=node('strong','',name);title.title=name
  col.append(icon('server'),title,star)
  const d=hints[name]||{},addr=(d.user&&!name.includes('@')?d.user+'@':'')+(d.hostname||name)
  const endpoint=node('span','endpoint',addr),port=node('span','port',String(h.port||d.port||'預設'))
  endpoint.title=addr
  const controls=node('div','connects')
  controls.append(ib('terminal','SSH 終端 · 共用登入，無須 tmux',()=>openShell(h),'SSH'),ib('panes','掃描 tmux 工作',()=>manage(h),'tmux'),more)
  const sessions=h.sessions.filter(s=>runtime.has(s.id))
  if(sessions.length){
   const count=node('span','sessiontotal',String(sessions.length))
   count.title='切換到上次使用的工作'
   col.insertBefore(count,star)
  }
  row.append(col,endpoint,port,controls);list.append(row)
 }
 document.querySelector('.columns').hidden=!list.children.length
 if(!list.children.length){
  const blank=node('div','blank','')
  blank.append(node('b','',$('filter').value?'找不到相符的主機':page==='favorites'?'點主機名稱旁的星號加入收藏':page==='recent'?'最近使用的主機會顯示在這裡':config?'沒有可匯入的別名':'尚未加入主機'))
  blank.append(button(config?'手動新增':'查看 SSH Config','',()=>config?manage():showHome('from')))
  list.append(blank)
 }
 updateCount()
}
function updateCount(){
 const available=selectable(),count=available.filter(x=>marked.has(x)).length
 $('all').disabled=!available.length;$('all').checked=count>0&&count===available.length
 $('all').indeterminate=count>0&&count<available.length
 $('batch').disabled=!marked.size;$('batch').textContent=marked.size?'匯入 '+marked.size+' 台主機':'匯入所選'
}
