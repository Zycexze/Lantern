'use strict'
// Only build known DOM elements. Never insert remote HTML or fetch embedded resources.
function renderMarkdown(root,source){
 let count=0
 function write(parent,tokens){
  for(const t of tokens){
   if(++count>24000)throw Error('文件結構過大，請切換原始碼')
   const add=(tag,value='')=>{const el=node(tag,'',value);parent.append(el);return el}
   switch(t.type){
    case 'space':break
    case 'hr':case 'br':add(t.type);break
    case 'heading':write(add('h'+t.depth),t.tokens);break
    case 'blockquote':case 'strong':case 'em':case 'del':write(add(t.type),t.tokens);break
    case 'paragraph':write(add('p'),t.tokens);break
    case 'code':add('pre').append(node('code','',t.text));break
    case 'codespan':add('code',t.text);break
    case 'image':add('span','[圖片 · '+(t.text||'未命名')+']');break
    case 'link':{
     const label=add('span')
     label.className='docLink';label.title=t.href
     write(label,t.tokens)
     break
    }
    case 'list':{
     const list=add(t.ordered?'ol':'ul')
     if(t.ordered)list.start=t.start
     for(const item of t.items){
      const li=node('li');list.append(li)
      write(li,item.tokens)
     }
     break
    }
    case 'checkbox':parent.append(t.checked?'☑ ':'☐ ');break
    case 'table':{
     const table=add('table')
     for(const row of [t.header,...t.rows]){
      const tr=table.insertRow()
      for(const cell of row){
       const td=node(row===t.header?'th':'td')
       tr.append(td);write(td,cell.tokens)
      }
     }
     break
    }
    default:if(t.tokens)write(parent,t.tokens);else parent.append(t.text??t.raw??'')
   }
  }
 }
 write(root,window.marked.lexer(source,{gfm:true}))
}
function previewTable(root,source,sep){
 const table=node('table')
 let row=table.insertRow(),field='',quoted=false,cells=0
 for(let i=0;i<=source.length;i++){
  const c=source[i]
  if(c==='"'&&(!field||quoted)){
   if(quoted&&source[i+1]==='"'){field+='"';i++}
   else quoted=!quoted
  }else if(i===source.length||(!quoted&&(c===sep||c==='\n'))){
   if(i===source.length&&quoted)throw Error('欄位引號未閉合')
   row.append(node(row.rowIndex===0?'th':'td','',field));field=''
   if(++cells>=12000||row.rowIndex>=999&&c==='\n'){
    root.append(node('p','','僅預覽前 '+table.rows.length+' 列，完整內容請切換原始碼'));break
   }
   if(c==='\n'){
    if(i===source.length-1)break
    row=table.insertRow()
   }
  }else field+=c
 }
 root.append(table)
}
function prettyJSON(source){
 JSON.parse(source)
 // Preserve number spelling, duplicate keys and original escape sequences.
 const parts=[]
 let depth=0,previous=''
 for(const match of source.matchAll(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:"]+/g)){
  const t=match[0],open=previous==='['||previous==='{',close=t===']'||t==='}'
  if(close)depth--
  if(depth>100||parts.length>150000)throw Error('JSON 結構過大，請切換原始碼')
  if((open&&!close)||previous===','||(close&&!open))parts.push('\n'+'  '.repeat(depth))
  parts.push(t===':'?': ':t)
  if(t==='['||t==='{')depth++
  previous=t
 }
 return parts.join('')
}
function fileViewer(panel,notify,changed){
 const bar=panel.querySelector('#fileBar'),text=panel.querySelector('#fileText')
 const view=node('div','filePreview')
 view.tabIndex=0
 const toggle=button('預覽','切換原始碼與預覽',()=>display(view.hidden))
 toggle.className='previewToggle'
 bar.insertBefore(toggle,bar.querySelector('#fileSave'))
 panel.querySelector('#fileBody').append(view)
 const mime={png:'image/png',jpeg:'image/jpeg',jpg:'image/jpeg',gif:'image/gif',webp:'image/webp',bmp:'image/bmp'}
 let format='',url='',sourceTop=0,previewTop=0
 function reset(){
  if(url)URL.revokeObjectURL(url)
  format=url='';view.replaceChildren();toggle.hidden=view.hidden=true
  sourceTop=previewTop=0;text.inert=false
 }
 function display(on,initial=false){
  if(!initial){
   if(view.hidden)sourceTop=text.scrollTop
   else previewTop=view.scrollTop
  }
  text.inert=on;view.hidden=!on;toggle.textContent=on?'原始碼':'預覽'
  toggle.setAttribute('aria-pressed',String(on))
  if(on){
   view.replaceChildren()
   try{
    if(url){
     const img=node('img')
     img.alt='無法顯示圖片';img.src=url
     img.onload=()=>{if(img.isConnected)notify(img.naturalWidth+' × '+img.naturalHeight+' px')}
     view.append(img)
    }else{
     const source=text.value
     if(source.length>1048576)throw Error('預覽上限為 1,048,576 字元，請切換原始碼')
     if(format==='md'||format==='markdown')renderMarkdown(view,source)
     else if(format==='json')view.append(node('pre','',prettyJSON(source)))
     else previewTable(view,source,format==='csv'?',':'\t')
    }
   }catch(e){view.replaceChildren(node('p','',e instanceof SyntaxError?'JSON 格式有誤，請切換原始碼檢查。':e.message))}
   view.scrollTop=previewTop
  }else text.scrollTop=sourceTop
  if(!initial){(on?view:text).focus();changed()}
 }
 function open(name,raw,preview,top){
  reset()
  format=name.split('.').pop().toLowerCase()
  previewTop=top||0
  if(Object.hasOwn(mime,format))url=URL.createObjectURL(new Blob([raw],{type:mime[format]}))
  toggle.hidden=!['md','markdown','json','csv','tsv'].includes(format)
  display(!!url||(!toggle.hidden&&preview!==false),true)
 }
 reset()
 return {open,reset,view,isImage:name=>Object.hasOwn(mime,name.split('.').pop().toLowerCase()),
  source(){if(!view.hidden&&!url)display(false)}}
}
