'use strict'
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
 let composing=false,processKey=false,ended=null
 const stop=e=>e.stopImmediatePropagation()
 const watch=(type,fn)=>root.addEventListener(type,e=>{if(e.target===field)fn(e)},true)
 function reset(){
  composing=false;processKey=false;preview.classList.remove('active')
  preview.textContent='';field.value=''
 }
 function show(data){
  const grid=root.querySelector('.xterm-screen')
  const row=grid.clientHeight/term.rows,col=grid.clientWidth/term.cols
  const b=term.buffer.active
  preview.textContent=data
  Object.assign(preview.style,{left:Math.min(b.cursorX,term.cols-1)*col+'px',top:b.cursorY*row+'px',
   lineHeight:row+'px',height:row+'px',fontSize:term.options.fontSize+'px',fontFamily:term.options.fontFamily})
  preview.classList.add('active')
 }
 watch('keydown',e=>{
  ended=null
  processKey=e.keyCode===229||e.key==='Process'
  if(composing||e.isComposing||processKey)stop(e)
 })
 watch('keypress',e=>{if(composing||processKey||e.isComposing)stop(e)})
 watch('keyup',()=>{processKey=false})
 watch('compositionstart',e=>{stop(e);ended=null;composing=true;show('')})
 watch('compositionupdate',e=>{stop(e);if(composing)show(e.data||'')})
 watch('compositionend',e=>{
  stop(e)
  const value=e.data||'',commit=composing&&value&&document.activeElement===field
  reset()
  if(commit){ended=value;term.input(value,true)}
 })
 watch('input',e=>{
  if(composing||e.isComposing){stop(e);return}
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
