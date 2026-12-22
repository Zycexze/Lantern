'use strict'
// Limit auto-copy to mouse selections. Search highlights and programmatic
// selections must not replace the clipboard. Release may occur outside xterm.
function bindSelectionCopy(term,enabled,copy,requestHistory,notify,paste){
 const root=term.element
 let pending=null,replaying=false
 let anchor=null,point=null,token=null,view=null,layer=null,offset=0,loaded=false,visible=null
 const grid=root.querySelector('.xterm-screen')
 // Route WebView paste events (e.g. Shift+Insert) through the same native
 // confirmation as Ctrl+V. Do not consume the browser's raw clipboard payload.
 root.addEventListener('paste',e=>{
  e.preventDefault();e.stopImmediatePropagation()
  paste()
 },true)
 function cell(e){
  const rect=grid.getBoundingClientRect()
  const col=Math.round((e.clientX-rect.left)*term.cols/rect.width)
  const row=Math.floor((e.clientY-rect.top)*term.rows/rect.height)
  return Math.max(0,Math.min(term.rows-1,row))*term.cols+Math.max(0,Math.min(term.cols,col))
 }
 function extend(){
  if(!loaded)return
  const base=view.buffer.active.baseY
  offset=Math.min(base,Math.max(0,offset))
  view.scrollToLine(base-offset)
  const start=base*term.cols+anchor,end=(base-offset)*term.cols+point
  const first=Math.min(start,end)
  if(start===end)view.clearSelection()
  else view.select(first%term.cols,Math.floor(first/term.cols),Math.abs(end-start))
 }
 // tmux uses the alternate screen. Show a temporary, read-only copy so
 // scrolling cannot inject keys into the foreground application.
 function historyReply(d){
  if(!token||token!==d.seq||view||!root.isConnected)return
  if(!d.history?.length){
   visible=null
   notify(d.multiple?'tmux 多窗格請先放大目前窗格':'沒有可讀取的 tmux 歷史內容')
   return
  }
  const {cols,rows,options:o}=term
  const lines=d.history.concat(visible)
  layer=document.createElement('div')
  layer.className='selectionHistory'
  Object.assign(layer.style,{position:'absolute',inset:'0',zIndex:8,pointerEvents:'none',background:'#101010'})
  root.append(layer)
  const snapshot=view=new Terminal({cols,rows,scrollback:d.history.length,disableStdin:true,
   fontSize:o.fontSize,fontFamily:o.fontFamily,lineHeight:o.lineHeight,theme:o.theme})
  snapshot.open(layer)
  const text=lines.map(line=>line.replace(/[\x00-\x1f\x7f-\x9f]/g,'')).join('\r\n')
  snapshot.write('\x1b[?25l\x1b[?7l'+text,()=>{
   if(view!==snapshot)return
   loaded=true;extend()
  })
 }
 function track(e){
  if(!token)return
  point=cell(e);extend()
 }
 function wheel(e){
  if(e.ctrlKey||e.altKey||e.metaKey||!e.deltaY)return
  e.preventDefault();e.stopImmediatePropagation()
  if(pending)replay(true)
  const lines=Math.sign(e.deltaY)*Math.max(1,Math.round(Math.abs(e.deltaY)*
   (e.deltaMode===2?term.rows:e.deltaMode===1?1:0.03)))
  if(term.buffer.active.type==='alternate'&&enabled()){
   point=cell(e)
   offset=Math.max(0,offset-lines)
   if(!token&&offset){
    token='selection-'+crypto.randomUUID()
    if(requestHistory(token)){
     visible=Array.from({length:term.rows},(_,i)=>term.buffer.active.getLine(i)?.translateToString(true)||'')
    }else notify('目前連線沒有可讀取的 tmux 歷史內容')
   }
   extend()
  }else{
   term.scrollLines(lines)
   // xterm otherwise waits for another physical mousemove to update the end.
   grid.dispatchEvent(new MouseEvent('mousemove',{view:window,bubbles:true,
    buttons:1,clientX:e.clientX,clientY:e.clientY}))
  }
 }
 // In tracking mode xterm normally sends the gesture to tmux. Wait until
 // movement distinguishes a local selection from a remote click.
 function replay(local){
  const down=pending
  pending=null
  document.removeEventListener('mousemove',move,true)
  if(!down||!root.isConnected)return
  replaying=true
  try{
   const target=root.contains(down.target)?down.target:root
   target.dispatchEvent(new MouseEvent('mousedown',{
    bubbles:true,cancelable:true,view:window,detail:down.detail,
    clientX:down.clientX,clientY:down.clientY,button:0,buttons:1,shiftKey:local
   }))
  }finally{replaying=false}
 }
 function move(e){
  if(!(e.buttons&1)){clear();return}
  if(Math.hypot(e.clientX-pending.clientX,e.clientY-pending.clientY)<3)return
  replay(true)
 }
 function clear(){
  token=null;loaded=false;offset=0;visible=null
  view?.dispose();layer?.remove();view=null;layer=null
  document.removeEventListener('mousemove',track,true)
  root.removeEventListener('wheel',wheel,true)
  pending=null
  document.removeEventListener('mousemove',move,true)
  document.removeEventListener('mouseup',release,true)
  window.removeEventListener('blur',clear)
 }
 function release(e){
  if(e.button!==0)return
  if(pending){replay(false);clear();return}
  if(visible&&!loaded&&offset){
   clear()
   notify('歷史內容還沒載入，未複製。請等畫面捲動後再放開滑鼠。')
   return
  }
  const selected=(loaded?view:term).getSelection()
  if(loaded)term.clearSelection()
  clear()
  if(!root.isConnected||!enabled()||!selected)return
  copy(selected)
  if(root.contains(e.target)||document.activeElement===document.body)term.focus()
 }
 root.addEventListener('mousedown',e=>{
  if(replaying||e.button!==0)return
  clear()
  if(enabled()&&term.modes.mouseTrackingMode!=='none'&&!e.shiftKey){
   if(e.altKey||e.ctrlKey||e.metaKey||!e.target.closest('.xterm-screen'))return
   e.preventDefault()
   e.stopImmediatePropagation()
   term.focus()
   pending=e
   document.addEventListener('mousemove',move,true)
  }
  if(grid.contains(e.target)&&!e.altKey&&!e.ctrlKey&&!e.metaKey){
   anchor=point=cell(e)
   root.addEventListener('wheel',wheel,{capture:true,passive:false})
   document.addEventListener('mousemove',track,true)
  }
  document.addEventListener('mouseup',release,true)
  window.addEventListener('blur',clear)
 },true)
 term.onResize(clear)
 return historyReply
}
function clipboardKey(term,e,copy,paste){
 if(!e.ctrlKey||e.altKey||e.metaKey||e.isComposing)return false
 const copying=e.code==='KeyC'&&(e.shiftKey||term.hasSelection())
 if(!copying&&e.code!=='KeyV')return false
 // Avoid a second paste from the WebView's default shortcut.
 e.preventDefault()
 if(e.type==='keydown'&&!e.repeat){
  if(!copying)paste()
  else if(term.hasSelection())copy(term.getSelection())
 }
 return true
}
// WebView2 delivers both IME composition events and keyCode 229. Own this path
// at the parent capture phase so xterm's delayed textarea diff never runs too.
function bindIME(term){
 const field=term.textarea,root=term.element,preview=root.querySelector('.composition-view')
 let composing=false,processKey=false,ended=null,preedit='',start=0,frame=0
 const marker=document.createElement('span')
 marker.className='ime-marker'
 const stop=e=>e.stopImmediatePropagation()
 const watch=(type,fn)=>root.addEventListener(type,e=>{if(e.target===field)fn(e)},true)
 function reset(){
  cancelAnimationFrame(frame);frame=0
  composing=false;processKey=false;preedit='';preview.classList.remove('active')
  preview.textContent='';field.value=''
 }
 function paint(){
  frame=0
  if(!composing)return
  // WebView2 updates the native selection after compositionupdate. Offsets
  // are UTF-16 indices in the textarea, which can contain earlier keystrokes.
  const data=preedit
  if(!field.value.startsWith(data,start)){
   const match=field.value.lastIndexOf(data,field.selectionStart)
   if(match>=0)start=match
  }
  const offset=n=>Math.max(0,Math.min(data.length,n-start))
  const from=offset(field.selectionStart),to=offset(field.selectionEnd)
  marker.textContent=data.slice(from,to)
  preview.replaceChildren(data.slice(0,from),marker,data.slice(to))
  const grid=root.querySelector('.xterm-screen')
  const row=grid.clientHeight/term.rows,col=grid.clientWidth/term.cols
  const b=term.buffer.active
  Object.assign(preview.style,{maxWidth:grid.clientWidth+'px',top:b.cursorY*row+'px',
   lineHeight:row+'px',height:row+'px',fontSize:term.options.fontSize+'px',fontFamily:term.options.fontFamily})
  preview.classList.add('active')
  preview.style.left=Math.max(0,Math.min(b.cursorX*col,grid.clientWidth-preview.offsetWidth))+'px'
  const edge=marker.offsetLeft+(field.selectionDirection==='backward'?0:marker.offsetWidth)
  if(edge<preview.scrollLeft)preview.scrollLeft=edge
  else if(edge+2>preview.scrollLeft+preview.clientWidth)preview.scrollLeft=edge+2-preview.clientWidth
 }
 function schedule(){
  if(composing&&!frame)frame=requestAnimationFrame(paint)
 }
 field.addEventListener('selectionchange',schedule)
 watch('keydown',e=>{
  ended=null
  // xterm maps both modified Enter keys to CR. Keep Enter for submission,
  // and insert a single LF without touching the system clipboard.
  if(!composing&&!e.isComposing&&!e.altKey&&!e.metaKey&&(e.shiftKey||e.ctrlKey)&&
     (e.key==='Enter'||e.code==='Enter'||e.code==='NumpadEnter')){
   processKey=false
   e.preventDefault()
   stop(e)
   if(!e.repeat)term.input(term.modes.bracketedPasteMode?'\x1b[200~\n\x1b[201~':'\n',true)
   return
  }
  // Some IMEs report 229 for a physical shortcut without an active composition.
  if(!composing&&!e.isComposing&&e.ctrlKey&&!e.altKey&&['KeyC','KeyV'].includes(e.code)){
   processKey=false
   return
  }
  processKey=e.keyCode===229||e.key==='Process'
  if(composing||e.isComposing||processKey){stop(e);schedule()}
 })
 watch('keypress',e=>{if(composing||processKey||e.isComposing)stop(e)})
 watch('keyup',()=>{processKey=false;schedule()})
 watch('compositionstart',e=>{stop(e);ended=null;composing=true;start=field.selectionStart;preedit='';schedule()})
 watch('compositionupdate',e=>{stop(e);if(composing){preedit=e.data||'';schedule()}})
 watch('compositionend',e=>{
  stop(e)
  const value=e.data||'',commit=composing&&value&&document.activeElement===field
  reset()
  if(commit){ended=value;term.input(value,true)}
 })
 watch('input',e=>{
  if(composing||e.isComposing){stop(e);schedule();return}
  if(e.inputType==='insertFromComposition'||e.inputType==='insertCompositionText'||(ended!==null&&e.data===ended)){
   stop(e);field.value='';ended=null;return
  }
  if(processKey){
   stop(e)
   if(e.inputType==='insertText'&&e.data)term.input(e.data,true)
   else if(e.inputType==='deleteContentBackward')term.input('\x7f',true)
   field.value='';processKey=false
  }
 })
 watch('blur',reset)
 return reset
}
