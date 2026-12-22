'use strict'
// One probe per shared SSH connection, independent of the number of tabs.
const probes=new WeakMap(),historyKey='lantern.connections.v1'
let connectionEvents=[],historySaved=true
try{
 const saved=JSON.parse(localStorage.getItem(historyKey)||'[]')
 if(Array.isArray(saved))connectionEvents=saved.filter(e=>e&&Number.isFinite(e.at)).slice(-300)
}catch{historySaved=false}
const causes=new Map([
 ['protocol','Lantern 已攔截過大或不完整的遠端訊息'],
 ['queue','Lantern 主動中止 · 傳送佇列已滿'],
 ['pipe','Lantern 主動中止 · 本機管線寫入失敗'],
 ['cancel','Lantern 已取消共用登入'],
 ['local','Lantern 本機程序發生錯誤'],
 ['server not responding','SSH 保活逾時'],
 ['connection timed out','SSH 連線逾時'],['operation timed out','SSH 操作逾時'],
 ['connection reset','連線遭重設'],['connection reset by peer','對端重設連線'],
 ['connection closed','SSH 連線已關閉'],['broken pipe','SSH 傳輸中斷'],
 ['connection closed by remote host','遠端關閉連線'],['closed by remote host','遠端關閉連線'],
 ['received disconnect','遠端傳送斷線通知'],['connection refused','對端拒絕連線'],
 ['no route to host','找不到網路路徑'],['network is unreachable','網路無法連通'],
 ['could not resolve hostname','主機名稱解析失敗'],['host key verification failed','主機金鑰驗證失敗'],
 ['permission denied','SSH 驗證失敗']
])
function probeSummary(host,now=Date.now()){
 const samples=probes.get(host)||[]
 let missed=0,ms=null
 for(let i=samples.length-1;i>=0;i--){
  const p=samples[i]
  if(p.ms!=null){ms=p.ms;break}
  if(now-p.at>=3000)missed++
 }
 return {ms,missed}
}
function recordProbe(host,at){
 const samples=probes.get(host)||[]
 samples.push({at})
 probes.set(host,samples.slice(-60))
}
function answerProbe(host,at){
 const p=probes.get(host)?.findLast(p=>p.at===at)
 if(p)p.ms=Math.max(0,Date.now()-at)
}
function saveDiagnostics(){
 try{localStorage.setItem(historyKey,JSON.stringify(connectionEvents));historySaved=true}
 catch{historySaved=false}
}
function recordConnection(r,kind,details={}){
 if(!r.s)return
 connectionEvents.push({sid:r.s.id,at:Date.now(),kind,...details})
 if(connectionEvents.length>300)connectionEvents.shift()
 saveDiagnostics()
}
function recordExit(r,m){
 if(!r.s)return
 const {reason,code,transportCode,affected}=m
 const known=causes.has(reason)||reason==='channel'||reason==='direct'
 const sample=!r.s.direct&&r.state==='live'?probeSummary(r.host):{}
 recordConnection(r,'exit',{reason:known?reason:'unknown',code:transportCode??(known&&['queue','pipe','cancel'].includes(reason)?null:code),
  affected,live:r.state==='live',...sample})
}
function describeConnection(e){
 if(e.kind==='opening')return '開始連線'
 if(e.kind==='direct')return '啟動原生 SSH'
 if(e.kind==='ready')return e.attempt?'第 '+e.attempt+' 次重連成功':'已接通工作階段'
 if(e.kind==='retry')return '第 '+e.attempt+' 次自動重連'
 if(e.kind==='pause')return '手動暫停'
 if(e.kind==='close')return '手動關閉分頁'
 if(e.kind!=='exit')return '未知事件'
 if(e.reason==='channel')return e.code===42?'找不到原 tmux 工作':'遠端工作階段結束'
 if(e.reason==='direct'&&e.code===0)return '原生 SSH 正常結束'
 return causes.get(e.reason)||(e.live?'SSH 中斷 · 原因未明':'SSH 連線失敗 · 原因未明')
}
function sampleText(s){
 return (s.ms==null?'尚無回應紀錄':'最近回應 '+s.ms+' ms')+'　連續未回應 '+(s.missed===60?'60+':s.missed)+' 次'
}
function showConnections(){
 const r=current(),d=$('connections')
 if(!r||!d.open)return
 const rows=connectionEvents.filter(e=>e.sid===r.s.id).reverse()
 $('connectionName').textContent=label(r.host)+'  /  '+titleOf(r.s)+'　·　'+stateText[r.state]
 $('probeSummary').textContent=(r.s.direct?'原生 SSH 無共用通道探測':r.state==='live'?sampleText(probeSummary(r.host)):'目前未探測')+
  '　·　自動重連 '+rows.filter(e=>e.kind==='retry').length+' 次'
 $('connectionNote').textContent=(historySaved?'本機保留所有分頁最近 300 筆事件。':'無法儲存紀錄，目前僅在記憶體保留。')+
  '此處只列出本分頁。探測超過 3 秒未回應會計入，延遲也包含遠端程式的處理時間。'
 if(d.lastEvent===connectionEvents.at(-1)&&d.session===r.s.id)return
 d.lastEvent=connectionEvents.at(-1);d.session=r.s.id
 const list=$('connectionList')
 list.replaceChildren()
 for(const e of rows){
  const line=node('div','connectionRow')
  const t=new Date(e.at),time=t.toTimeString().slice(0,8)
  line.append(node('time','',(t.getMonth()+1)+'/'+t.getDate()+' '+time))
  const body=node('div','',describeConnection(e)),details=[]
  if(causes.has(e.reason)&&!['queue','pipe','cancel','local','protocol'].includes(e.reason))details.push(e.reason)
  if(e.code!=null)details.push('exit '+e.code)
  if(e.affected>1)details.push('共用通道 '+e.affected+' 個')
  if(details.length)body.append(node('small','',details.join(' · ')))
  if(e.missed!=null)body.append(node('small','',sampleText(e)))
  if(e.kind==='exit'&&e.code!==0)body.className='connectionError'
  line.append(body);list.append(line)
 }
 if(!rows.length)list.append(node('p','','尚無紀錄'))
}
function setupConnections(){
 $('diagnose').onclick=()=>{if(current()){$('connections').showModal();showConnections()}}
 $('clearConnections').onclick=()=>{
  connectionEvents=connectionEvents.filter(e=>e.sid!==active)
  $('connections').session=null
  saveDiagnostics();showConnections()
 }
}
