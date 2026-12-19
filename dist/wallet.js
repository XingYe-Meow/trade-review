'use strict'
const Wallet=(()=>{
  const short=a=>a.slice(0,6)+'…'+a.slice(-4)
  const active=()=>state.active==='hl'&&!!state.wallet&&cache?.address===state.wallet
  const book=()=>active()?journal:state.hl
  const events=()=>active()?cache.events:[]
  const funding=()=>active()?cache.payments:[]
  const auto=()=>state.autoWallet!==false
  const amount=n=>'<b class="'+tone(n)+'">'+(n>0?'+':'')+n.toLocaleString('en-US',{maximumFractionDigits:8,minimumFractionDigits:2})+'</b>'
  const status=()=>active()?short(cache.address):'同步钱包'
  const name=()=>active()?short(cache.address):'Hyperliquid'
  let cache,journal,db,busy=false,controller,problem='',lastAttempt=0
  function database(){
    if(!db)db=new Promise((resolve,reject)=>{
      const req=indexedDB.open('journal-wallet',1)
      req.onupgradeneeded=()=>req.result.createObjectStore('snapshots',{keyPath:'address'})
      req.onsuccess=()=>resolve(req.result)
      req.onerror=()=>reject(req.error)
    })
    return db
  }
  async function record(address,data){
    const conn=await database()
    return new Promise((resolve,reject)=>{
      const tx=conn.transaction('snapshots',data?'readwrite':'readonly'),store=tx.objectStore('snapshots')
      const request=data?store.put(data):store.get(address)
      tx.oncomplete=()=>resolve(request.result)
      tx.onabort=()=>reject(tx.error||Error('本地数据库不可用'))
    })
  }
  function build(raw){
    const extra=state.journals?.[raw.address]||{}
    const fills=raw.events.filter(f=>!f.isSpot&&f.dir&&f.qty>=1e-8&&HL.valid(f.code))
    const ledger=HL.match(fills,extra.annotations||[])
    journal={trades:[...ledger.closed,...(extra.manual||[])],notes:extra.notes||[],ideas:extra.ideas||[],fills,
      open:ledger.open,unmatched:ledger.unmatched}
    cache=raw
  }
  function capture(){
    if(!active())return
    state.journals??={}
    state.journals[cache.address]={notes:journal.notes,ideas:journal.ideas,
      manual:journal.trades.filter(t=>!Broker.imported(t)),
      annotations:journal.trades.filter(t=>Broker.imported(t)&&(t.memo||t.strategy)).map(({id,memo,strategy})=>({id,memo,strategy}))}
  }
  async function hydrate(){
    if(!HyperAPI.address(state.wallet||''))return
    try{
      const raw=await record(state.wallet)
      if(raw&&raw.address===state.wallet)build(raw)
      else state.wallet=null
    }catch{state.wallet=null;showToast('钱包缓存读取失败，请重新同步')}
  }
  function button(){
    return btn('wallet',icon(busy?'RefreshCw':'Wallet',17)+'<span>'+status()+'</span>',active()?'btn wallet-btn connected':'btn wallet-btn','aria-label="同步钱包"')
  }
  function summary(){
    if(!active())return ''
    const rows=funding().filter(f=>inRange(f.date,range())),net=sum(rows.map(f=>f.amount))
    const total=metrics(visible()).net
    return `<section class="card wallet-summary">
    <div class="ws-head">${icon('Wallet',20)}<strong>${short(cache.address)}</strong>
    <span>${busy?'正在同步…':auto()?'自动同步':'手动同步'} · ${HL.label(cache.updated).slice(5,16)}</span>
    ${btn('wallet',icon('RefreshCw',15)+'同步设置','link push')}</div>
    <div class="ws-cols">
      ${btn('walletFills','<span>成交明细</span><b>'+events().filter(f=>inRange(f.date,range())).length+' 条</b>')}
      ${btn('walletFunding','<span>资金费净额 · '+rows.length+' 笔 · $</span>'+amount(net))}
      <div><span>配对盈亏 + 资金费 · $</span>${amount(total+net)}</div>
      ${btn('walletFunding','资金费明细 '+icon('ChevronRight',16),'link')}
    </div>
    <div class="wallet-meta">按所选期间统计，资金费按实际收付日计入。常规指标只统计配对平仓与手动交易，现货仅展示成交。 ${notice()}</div></section>`
  }
  function notice(){
    const lines=[]
    if(problem)lines.push(problem)
    if(cache.limited)lines.push('成交曾触及 10,000 条上限，更早记录可能缺失。')
    if(cache.fundingLimited)lines.push('资金费可能不完整。')
    if(journal.unmatched.length)lines.push(journal.unmatched.length+' 条平仓缺少开仓记录。')
    return lines.length?'<span class="wallet-warning">'+esc(lines.join(' '))+'</span>':''
  }
  function manage(){
    const current=state.wallet||''
    const saved=Object.keys(state.journals||{}).filter(a=>HyperAPI.address(a)&&a!==current)
    dialog('同步 Hyperliquid 钱包',`
      <form id="walletForm">
        <label>公开钱包地址<input id="walletAddress" type="text" spellcheck="false" autocomplete="off" required placeholder="0x 开头的 42 位地址" value="${esc(current)}"></label>
        ${saved.length?'<div class="recent-wallets">'+saved.map(a=>'<button type="button" data-saved="'+a+'">'+short(a)+'</button>').join('')+'</div>':''}
        <label class="sync-check"><input type="checkbox" id="walletAuto" ${auto()?'checked':''}>页面打开且可见时，每 5 分钟自动同步</label>
        <div class="wallet-info">${icon('HardDrive',18)}<span>只向 Hyperliquid 主网查询公开成交和资金费。无需签名或密钥，数据保存在当前浏览器。首次最多获取最近 10,000 条成交，之后增量更新。请填写实际交易账户或子账户地址。</span></div>
        ${active()?'<div class="sync-totals">上次更新 '+HL.label(cache.updated)+'<br>'+cache.events.length+' 条成交 · '+cache.payments.length+' 笔资金费 · '+journal.open.length+' 条未平仓<br>'+notice()+'</div>':''}
        <div id="syncProgress" role="status" hidden></div>
        <div class="footer">${active()?btn('walletOff','切回手动账户','link'):''}${btn('close','取消','btn push')}<button id="syncNow" class="btn primary">立即同步</button></div>
      </form>`)
    const f=$('#walletForm')
    f.querySelectorAll('[data-saved]').forEach(b=>b.onclick=()=>{$('#walletAddress').value=b.dataset.saved})
    const progress=$('#syncProgress')
    f.onsubmit=async e=>{
      e.preventDefault();e.stopPropagation()
      const address=$('#walletAddress').value.trim().toLowerCase()
      progress.hidden=false
      if(!HyperAPI.address(address)){progress.textContent='地址无效，请填写 0x 开头的 40 位十六进制地址。';return}
      if(busy){progress.textContent='正在同步，请稍候。';return}
      const enabled=$('#walletAuto').checked
      f.querySelectorAll('input,button:not([data-act=close])').forEach(x=>x.disabled=true)
      progress.textContent='正在读取本机历史…'
      const abort=()=>controller?.abort()
      modal.addEventListener('close',abort,{once:true})
      try{
        await sync(address,enabled,progress)
      }finally{
        modal.removeEventListener('close',abort)
        f.querySelectorAll('input,button').forEach(x=>x.disabled=false)
      }
    }
  }
  async function sync(address,enabled,progress){
    if(busy)return
    busy=true
    lastAttempt=Date.now()
    const request=new AbortController()
    controller=request
    const original=snapshot
    let count=0,pay=0
    const report=(type,n)=>{
      if(type==='userFunding')pay=n;else count=n
      if(progress)progress.textContent='正在读取成交 '+count+' 条 · 资金费 '+pay+' 笔'
    }
    try{
      const old=await record(address)
      const next=await HyperAPI.sync(address,old,request.signal,report)
      request.signal.throwIfAborted()
      if(localStorage.getItem(key)!==original||snapshot!==original||!progress&&modal.open)throw Error('编辑期间未切换数据，请稍后重新同步。')
      await record(address,next)
      request.signal.throwIfAborted()
      if(localStorage.getItem(key)!==original||snapshot!==original||!progress&&modal.open)throw Error('记录已更新，请重新同步。')
      const before={cache,journal,active:state.active,wallet:state.wallet,auto:state.autoWallet}
      const changed=!old||old.events.length!==next.events.length||old.payments.length!==next.payments.length
      build(next)
      state.active='hl';state.wallet=address;state.autoWallet=enabled;problem=''
      if(!save()){
        cache=before.cache;journal=before.journal;state.active=before.active;state.wallet=before.wallet;state.autoWallet=before.auto
        throw Error('无法保存钱包设置，请检查浏览器存储空间。')
      }
      busy=false
      if(progress){
        modal.close()
        period='all';filter='all';query='';pageNo=1
        month=next.events.at(-1)?.date||next.payments.at(-1)?.date||today()
        month=month.slice(0,7)
        Kline.reset();render()
        showToast('同步完成 · '+next.events.length+' 条成交，'+next.payments.length+' 笔资金费')
      }else if(changed&&!document.hidden){
        render()
        showToast('钱包已更新')
      }else if($('.wallet-summary'))$('.wallet-summary').outerHTML=summary()
    }catch(e){
      if(request.signal.aborted)return
      const msg=e.message||'同步失败，请稍后重试。'
      if(progress)progress.textContent=msg
      else{problem=msg;showToast('钱包同步失败，已保留上次记录')}
    }finally{busy=false;controller=null}
  }
  function tick(){
    if(active()&&auto()&&!document.hidden&&!busy&&!modal.open&&Date.now()-Math.max(cache.updated,lastAttempt)>=300000)sync(state.wallet,true)
  }
  function start(){
    setInterval(tick,15000)
    document.addEventListener('visibilitychange',tick)
    tick()
  }
  function off(){
    controller?.abort();capture()
    state.wallet=null;state.active='hl';Kline.reset();period='all'
    finish('已切回手动账户，钱包历史仍保存在本机')
  }
  function ledger(funds=false){
    if(!active())return
    let kind=funds?'fund':'fills',q='',index=0,all=page==='kline'||period==='all',list=[]
    dialog('钱包明细<small>'+short(cache.address)+'</small>',`<div id="walletLedger">
      <div class="row"><div class="seg"><button data-mode="fills">成交记录</button><button data-mode="fund">资金费</button></div>
      <select id="walletRange" class="push" aria-label="时间范围"><option value="all">全部时间</option>${period!=='all'?'<option value="period">'+periods[period]+'</option>':''}</select></div>
      <div class="row wallet-search"><label class="search">${icon('Search',16)}<input type="search" placeholder="搜索交易标的" aria-label="搜索交易标的"></label>${btn('walletCSV',icon('Download',16)+'导出 CSV','btn push')}</div>
      <div id="walletRows"></div>
      <div class="wallet-meta">时间为本机时间。正资金费为收入，负数为支出。成交盈亏为平台返回的平仓盈亏，手续费单列。 ${notice()}</div>
      <div class="footer">${btn('close','关闭','btn')}${btn('wallet','同步设置','btn primary')}</div></div>`,true)
    modal.classList.add('statement')
    function view(){
      const isFund=kind==='fund'
      const base=isFund?funding():events()
      list=base.filter(f=>(all||inRange(f.date,range()))&&(f.code+' '+Markets.name(f.code)).toLowerCase().includes(q)).reverse()
      const pages=Math.max(1,Math.ceil(list.length/30))
      index=Math.max(0,Math.min(index,pages-1))
      const h=isFund?['结算时间','合约','持仓量','资金费率','资金费 · USDC','']:['成交时间','标的','方向','数量','价格','手续费','平仓盈亏','']
      const cells=(f,i)=>[HL.label(f.ms),esc(Markets.name(f.code)),...(isFund?[compact(f.qty),compact(f.rate*100)+'%',amount(f.amount)]:[esc(f.action),compact(f.qty),price(f.price),compact(f.fee)+' '+esc(f.feeToken),f.isSpot?'—':amount(f.closed)]),'<button class="link" data-focus="'+i+'">K 线</button>']
      $('#walletRows').innerHTML=`<p>共 ${list.length} 条 ${isFund?' · 净收付 '+amount(sum(list.map(f=>f.amount)))+' USDC':''}</p>
        <div class="scroll"><table><thead><tr>${h.map(k=>'<th>'+k+'</th>').join('')}</tr></thead>
        <tbody>${list.slice(index*30,index*30+30).map((f,i)=>'<tr>'+cells(f,index*30+i).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')}</tbody></table></div>
        <div class="footer"><button class="link" data-step="-1" ${index?'':'disabled'}>上一页</button>${index+1} / ${pages}<button class="link" data-step="1" ${index+1<pages?'':'disabled'}>下一页</button></div>`
      modal.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===kind))
    }
    $('#walletRange').value=all?'all':'period'
    $('#walletRange').onchange=e=>{all=e.target.value==='all';index=0;view()}
    $('.wallet-search input').oninput=e=>{q=e.target.value.toLowerCase().trim();index=0;view()}
    $('#walletLedger').onclick=e=>{
      const b=e.target.closest('button')
      if(!b)return
      if(b.dataset.mode){kind=b.dataset.mode;index=0;view()}
      if(b.dataset.step){index+=+b.dataset.step;view()}
      if(b.hasAttribute('data-focus')){
        const f=list[+b.dataset.focus]
        modal.close();Kline.locate(f)
        if(page==='kline')render();else location.hash='kline'
      }
      if(b.dataset.act==='walletCSV'){
        const header=kind==='fund'?['时间','合约','持仓量','资金费率','资金费']:['时间','标的','方向','数量','价格','手续费','手续费币种','平仓盈亏']
        const csv=[header,...list.map(f=>[HL.label(f.ms),f.code,...(kind==='fund'?[f.qty,f.rate,f.amount]:[f.action,f.qty,f.price,f.fee,f.feeToken,f.closed])])]
        const cell=v=>'"'+(typeof v==='string'&&/^[=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"'
        download('Hyperliquid-'+kind+'.csv','\ufeff'+csv.map(row=>row.map(cell).join(',')).join('\r\n'),'text/csv;charset=utf-8')
      }
    }
    view()
  }
  return {active,book,events,funding,button,name,summary,notice,hydrate,capture,manage,ledger,off,start,short}
})()
