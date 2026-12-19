'use strict'
const Markets=(()=>{
  let rows=[],pending,lastUpdated=0,byCode=new Map(),prefs=Watchlist.defaults()
  const savedKey='journal.markets',customKey='journal.watchlist.1'
  let stored=null
  function updateRows(list){
    rows=list
    byCode=new Map(rows.map(m=>[m.code,m]))
  }
  try{
    const cached=JSON.parse(localStorage.getItem(savedKey))
    if(Array.isArray(cached?.rows)){
      updateRows(cached.rows)
      lastUpdated=rows.some(m=>m.category)?cached.at:0
    }
    stored=localStorage.getItem(customKey)
    const value=JSON.parse(stored)
    if(Watchlist.valid(value))prefs=value
  }catch{}
  const spot=HyperAPI.spot
  const asset=code=>byCode.get(code)||{code,name:code.split(':').at(-1),kind:spot(code)?'spot':code.includes(':')?'hip':'perp'}
  const visible=code=>Watchlist.visible(prefs,asset(code))
  const name=code=>Watchlist.item(prefs,code).alias||(spot(code)?byCode.get(code)?.name:null)||code
  const list=()=>Watchlist.view(prefs,rows)
  const first=()=>list()[0]?.code||'BTC'
  function refresh(force=false){
    if(pending)return pending
    if(!force&&rows.length&&Date.now()-lastUpdated<600000)return Promise.resolve(rows)
    pending=HyperAPI.directory().then(items=>{
      if(!items.length)throw Error('暂无可用标的')
      updateRows(items.map(m=>({...m,category:m.category||byCode.get(m.code)?.category})))
      lastUpdated=Date.now()
      try{localStorage.setItem(savedKey,JSON.stringify({rows,at:lastUpdated}))}catch{}
      return rows
    }).finally(()=>{pending=null})
    return pending
  }
  function quick(current){
    const items=list(),active=items.find(m=>m.code===current)
    const group=prefs.groups.find(g=>g.id===active?.group)
    const chips=items.filter(m=>m.group===(active?.group||items[0]?.group)).slice(0,10)
    if(active&&!chips.includes(active))chips.unshift(active)
    return `<button class="watch-launch" data-k="symbol" type="button">${icon('Layers',16)} 标的分区 ${icon('ChevronDown',14)}</button>
      <span class="watch-now">${esc(group?.name||'历史回看')}</span>
      <div class="watch-chips">${chips.map(m=>`<button type="button" class="${m.code===current?'selected':''}" data-k="coin:${esc(m.code)}" title="${esc(m.code)}">${esc(m.alias||m.name)}${m.kind==='hip'?'<small>'+esc(m.venue)+'</small>':''}</button>`).join('')}</div>`
  }
  function paintQuick(){
    const bar=$('#watchQuick')
    if(!bar)return
    const code=Kline.coin()
    bar.innerHTML=quick(code)
    const title=$('.kc-symbol strong')
    if(title)title.textContent=name(code)
  }
  window.addEventListener('storage',e=>{
    if(e.key!==customKey)return
    try{
      const value=JSON.parse(e.newValue)
      if(!Watchlist.valid(value))return
      prefs=value;stored=e.newValue;paintQuick()
      if($('#marketPicker')?.isConnected&&modal.open){modal.close();showToast('标的分区已在其他页面更新，请重新打开')}
    }catch{}
  })
  const dot=g=>`<i class="watch-dot" style="background:${g.color}"></i>`
  const ctl=(act,content,cls='',title='',attr='')=>`<button type="button" data-watch="${act}" class="${cls}" ${title?'aria-label="'+esc(title)+'" title="'+esc(title)+'"':''} ${attr}>${content}</button>`
  const mini=(act,ic,title,attr='')=>ctl(act,icon(ic,16),'icon-btn',title,attr)
  const venue=m=>m.kind==='spot'?'现货':m.kind==='hip'?m.venue:m.kind==='manual'?'自定义':'永续'
  const includes=(m,q)=>[m.alias,m.name,m.code,m.venue].some(s=>String(s||'').toLowerCase().includes(q.toLowerCase()))
  function open(change,positions,current){
    const owned=new Set([...positions.map(t=>t.code),...Wallet.events().map(f=>f.code),...(account().ideas||[]).map(n=>n.code)])
    dialog('标的分区',`<div id="marketPicker">
      <div class="watch-top">
        <label class="search">${icon('Search',17)}<input type="search" id="marketQuery" placeholder="搜索标的、代码或别名" autocomplete="off"></label>
        ${mini('refresh','RefreshCw','刷新行情目录')}
        ${ctl('batch','批量管理','btn')}
        ${ctl('add',icon('Plus',17)+'添加标的','btn primary')}
      </div>
      <div class="watch-main"><div class="watch-nav" id="watchNav"></div>
        <section class="watch-pane"><div id="watchBulk"></div><div id="marketList"></div></section>
      </div>
      <div class="watch-bottom"><span id="marketStatus"></span><span id="watchHint">拖动标的到左侧分区，或点击铅笔修改</span></div>
      <div id="watchEdit" hidden></div>
    </div>`,true)
    modal.classList.add('watch-dialog')
    const root=$('#marketPicker'),input=$('#marketQuery'),box=$('#marketList'),edit=$('#watchEdit')
    let tab='all',status='',shown=[],items=[],bulk=false,selected=new Set(),drag=null,restoreFocus=null,editingGroup=''
    function storeEdit(fn){
      try{
        if(localStorage.getItem(customKey)!==stored)throw Error('conflict')
        const copy=structuredClone(prefs)
        fn(copy)
        if(!Watchlist.valid(copy))throw Error('invalid')
        const s=JSON.stringify(copy)
        localStorage.setItem(customKey,s)
        stored=s;prefs=copy;paintQuick()
        return true
      }catch(e){
        const target=edit.hidden?$('#marketStatus'):$('#watchError')
        target.textContent=e.message==='conflict'?'其他页面已更新分区，请刷新页面':'保存失败，请检查浏览器存储空间'
        return false
      }
    }
    const groupBy=id=>prefs.groups.find(g=>g.id===id)
    const options=id=>prefs.groups.map(g=>`<option value="${g.id}" ${g.id===id?'selected':''}>${esc(g.name)}</option>`).join('')
    const matching=m=>tab==='all'||(tab==='traded'?owned.has(m.code):m.group===tab)
    function nav(){
      const counts=new Map()
      for(const m of items)counts.set(m.group,(counts.get(m.group)||0)+1)
      const line=(id,label,n,g)=>`<div class="watch-navrow ${tab===id?'active':''}" ${g?'data-drop="'+id+'"':''}>
        ${ctl('tab:'+id,label+'<span>'+n+'</span>','watch-tab')}
        ${g?mini('editGroup:'+id,'Pencil','修改分区 '+g.name):''}</div>`
      $('#watchNav').innerHTML=line('all',icon('LayoutDashboard',16)+'全部标的',items.length)+line('traded',icon('ArrowLeftRight',16)+'已交易',items.filter(m=>owned.has(m.code)).length)+
        '<div class="watch-sub">我的分区</div>'+prefs.groups.map(g=>line(g.id,dot(g)+'<b>'+esc(g.name)+'</b>',counts.get(g.id)||0,g)).join('')+ctl('group',icon('Plus',16)+'新建分区','watch-create')
      root.querySelector('[data-watch="batch"]').textContent=bulk?'完成管理':'批量管理'
    }
    function batchbar(){
      const bar=$('#watchBulk')
      bar.innerHTML=!bulk?'':`<div class="watch-batch">
        <label><input type="checkbox" id="watchAll" ${shown.length&&shown.every(m=>selected.has(m.code))?'checked':''}> 全选</label>
        <span>已选 ${selected.size}</span>
        ${ctl('move','移动分区','link','',selected.size?'':'disabled')}
        ${ctl('remove','移除','danger','',selected.size?'':'disabled')}</div>`
    }
    function draw(reset=false){
      if(!root.isConnected||!modal.open)return
      const y=reset?0:box.scrollTop,ny=$('#watchNav').scrollTop,nx=$('#watchNav').scrollLeft
      items=list()
      nav()
      $('#watchNav').scrollTop=ny;$('#watchNav').scrollLeft=nx
      shown=items.filter(m=>matching(m)&&includes(m,input.value.trim()))
      batchbar()
      const groupMap=new Map(prefs.groups.map(g=>[g.id,g]))
      const html=shown.map((m,i)=>{
        const g=groupMap.get(m.group)
        const primary=m.alias||m.name
        const sub=m.alias||m.kind==='hip'||m.kind==='spot'?m.code:m.kind==='manual'?'自定义':'Hyperliquid'
        return `<div class="watch-row ${m.code===current?'is-current':''}" data-index="${i}" draggable="${!bulk}">
          ${bulk?`<input type="checkbox" data-pick="${i}" aria-label="选择 ${esc(m.code)}" ${selected.has(m.code)?'checked':''}>`:'<span class="watch-grip" aria-hidden="true"></span>'}
          <button type="button" data-watch="choose:${i}" class="watch-choose" title="${esc(m.code)}">
            <div><strong>${esc(primary)}</strong>${current===m.code?icon('Check',16):''}<small>${esc(sub)}</small></div>
            <span class="watch-venue">${esc(venue(m))}</span>
            <span class="watch-tag">${dot(g)}${esc(g.name)}</span>
          </button>
          ${bulk?'':mini('edit:'+i,'Pencil','编辑 '+m.code)+mini('del:'+i,'Trash2','移除 '+m.code)}
        </div>`
      }).join('')
      box.innerHTML=html||`<div class="watch-empty">${icon('Layers',27)}${input.value?'当前范围没有匹配的标的':'这个分区还没有标的'}${ctl('add','添加标的','link')}</div>`
      box.scrollTop=y
      $('#marketStatus').textContent=status||(lastUpdated?'主网目录 · '+HL.label(lastUpdated).slice(5,16)+' 更新':'当前使用本地列表')
    }
    async function update(force){
      status='正在更新行情目录…';draw()
      try{await refresh(force);status=''}catch{status=rows.length?'更新失败，显示缓存目录':'行情暂不可用，显示本地列表'}
      if(!edit.hidden&&$('#watchCode')&&$('#watchResults'))suggest()
      draw()
    }
    function done(group,keep=false){
      edit.hidden=true;edit.innerHTML=''
      $('.watch-main').inert=false;$('.watch-top').inert=false
      if(group){tab=group;input.value=''}
      if(!keep)selected.clear()
      draw(!!group)
      restoreFocus?.focus?.({preventScroll:true})
    }
    function panel(title,content,ok,cb,warning=false){
      restoreFocus=document.activeElement
      $('.watch-main').inert=true;$('.watch-top').inert=true
      edit.hidden=false
      edit.innerHTML=`<form id="watchForm"><h3>${title}</h3>${content}<span id="watchError" class="err" role="alert"></span>
        <div class="footer">${ctl('cancel','取消','btn')}<button class="btn ${warning?'destructive':'primary'}">${ok}</button></div></form>`
      $('#watchForm').onsubmit=e=>{e.preventDefault();e.stopPropagation();cb(Object.fromEntries(new FormData(e.target)))}
      edit.querySelector('input:not([type=hidden]),select,button[type=submit],.footer .btn:last-child')?.focus()
    }
    function error(s){$('#watchError').textContent=s}
    function groupForm(g){
      editingGroup=g?.id||''
      const color=g?.color||Watchlist.colors[prefs.groups.length%Watchlist.colors.length]
      const idx=prefs.groups.indexOf(g)
      panel(g?'编辑分区':'新建分区',field('分区名称','label',g?.name,'text','placeholder="例如 美股科技" required maxlength="18"')+
        `<div class="watch-palette">${Watchlist.colors.map((c,i)=>`<label style="--swatch:${c}"><input type="radio" name="color" aria-label="颜色 ${i+1}" value="${c}" ${c===color?'checked':''}></label>`).join('')}</div>
        ${g?`<div class="row">${ctl('up',icon('ArrowUp',15)+'上移','btn','',idx<=0?'disabled':'')}${ctl('down',icon('ArrowDown',15)+'下移','btn','',idx===prefs.groups.length-1?'disabled':'')}${g.id==='other'?'':ctl('delGroup','删除分区','danger push')}</div>`:''}`,'保存分区',f=>{
          const label=f.label.trim()
          if(!label)return error('请填写分区名称')
          if(['全部标的','已交易'].includes(label)||prefs.groups.some(r=>r.id!==g?.id&&r.name===label))return error('已有同名分区')
          const id=g?.id||crypto.randomUUID()
          const next={id,name:label,color:f.color}
          if(storeEdit(p=>{if(g)p.groups[idx]=next;else p.groups.splice(p.groups.findIndex(t=>t.id==='other'),0,next)})){
            done(id);$('#watchNav .active')?.scrollIntoView({block:'nearest',inline:'nearest'})
          }
        })
    }
    function deleteGroup(g){
      const fallback=groupBy('other')
      panel('删除分区',`<p>删除「${esc(g.name)}」后，分区中的 ${items.filter(m=>m.group===g.id).length} 个标的将移到「${esc(fallback.name)}」。交易和观点都会保留。</p>`,'删除分区',()=>{
        if(storeEdit(p=>Watchlist.deleteGroup(p,g.id)))done('other')
      },true)
    }
    function remove(codes){
      const title=codes.length===1?esc(name(codes[0])):codes.length+' 个标的'
      panel('从列表移除',`<p>确认移除 ${title}？已有交易、观点和资金费都会保留。以后可以通过「添加标的」恢复。</p>`,'确认移除',()=>{
        if(storeEdit(p=>{for(const code of codes)p.items[code]={...Watchlist.item(p,code),hidden:true}}))done()
      },true)
    }
    function move(codes){
      panel('移动分区',`<label>将 ${codes.length} 个标的移至<select name="group">${options(tab)}</select></label>`,'确认移动',f=>{
        if(storeEdit(p=>Watchlist.move(p,codes,f.group,null,items)))done(f.group)
      })
    }
    let candidates=[],chosen=null
    function suggest(){
      const s=$('#watchCode').value.trim().toLowerCase()
      const available=new Set(items.map(m=>m.code))
      candidates=rows.filter(m=>!available.has(m.code)&&Watchlist.validCode(m.code)&&includes(m,s))
      candidates.sort((a,b)=>Number(b.code.toLowerCase()===s)-Number(a.code.toLowerCase()===s)||Number(Watchlist.item(prefs,b.code).hidden||false)-Number(Watchlist.item(prefs,a.code).hidden||false))
      const manual=HL.symbol(s)
      if(s&&Watchlist.validCode(manual)&&!rows.some(m=>m.code.toLowerCase()===s)&&!available.has(manual)&&!candidates.length)candidates.push({code:manual,name:manual,kind:'manual',venue:'自定义'})
      candidates=candidates.slice(0,35)
      $('#watchResults').innerHTML=candidates.map((m,i)=>ctl('pick:'+i,`<b>${esc(m.name)}</b><span>${esc(m.code)} · ${esc(venue(m))}</span>${Watchlist.item(prefs,m.code).hidden?'恢复':icon('Plus',15)}`,'watch-option')).join('')||'<p>标的已在列表中，或代码无效。</p>'
      $('#watchResults').hidden=false
      $('#watchResults').scrollTop=0
    }
    function chooseCandidate(m){
      chosen=m
      $('#watchCode').value=m.code
      $('#watchResults').hidden=true
      const x=Watchlist.item(prefs,m.code)
      const f=$('#watchForm')
      f.elements.alias.value=x.alias||''
      const proposed=groupBy(tab)?.id||x.group||Watchlist.category(m)
      f.elements.group.value=groupBy(proposed)?.id||'other'
      $('#watchError').textContent=''
    }
    function editItem(m){
      chosen=m||null
      panel(m?'编辑标的':'添加标的',`
        ${m?`<div class="watch-code"><b>${esc(m.code)}</b> · ${esc(venue(m))}</div>`:`<label>标的代码<input id="watchCode" placeholder="搜索完整主网目录，或输入自定义代码" autocomplete="off" required maxlength="48"></label><div id="watchResults" hidden></div>`}
        ${field('显示名称（选填）','alias',m?.alias||'','text','maxlength="28" placeholder="留空使用原名称"')}
        <label>所属分区<select name="group">${options(m?.group||tab)}</select></label>
        <p class="hint">只更改显示名称和分区，行情与交易仍按原始代码匹配。</p>`,m?'保存修改':'添加到列表',f=>{
          if(!chosen){
            const text=$('#watchCode').value.trim().toLowerCase()
            const exact=candidates.find(c=>c.code.toLowerCase()===text)
            if(!exact)return error('请从匹配结果中选择标的，或检查是否已添加。')
            chosen=exact
          }
          const code=chosen.code
          if(!m&&items.some(x=>x.code===code))return error('此标的已在列表中。')
          if(storeEdit(p=>{
            p.items[code]={...Watchlist.item(p,code),alias:f.alias.trim(),group:f.group,hidden:false,added:true,label:chosen.name}
            if(!m)p.order=[code,...p.order.filter(c=>c!==code)]
          })){
            done(f.group)
            const idx=shown.findIndex(m=>m.code===code)
            box.querySelector('[data-index="'+idx+'"]')?.scrollIntoView({block:'nearest'})
          }
        })
      if(!m){
        const q=$('#watchCode')
        q.value=input.value.trim()
        q.oninput=()=>{chosen=null;suggest()}
        q.onkeydown=e=>{if(e.key==='Enter'&&!chosen&&candidates.length){e.preventDefault();chooseCandidate(candidates[0])}}
        q.onclick=suggest
        suggest()
      }
    }
    input.oninput=()=>draw(true)
    input.onkeydown=e=>{if(e.key==='Enter'&&!bulk&&shown.length)change(shown[0].code)}
    root.onchange=e=>{
      const b=e.target
      if(b.id==='watchAll')for(const m of shown)b.checked?selected.add(m.code):selected.delete(m.code)
      else if(b.hasAttribute('data-pick')){
        const code=shown[+b.dataset.pick].code
        b.checked?selected.add(code):selected.delete(code)
      }else return
      draw()
    }
    root.onclick=e=>{
      const b=e.target.closest('[data-watch]')
      if(!b)return
      const [kind,id]=b.dataset.watch.split(':')
      const m=shown[Number(id)]
      switch(kind){
        case 'tab':tab=id;input.value='';draw(true);break
        case 'refresh':update(true);break
        case 'batch':bulk=!bulk;selected.clear();draw();break
        case 'choose':if(bulk){box.querySelector('[data-pick="'+id+'"]').click()}else change(m.code);break
        case 'edit':editItem(m);break
        case 'del':remove([m.code]);break
        case 'add':editItem();break
        case 'pick':chooseCandidate(candidates[+id]);break
        case 'group':groupForm();break
        case 'editGroup':groupForm(groupBy(id));break
        case 'delGroup':deleteGroup(groupBy(editingGroup));break
        case 'up':case 'down':{
          const i=prefs.groups.findIndex(g=>g.id===editingGroup)
          if(storeEdit(p=>p.groups.splice(i+(kind==='up'?-1:1),0,...p.groups.splice(i,1))))done(editingGroup)
          break
        }
        case 'move':move([...selected]);break
        case 'remove':remove([...selected]);break
        case 'cancel':done(null,true);break
      }
    }
    root.ondragstart=e=>{
      const line=e.target.closest('[data-index]')
      if(!line||bulk)return
      drag=shown[+line.dataset.index].code
      e.dataTransfer.setData('text/plain',drag);e.dataTransfer.effectAllowed='move'
    }
    const clear=()=>root.querySelectorAll('.watch-target').forEach(e=>e.classList.remove('watch-target'))
    root.ondragover=e=>{
      if(!drag)return
      const dest=e.target.closest('[data-drop],[data-index]')
      clear()
      if(dest){dest.classList.add('watch-target');e.preventDefault()}
    }
    root.ondrop=e=>{
      const dest=e.target.closest('[data-drop],[data-index]')
      clear()
      if(!dest||!drag)return
      e.preventDefault()
      const before=shown[+dest.dataset.index],group=dest.dataset.drop||before?.group
      if(group&&before?.code!==drag&&storeEdit(p=>Watchlist.move(p,[drag],group,before?.code,items)))draw()
      drag=null
    }
    root.ondragend=()=>{drag=null;clear()}
    const escape=e=>{
      if(root.isConnected&&!edit.hidden){e.preventDefault();done(null,true)}
    }
    modal.addEventListener('cancel',escape)
    modal.addEventListener('close',()=>modal.removeEventListener('cancel',escape),{once:true})
    update(false);input.focus()
  }
  function backup(){
    download('标的分区-'+today()+'.json',JSON.stringify({watchlist:prefs},null,2),'application/json')
  }
  function restore(){
    const file=document.createElement('input')
    file.type='file';file.accept='.json'
    file.onchange=async()=>{
      if(!file.files[0])return
      try{
        const {watchlist}=JSON.parse(await file.files[0].text())
        if(!Watchlist.valid(watchlist))throw Error()
        confirmAction('导入标的分区','将用文件中的 '+watchlist.groups.length+' 个分区及其标的设置替换当前列表。交易、资金费和观点不受影响。','替换分区',()=>{
          try{
            const next=JSON.stringify(watchlist)
            localStorage.setItem(customKey,next)
            stored=next;prefs=watchlist;modal.close();render();showToast('已导入标的分区')
          }catch{dialog('导入失败','<p>请检查浏览器存储空间。</p>')}
        })
      }catch{dialog('无法导入','<p>请选择从标的分区导出的 JSON 文件。</p>')}
    }
    file.click()
  }
  return {open,refresh,name,spot,visible,first,quick,paintQuick,backup,restore}
})()
