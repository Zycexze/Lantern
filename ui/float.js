'use strict'
const bridge=window.chrome.webview,send=(op,data)=>bridge.postMessage({op,data})
const box=document.getElementById('screen')
const t=new Terminal({theme:{background:'#101010',foreground:'#dedede',cursor:'#ffac6a'},scrollback:2000})
const fit=new FitAddon.FitAddon()
t.loadAddon(fit);t.open(box);bindIME(t)
let autoCopy=false
const historyReply=bindSelectionCopy(t,()=>autoCopy,data=>send('copy',data),
 seq=>{send('selectionHistory',seq);return true},text=>{document.getElementById('info').textContent=text},()=>send('paste'))
t.loadAddon(new WebLinksAddon.WebLinksAddon((e,url)=>{if(e.ctrlKey)send('url',url)}))
t.onData(text=>send('input',text))
t.onResize(({cols,rows})=>bridge.postMessage({op:'resize',cols,rows}))
document.getElementById('dock').onclick=()=>send('dock')
box.oncontextmenu=e=>{e.preventDefault();if(t.hasSelection()){send('copy',t.getSelection());t.clearSelection()}else send('paste')}
t.attachCustomKeyEventHandler(e=>!clipboardKey(t,e,data=>send('copy',data),()=>send('paste')))
window.onresize=()=>fit.fit()
bridge.addEventListener('message',e=>{
 const m=JSON.parse(e.data)
 if(m.historyReply)historyReply(m.historyReply)
 if(typeof m.autoCopy==='boolean')autoCopy=m.autoCopy
 if(m.options){t.options=m.options;fit.fit()}
 if(m.snapshot!==undefined){
  t.resize(m.cols,m.rows);t.write(m.snapshot,()=>{fit.fit();t.focus()})
 }
 if(m.data)t.write(Uint8Array.from(atob(m.data),x=>x.charCodeAt(0)))
 if(m.paste)t.paste(m.paste)
 if(m.status)document.getElementById('info').textContent=m.status
})
send('ready')
