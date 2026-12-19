'use strict'
const Kline=(()=>{
  const frames={'1m':60,'5m':300,'15m':900,'30m':1800,'1h':3600,'4h':14400,'1d':86400}
  let code='',interval='1h',selected='',focus=0,active='',chart,series,data=[],abort,resize,raf,trade,positions=[],ideas=[],draft,source='',full=false
  let targetEvent=null,labels=[],example,localBars=null,ma=true,highlight='',pending=null
  const coin=()=>code||'BTC'
  const takeDraft=()=>{const d=draft;draft=null;return d}
  const reset=()=>{pending=null;targetEvent=null;selected='';focus=0;code='';example=null;localBars=null;highlight=''}
  const demo=()=>state.active==='demo'
  const step=()=>frames[interval]*1000
  const dp=n=>n>=10?2:n>=1?4:n>=.01?5:8
  const px=v=>fmt(v,dp(v))
  const sign=v=>'<b class="'+tone(v)+'">'+HL.currency(v)+'</b>'
  const stamp=ms=>HL.label(ms).slice(5,16)
  const button=(k,label,cls='',title='')=>`<button type="button" data-k="${k}" class="${cls}" ${title?'title="'+title+'" aria-label="'+title+'"':''}>${label}</button>`
  const action=(k,name,title)=>button(k,icon(name,18),'kc-icon',title)
  const ideaTitle=n=>({long:'看多',short:'看空',neutral:'观察'})[n.bias]
  const ideaColor=n=>n.bias==='neutral'?'watch':n.bias==='long'?'pos':'neg'
  const sortedTrades=()=>{
    const book=Wallet.book()
    const open=(book.open||Broker.match(book.fills||[]).open).map(f=>({id:f.id,entryMs:f.ms,entry:f.price,qty:f.qty,side:f.sideName,code:f.code,open:true}))
    return [...book.trades.filter(t=>t.entryMs),...open].sort((a,b)=>(b.exitMs||b.entryMs)-(a.exitMs||a.entryMs))
  }
  function select(t){
    if(!t?.entryMs)return
    if(code!==t.code)localBars=null
    targetEvent=null;code=t.code;selected=t.id;focus=t.exitMs||t.entryMs;highlight=''
    const elapsed=Math.max(0,Date.now()-t.entryMs),duration=(t.exitMs||t.entryMs)-t.entryMs
    interval=Object.keys(frames).find(k=>frames[k]*1000>=Math.max(60000,elapsed/4800,duration/90,duration<3600000?60000:duration/40))||'1d'
    active=state.active
  }
  function locate(f){
    reset();active=state.active
    const t=sortedTrades().find(t=>t.code===f.code&&(t.entryMs===f.ms||t.exitMs===f.ms))
    if(t)select(t)
    else{
      code=f.code
      interval=Object.keys(frames).find(k=>frames[k]*1000>=Math.max(300000,(Date.now()-f.ms)/4750))||'1d'
    }
    targetEvent=f;focus=f.ms
  }
  function dispose(){
    abort?.abort();resize?.disconnect();cancelAnimationFrame(raf)
    chart?.remove();chart=null;series=null;labels=[];data=[]
    document.body.classList.remove('chart-full')
  }
  function render(){
    if(active!==state.active){active=state.active;reset();interval='1h'}
    positions=demo()?[]:sortedTrades()
    if(!code){
      const allowed=t=>Markets.visible(t.code)
      const recent=positions.find(allowed)
      const other=Wallet.events().findLast(allowed)||Wallet.funding().findLast(allowed)
      if(recent)select(recent)
      else if(other)locate(other)
      else code=account().ideas?.findLast(allowed)?.code||Markets.first()
    }
    positions=positions.filter(t=>t.code===code)
    trade=positions.find(t=>t.id===selected)||positions[0]
    if(!trade&&ideas.length===0&&!focus&&account().ideas?.length)focus=account().ideas.findLast(n=>n.code===code)?.ms||0
    ideas=(account().ideas||[]).filter(n=>n.code===code).sort((a,b)=>b.ms-a.ms)
    if(demo()&&!Markets.spot(code)&&!localBars&&example?.code===code){trade=example;positions=[trade]}
    Markets.refresh().then(()=>{
      Markets.paintQuick()
    }).catch(()=>{})
    if(full)document.body.classList.add('chart-full')
    main.innerHTML=`
    <div class="heading kc-heading"><div class="row"><h1>K 线复盘</h1><span class="hl-brand">${icon('Waves',17)} Hyperliquid ${Markets.spot(code)?'现货':'永续'}</span></div>
      <div class="actions">${Wallet.button()}${Wallet.active()?btn('walletFills',icon('Table2',17)+'成交明细','btn'):button('upload',icon('Upload',17)+'导入成交','btn')}${Markets.spot(code)?button('idea',icon('Plus',18)+'写观点','btn primary'):button('add',icon('Plus',18)+'记录交易','btn primary')}</div></div>
    ${Wallet.active()?`<div class="card kc-sync">
      ${icon('Waves',19)}<b>${esc(Markets.name(code))}</b><span>${Wallet.events().filter(f=>f.code===code).length} 条成交</span>
      <span>累计资金费 ${sign(sum(Wallet.funding().filter(f=>f.code===code).map(f=>f.amount)))}</span>
      ${btn('walletFunding','资金费明细','link push')}${Wallet.notice()}</div>`:''}
    <div class="kc-layout">
      <section class="kc-panel">
        <div class="watch-quick" id="watchQuick">${Markets.quick(code)}</div>
        <div class="kc-toolbar">
          ${button('symbol','<strong>'+esc(Markets.name(code))+'</strong> <span>'+(Markets.spot(code)?'SPOT':'PERP')+'</span>'+icon('ChevronDown',16),'kc-symbol','切换交易标的 · '+esc(code))}
          <div class="kc-frames">${Object.keys(frames).map(k=>button('interval:'+k,k,k===interval?'chosen':'')).join('')}</div>
          <div class="row kc-tools">${button('ma','MA',ma?'chosen':'','均线')}${action('fit','Focus','定位交易')}${action('refresh','RefreshCw','刷新行情')}${action('expand',full?'Minimize2':'Maximize2',full?'退出全屏':'全屏看图')}</div>
        </div>
        <div class="kc-tape" id="kcTape"></div><div id="kcPending" hidden></div>
        <div id="kcPlot"><div id="kcCanvas"></div><div id="kcPins"></div>
          <div id="kcLoading">正在读取 ${esc(code)} 行情…</div></div>
        <div class="kc-base"><span id="kcSource"></span>${button('file','导入 K 线','kc-link')}
          <span class="kc-zone">${Intl.DateTimeFormat().resolvedOptions().timeZone}</span>
        </div>
        <input hidden type="file" id="kcFile" accept=".csv,.xlsx,.xls,.tsv">
      </section>
      <aside class="card kc-side" id="kcSide"></aside>
    </div>
    <div id="kcWarning"></div>
    <section class="card kc-all" id="kcTrades"></section>
    <div class="kc-credit">TradingView Lightweight Charts™ © 2026 TradingView, Inc. · <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">TradingView</a><span>滚轮缩放，拖动平移，点击 K 线添加观点或标记交易。</span></div>`
    $('#kcFile').onchange=localFile
    side();pendingBar();load()
  }
  function viewTrade(t){
    const long=t.side==='long'
    return `<div class="kc-summary">
      <div class="row"><span class="side ${long?'pos':'neg'}">${long?'做多':'做空'}</span><b>${compact(t.qty)} ${esc(code)}</b>
      ${t.demo?'<small class="push">示例交易</small>':t.open?'<small class="push">持仓中</small>':btn('edit:'+t.id,icon('Pencil',15),'icon-btn push','title="编辑交易"')}</div>
      <div class="kc-net">${t.open?'未平仓':sign(pnl(t))}<span>${t.open?'':'净盈亏 · USDC'}</span></div>
      <div class="kc-leg"><i class="${long?'pos':'neg'}"></i><div>入场<span>${stamp(t.entryMs)}</span></div><b>${px(t.entry)}</b></div>
      ${t.open?'':`<div class="kc-leg"><i class="${long?'neg':'pos'}"></i><div>出场<span>${stamp(t.exitMs)}</span></div><b>${px(t.exit)}</b></div>`}
      ${t.memo?'<p class="kc-memo">'+esc(t.memo)+'</p>':''}
    </div>`
  }
  function side(){
    const panel=$('#kcSide')
    if(!panel)return
    panel.innerHTML=`<div class="kc-subhead"><h2>交易详情</h2>${trade?action('fit','Focus','定位交易'):''}</div>
    ${targetEvent?`<div class="kc-event"><b>${targetEvent.amount!=null?'资金费 '+sign(targetEvent.amount):esc(targetEvent.action)+' · '+px(targetEvent.price)}</b><span>${HL.label(targetEvent.ms)}</span></div>`:''}
    ${trade?viewTrade(trade):`<div class="kc-blank">${Wallet.active()?btn('walletFills','查看钱包成交','link'):'当前标的暂无交易。'+button('upload','导入 Hyperliquid 成交','link')}</div>`}
    <div class="kc-subhead ideas-title"><h2>交易观点 <small>${ideas.length}</small></h2>${button('idea',icon('Plus',16)+'写观点','link')}</div>
    <div class="kc-ideas">${ideas.map(n=>`<div class="kc-idea ${n.id===highlight?'highlighted':''}">
      <div class="row"><b class="${ideaColor(n)}">${ideaTitle(n)}</b><span>${stamp(n.ms)}</span>${!n.demo?action('editIdea:'+n.id,'Pencil','编辑观点'):''}</div>
      ${button('find:'+n.id,esc(n.body),'kc-body','定位到观点')}
      <small>@ ${px(n.price)} ${n.demo?'· 示例':''}</small></div>`).join('')||'<div class="kc-blank">点选 K 线，记录当时的判断和交易计划。</div>'}</div>`
    const missing=new Set(Wallet.active()?Wallet.book().unmatched.map(f=>f.id):[])
    const extra=Wallet.events().filter(f=>f.code===code&&(f.isSpot||!f.dir||missing.has(f.id)))
    $('#kcTrades').innerHTML=`<div class="card-head"><h2>${esc(Markets.name(code))} · 交易记录</h2>${demo()?button('use','切换到 Hyperliquid 账户','link'):'<a class="more" href="#trades">全部交易</a>'}</div>
      ${extra.length?`<div class="scroll"><table><thead><tr><th>成交时间</th><th>方向</th><th>价格</th><th>数量</th><th>手续费</th><th></th></tr></thead><tbody>${extra.slice(-100).reverse().map(f=>`<tr><td>${HL.label(f.ms)}</td><td>${esc(f.action)}</td><td>${price(f.price)}</td><td>${compact(f.qty)}</td><td>${compact(f.fee)} ${esc(f.feeToken)}</td><td>${button('event:'+f.id,'定位','link')}</td></tr>`).join('')}</tbody></table></div>`:''}
      ${positions.length?`<div class="scroll"><table><thead><tr><th>方向</th><th>入场时间</th><th>入场价</th><th>出场时间</th><th>出场价</th><th>数量</th><th>净盈亏</th><th></th></tr></thead>
      <tbody>${positions.slice(0,150).map((t,i)=>`<tr data-k="choose:${i}" class="${t===trade?'kc-current':''}"><td class="${t.side==='long'?'pos':'neg'}">${t.side==='long'?'做多':'做空'}</td><td>${HL.label(t.entryMs)}</td><td>${px(t.entry)}</td><td>${t.open?'持仓中':HL.label(t.exitMs)}</td><td>${t.open?'—':px(t.exit)}</td><td>${compact(t.qty)}</td><td>${t.open?'—':sign(pnl(t))}</td><td>${button('choose:'+i,'定位','link')}</td></tr>`).join('')}</tbody></table></div>`:extra.length?'':'<p class="kc-blank">暂无交易。可以导入成交历史或手动记录。</p>'}`
  }
  function illustrate(){
    if(!demo()||Markets.spot(code)||data.length<45||localBars)return
    if(!example||example.code!==code||!findBar(example.entryMs)||!findBar(example.exitMs)){
      const a=data.at(-53)||data.at(-40),b=data.at(-16)
      const qty=Number((1500/a.close).toPrecision(3))
      example={demo:true,id:'sample',code,side:'long',qty,fee:1.25,entryMs:a.time*1000,exitMs:b.time*1000,entry:a.close,exit:b.close,
        point:data.at(-62)||data.at(-43)}
    }
    trade=example;positions=[trade]
    const bar=example.point
    ideas.push({demo:true,id:'watch',code,price:bar.close,ms:bar.time*1000,body:'先观察前高附近的成交量，等回踩确认后再入场。',bias:'neutral'})
    ideas.sort((a,b)=>b.ms-a.ms)
  }
  function cleanBars(rows){
    const map=new Map()
    for(const r of rows){
      const bar={time:Math.floor(+r.t/1000),open:+r.o,high:+r.h,low:+r.l,close:+r.c,volume:+(r.v||0)}
      if(!Object.values(bar).every(Number.isFinite)||bar.time<1e9||bar.low<=0||bar.low>Math.min(bar.open,bar.close)||bar.high<Math.max(bar.open,bar.close)||bar.volume<0)throw Error('K 线数据格式异常')
      map.set(bar.time,bar)
    }
    return [...map.values()].sort((a,b)=>a.time-b.time)
  }
  const cacheKey=()=>code+'-'+interval
  function cache(){
    try{const c=JSON.parse(localStorage.getItem('tradeReview.candles'));if(c?.key===cacheKey())return cleanBars(c.rows)}catch{}
  }
  async function load(){
    abort=new AbortController()
    const {signal}=abort
    const timer=setTimeout(()=>abort?.signal===signal&&abort.abort('timeout'),15000)
    const now=Date.now(),ms=step()
    const center=focus||trade?.exitMs||trade?.entryMs||now
    const end=Math.min(now,Math.max(center+ms*48,demo()&&example?.exitMs?example.exitMs+ms*14:0))
    const start=Math.max(now-ms*4999,Math.min(end-ms*420,trade?.entryMs&&end-trade.entryMs<ms*1600?trade.entryMs-ms*30:end))
    try{
      if(localBars?.key===cacheKey()){data=localBars.rows;source='本地文件'}
      else{
        if(start>=end)throw Error('history')
        const r=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},signal,
          body:JSON.stringify({type:'candleSnapshot',req:{coin:code,interval,startTime:Math.floor(start),endTime:Math.floor(end)}})})
        if(!r.ok)throw Error('fetch')
        const raw=await r.json()
        if(signal.aborted)return
        if(!Array.isArray(raw)||!raw.length)throw Error('empty')
        data=cleanBars(raw)
        source='Hyperliquid'
        try{localStorage.setItem('tradeReview.candles',JSON.stringify({key:cacheKey(),rows:raw}))}catch{}
      }
    }catch(e){
      if(signal.aborted&&signal.reason!=='timeout')return
      data=cache()||[]
      source='离线缓存'
      if(!data.length){
        $('#kcLoading').innerHTML='<b>'+(e.message==='history'?'该周期的历史行情已超出可用范围':'未获取到行情，请检查合约名或网络')+'</b><span>可切换到更长周期，或导入对应周期的 K 线文件。</span><div class="row">'+button('interval:1d','切换日线','kc-link')+button('latest','查看最新','kc-link')+button('file','导入文件','kc-link')+'</div>'
        return
      }
    }finally{clearTimeout(timer)}
    if(!data.length)return
    $('#kcLoading').hidden=true
    illustrate();side();draw()
    $('#kcSource').textContent=source+' · '+HL.label(data.at(-1).time*1000).slice(0,16)
    const outside=trade&&!targetEvent&&(!findBar(trade.entryMs)||(!trade.open&&!findBar(trade.exitMs)))
    if(outside||focus&&!findBar(focus))$('#kcWarning').innerHTML='<div class="warning">时间超出当前 K 线范围。请切换更长周期或导入历史 K 线。 '+button('latest','查看最新','link')+'</div>'
  }
  const findBar=ms=>{
    if(!ms)return null
    let lo=0,hi=data.length
    while(lo<hi){
      const m=(lo+hi)>>1
      if(data[m].time*1000<=ms)lo=m+1
      else hi=m
    }
    const i=lo-1
    return i>=0&&ms-data[i].time*1000<step()?data[i]:null
  }
  function fit(){
    if(!chart||!data.length)return
    const center=focus||trade?.exitMs||trade?.entryMs
    const entry=findBar(trade?.entryMs),exit=findBar(center)
    const ix=exit?data.indexOf(exit):data.length-1,from=entry&&Math.abs(data.indexOf(entry)-ix)<200?data.indexOf(entry):ix
    const visible=Math.min(data.length,Math.max(innerWidth<700?57:96,ix-from+24))
    const right=Math.max(visible-1,exit?Math.min(data.length+3,ix+Math.max(9,(visible-(ix-from))*.38)):data.length+3)
    chart.timeScale().setVisibleLogicalRange({from:Math.max(-1,right-visible),to:right})
    chart.priceScale('right').applyOptions({autoScale:true})
    schedule()
  }
  function draw(){
    const L=LightweightCharts,canvas=$('#kcCanvas'),last=data.at(-1)
    const [up,down]=state.red?['#ff647c','#18c6a0']:['#18c6a0','#ff647c']
    const format=s=>HL.label(s*1000).slice(0,16)
    chart=L.createChart(canvas,{
      autoSize:true,layout:{background:{color:'#111b2d'},textColor:'#99aac3',fontSize:12,fontFamily:'Segoe UI, Microsoft YaHei, sans-serif',attributionLogo:true},
      grid:{horzLines:{color:'#202d42'},vertLines:{color:'#202d42'}},
      crosshair:{mode:L.CrosshairMode.Normal,vertLine:{color:'#8194b1',labelBackgroundColor:'#314361'},horzLine:{color:'#8194b1',labelBackgroundColor:'#314361'}},
      localization:{locale:'zh-CN',timeFormatter:format},
      rightPriceScale:{borderColor:'#2a3850',scaleMargins:{top:.16,bottom:.26}},
      timeScale:{borderColor:'#2a3850',timeVisible:true,secondsVisible:false,tickMarkFormatter:(t,type)=>interval==='1d'||type<=2?format(t).slice(5,10):format(t).slice(-5)}
    })
    const precision=dp(last.close)
    series=chart.addSeries(L.CandlestickSeries,{upColor:up,downColor:down,wickUpColor:up,wickDownColor:down,borderVisible:false,priceFormat:{type:'price',precision,minMove:10**-precision}})
    series.setData(data)
    const vol=chart.addSeries(L.HistogramSeries,{priceFormat:{type:'volume'},priceScaleId:'volume',priceLineVisible:false,lastValueVisible:false})
    vol.priceScale().applyOptions({scaleMargins:{top:.84,bottom:0}})
    vol.setData(data.map(b=>({time:b.time,value:b.volume,color:(b.open<=b.close?up:down)+'68'})))
    for(const [n,color] of [[7,'#f5bb50'],[25,'#998bff']]){
      if(!ma||data.length<n)continue
      const line=chart.addSeries(L.LineSeries,{color,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false})
      line.setData(data.slice(n-1).map((b,i)=>({time:b.time,value:data.slice(i,i+n).reduce((s,d)=>s+d.close,0)/n})))
    }
    function tape(b){
      const c=b.close>=b.open?up:down
      $('#kcTape').innerHTML=`<strong style="color:${c}">${px(b.close)}</strong><span style="color:${c}">${b.close>=b.open?'+':''}${fmt((b.close/b.open-1)*100)}%</span>
      ${['开','高','低','收'].map((k,i)=>'<span>'+k+' <b>'+px(b[['open','high','low','close'][i]])+'</b></span>').join('')}
      <span>量 <b>${compact(b.volume)}</b></span>${ma?'<em>MA 7</em><em>MA 25</em>':''}`
    }
    tape(last)
    const lookup=new Map(data.map(b=>[b.time,b]))
    chart.subscribeCrosshairMove(p=>{if(series)tape(lookup.get(p.time)||last)})
    const pick=p=>{
      if(!p.point||!p.time||!series||modal.open)return
      const b=lookup.get(p.time)
      if(b)pointDialog(b,series.coordinateToPrice(p.point.y))
    }
    chart.subscribeClick(pick)
    // Capture a second selection even when the chart interprets it as a double click.
    let startPoint
    canvas.addEventListener('pointerdown',e=>{startPoint=[e.clientX,e.clientY]},true)
    canvas.addEventListener('pointerup',e=>{
      if(!pending||!startPoint||Math.hypot(e.clientX-startPoint[0],e.clientY-startPoint[1])>5)return
      const r=canvas.getBoundingClientRect()
      const x=e.clientX-r.left,y=e.clientY-r.top
      if(x<0||x>r.width-chart.priceScale('right').width()||y<0||y>r.height-chart.timeScale().height())return
      const time=chart.timeScale().coordinateToTime(x)
      if(time)queueMicrotask(()=>{if(pending&&chart)pick({time,point:{x,y}})})
    },true)
    chart.timeScale().subscribeVisibleLogicalRangeChange(schedule)
    let width=canvas.clientWidth
    resize=new ResizeObserver(()=>{if(chart&&width!==canvas.clientWidth){width=canvas.clientWidth;fit()}schedule()});resize.observe(canvas)
    canvas.addEventListener('pointermove',schedule)
    canvas.addEventListener('wheel',schedule)
    canvas.addEventListener('dblclick',()=>setTimeout(schedule,60))
    labels=[]
    const add=(ms,price,title,cls,act)=>{const bar=findBar(ms);if(bar)labels.push({bar,price,title,cls,act})}
    if(trade){
      add(trade.entryMs,trade.entry,'入场 '+px(trade.entry),trade.side==='long'?'buy':'sell','detail')
      if(!trade.open)add(trade.exitMs,trade.exit,'出场 '+px(trade.exit),trade.side==='long'?'sell':'buy','detail')
    }
    if(targetEvent?.amount!=null){
      const b=findBar(targetEvent.ms)
      if(b)add(targetEvent.ms,b.close,'资金费 '+HL.currency(targetEvent.amount),'idea','funding')
    }
    for(const n of ideas)add(n.ms,n.price,'观点 · '+ideaTitle(n),'idea','find:'+n.id)
    const other=new Map()
    for(const [i,t] of positions.entries()){
      if(t===trade)continue
      for(const enter of t.open?[true]:[true,false]){
        const ms=enter?t.entryMs:t.exitMs
        if(ms<data[0].time*1000||ms>=data.at(-1).time*1000+step())continue
        const bar=findBar(ms)
        if(!bar)continue
        const cls=(t.side==='long')===enter?'buy':'sell'
        const label=(enter?'入场 ':'出场 ')+px(enter?t.entry:t.exit)
        const key=bar.time+'-'+cls
        if(!other.has(key))other.set(key,{bar,cls,title:label,price:enter?t.entry:t.exit,act:'choose:'+i,tiny:true})
      }
    }
    const missing=new Set(Wallet.active()?Wallet.book().unmatched.map(f=>f.id):[])
    const extras=Wallet.events().filter(f=>f.code===code&&(f.isSpot||missing.has(f.id)||!f.dir)&&f.ms>=data[0].time*1000&&f.ms<data.at(-1).time*1000+step())
    for(const f of extras){
      const bar=findBar(f.ms)
      if(!bar)continue
      const cls=f.side==='B'?'buy':'sell',title=f.action+' '+px(f.price)
      if(targetEvent?.id===f.id||(!targetEvent&&f===extras.at(-1)))add(f.ms,f.price,title,cls,'eventInfo:'+f.id)
      else other.set(bar.time+'-'+cls,{bar,cls,title,price:f.price,act:'event:'+f.id,tiny:true})
    }
    labels.push(...other.values())
    fit()
  }
  function schedule(){
    if(!chart)return
    cancelAnimationFrame(raf);raf=requestAnimationFrame(mark)
  }
  function mark(){
    if(!chart||!series)return
    const layer=$('#kcPins')
    const W=layer.clientWidth-chart.priceScale('right').width(),H=layer.clientHeight-chart.timeScale().height()
    const pendingCandle=pending&&findBar(pending.ms)
    const points=pendingCandle?[...labels,{bar:pendingCandle,price:pending.price,title:'待确认入场',cls:'idea',act:'cancelPoint'}]:labels
    const pts=points.map(o=>({...o,x:chart.timeScale().timeToCoordinate(o.bar.time),y:series.priceToCoordinate(o.price)}))
    const used=[]
    let html='',svg=''
    for(const p of pts){
      const {x,cls,act}=p
      const outside=p.y<0||p.y>H
      const title=outside?(p.y<0?'↑ ':'↓ ')+p.title:p.title
      const y=outside&&!p.tiny?Math.max(5,Math.min(H-5,p.y)):p.y
      if(x==null||y==null||x<0||x>W||y<0||y>H)continue
      if(p.tiny){
        if(!pending&&!pts.slice(0,2).some(a=>!a.tiny&&Math.abs(a.x-x)<8&&Math.abs(a.y-y)<8))
          html+='<button type="button" class="kc-dot '+cls+'" title="'+title+'" data-k="'+act+'" style="left:'+(x-6)+'px;top:'+(y-6)+'px"></button>'
        continue
      }
      const w=cls==='idea'&&title.startsWith('观点')?97:Math.min(195,Math.max(105,45+title.length*7))
      const left=Math.max(3,Math.min(x-w/2,W-w-4))
      const dir=cls==='buy'?1:-1
      let top=y+(dir>0?32:-63)
      for(const offset of [dir*52,-dir*52,dir*91,-dir*91,dir*131,-dir*131]){
        top=y+offset-15
        if(top>1&&top+31<H&&!used.some(r=>Math.abs(top-r.top)<35&&left<r.right+4&&left+w>r.left-4))break
      }
      top=Math.max(1,Math.min(top,H-33));used.push({left,right:left+w,top})
      svg+=`<path class="${cls}" d="M${x},${y} L${left+w/2},${top+15}"/><circle class="${cls}" cx="${x}" cy="${y}" r="4.5"/>`
      html+=`<button type="button" data-k="${act}" class="kc-pin ${cls}" style="left:${left}px;top:${top}px;width:${w}px">${cls==='idea'?icon('MessageSquareText',14):icon(cls==='buy'?'ArrowUpRight':'ArrowDownRight',15)}${title}</button>`
    }
    if(trade&&!trade.open&&pts.length>=2&&!pts[0].tiny&&!pts[1].tiny&&pts[0].cls!=='idea'&&pts[1].cls!=='idea'&&pts[0].x!=null&&pts[1].x!=null&&pts[0].y>=0&&pts[1].y>=0&&pts[0].y<=H&&pts[1].y<=H){
      svg=`<path d="M${pts[0].x},${pts[0].y} L${pts[1].x},${pts[1].y}" stroke="#c7d5e9" stroke-dasharray="5 4"/>`+svg
    }
    if(pending)html=''
    const markup='<svg width="'+W+'" height="'+H+'">'+svg+'</svg>'+html
    if(layer._last!==markup){layer.innerHTML=markup;layer._last=markup}
  }
  function redraw(){dispose();render()}
  function change(s){
    const next=HL.valid(s)?s:HL.symbol(s)
    if(!HL.valid(next))return
    reset();code=next;interval='1h'
    const t=sortedTrades().find(t=>t.code===code)
    if(t&&!demo())select(t)
    else if(Wallet.active()){
      const record=Wallet.events().findLast(e=>e.code===code)||Wallet.funding().findLast(f=>f.code===code)
      if(record)locate(record)
    }
    modal.close();redraw()
  }
  function symbols(){Markets.open(change,sortedTrades(),code)}
  function pendingBar(){
    const box=$('#kcPending')
    box.hidden=!pending
    $('#kcTape').style.display=pending?'none':''
    if(pending)box.innerHTML='<span>入场 '+stamp(pending.ms)+' · '+px(pending.price)+'　请点选出场位置</span>'+button('cancelPoint','取消','kc-link')
    schedule()
  }
  function pointDialog(bar,p){
    const chosen={ms:bar.time*1000,price:Number((p>0?p:bar.close).toFixed(dp(bar.close)))}
    if(pending){
      if(chosen.ms<pending.ms){showToast('请点击入场时间之后的 K 线');return}
      const first=pending;pending=null;pendingBar()
      newTrade({entryMs:first.ms,entry:first.price,exitMs:chosen.ms,exit:chosen.price})
      return
    }
    dialog(HL.label(chosen.ms),`<p>${esc(code)} · ${interval}　选中价 ${px(chosen.price)}</p>
    <div class="kc-point-actions">${button('pointIdea',icon('MessageSquareText')+'写观点','btn primary')}${Markets.spot(code)?'':button('pointTrade',icon('ChartCandlestick')+'以此处为入场','btn')}</div>`)
    modal.querySelector('[data-k="pointIdea"]').onclick=()=>ideaForm(null,chosen)
    if(!Markets.spot(code))modal.querySelector('[data-k="pointTrade"]').onclick=()=>{modal.close();pending=chosen;pendingBar()}
  }
  function ideaForm(n,point){
    const last=data.at(-1)
    const now=point?.ms??n?.ms??(last?last.time*1000:Date.now())
    dialog((n?'编辑':'记录')+'观点<small>'+esc(code)+' · '+accountName()+'</small>',`<form id="kcIdea">
      ${demo()&&!n?'<label>保存到账户<select name="dest"><option value="hl">Hyperliquid</option><option value="demo">示例账户</option></select></label>':''}
      ${field('时间（本地）','when',HL.input(now),'datetime-local','required step="1"')}
      <div class="form-grid">
      ${field('参考价','price',point?.price??n?.price??last?.close,'number','required step="any" min="0.00000001"')}
      <label>判断<select name="bias">${['neutral','long','short'].map(b=>'<option value="'+b+'" '+(n?.bias===b?'selected':'')+'>'+ideaTitle({bias:b})+'</option>').join('')}</select></label></div>
      <label>观点内容<textarea name="body" required rows="5" maxlength="3000" placeholder="当时看到了什么？准备在哪里入场，什么条件下离场？">${esc(n?.body)}</textarea></label>
      ${footer('保存观点',n?action('deleteIdea:'+n.id,'Trash2','删除观点'):'')}</form>`)
    $('#kcIdea').onsubmit=e=>{
      e.preventDefault();e.stopPropagation()
      const form=e.target,f=Object.fromEntries(new FormData(form)),ms=Date.parse(f.when)
      if(!f.body.trim()||!Number.isFinite(ms)||ms<1e12||ms>Date.now()||+f.price>1e12)return errorMessage(form,'请检查时间、价格和观点内容')
      const id=n?.id||crypto.randomUUID()
      if(f.dest==='hl'){state.active='hl';active='hl';example=null;selected=''}
      const rows=account().ideas||[]
      account().ideas=rows.filter(q=>q.id!==id).concat({code,id,ms,price:+f.price,bias:f.bias,body:f.body.trim()})
      highlight=id;focus=ms;finish('观点已保存至'+accountName())
    }
  }
  function newTrade(values){
    pending=null
    draft={code,...values}
    if(state.active!=='hl'){
      state.active='hl';active='hl';example=null;selected='';save()
      go()
    }
    tradeForm()
  }
  async function localFile(e){
    const file=e.target.files[0]
    if(!file)return
    e.target.value=''
    try{
      await Imports.loadExcel()
      const sheet=Broker.parseFile(await file.arrayBuffer())[0]
      const header=sheet.rows[0].map(v=>String(v).trim().toLowerCase())
      const keys=['time|timestamp|date|datetime|日期|时间|开盘时间|t','open|开盘|开盘价|o','high|最高|最高价|h','low|最低|最低价|l','close|收盘|收盘价|c','volume|成交量|v']
      const indices=keys.map(k=>header.findIndex(s=>k.split('|').includes(s)))
      if(indices.slice(0,5).some(k=>k<0))throw Error()
      const rows=sheet.rows.slice(1).filter(row=>row.length).map(row=>{
        const [time,o,h,l,c,v]=indices.map(i=>row[i])
        const t=isDate(time)?Date.parse(time+'T00:00:00Z'):HL.stamp(time,false,false,sheet.epoch)
        return {t,o,h,l,c,v}
      })
      const parsed=cleanBars(rows)
      if(!parsed.length)throw Error()
      if(parsed.some((b,i)=>i&&(b.time-parsed[i-1].time)*1000<step()))throw Error('interval')
      localBars={rows:parsed,key:cacheKey()}
      focus=0;example=null;redraw()
    }catch(err){dialog('导入 K 线',err.message==='interval'?'<p>文件时间间隔小于所选周期，请切换到对应周期再导入。</p>':'<p>请为当前合约与周期选择 CSV 或 Excel 文件。第一行需要 time、open、high、low、close，可选 volume。时间支持本地日期时间、Unix 秒或毫秒。</p>')}
  }
  document.addEventListener('click',e=>{
    const el=e.target.closest('[data-k]')
    if(!el)return
    const [k,...rest]=el.dataset.k.split(':'),id=rest.join(':')
    const n=ideas.find(n=>n.id===id)
    switch(k){
      case 'cancelPoint':pending=null;pendingBar();break
      case 'event':{const f=Wallet.events().find(r=>r.id===id);if(f){locate(f);redraw()}break}
      case 'eventInfo':{const f=Wallet.events().find(r=>r.id===id);if(f)dialog('成交明细','<p>'+esc(Markets.name(f.code))+' · '+esc(f.action)+' · '+HL.label(f.ms)+'</p><p>'+price(f.price)+' × '+compact(f.qty)+'</p>');break}
      case 'funding':Wallet.ledger(true);break
      case 'symbol':symbols();break
      case 'coin':change(id);break
      case 'interval':interval=id;localBars=null;if(demo()){example=null;focus=0}redraw();break
      case 'fit':focus=targetEvent?.ms||trade?.exitMs||trade?.entryMs||0;if(focus&&!findBar(focus))redraw();else fit();break
      case 'refresh':localBars=null;redraw();break
      case 'latest':focus=Date.now();localBars=null;redraw();break
      case 'file':$('#kcFile').click();break
      case 'ma':ma=!ma;redraw();break
      case 'expand':full=!full;document.body.classList.toggle('chart-full',full);el.innerHTML=icon(full?'Minimize2':'Maximize2');el.title=full?'退出全屏':'全屏看图';el.setAttribute('aria-label',el.title);break
      case 'upload':Imports.start(true);break
      case 'add':newTrade({});break
      case 'use':state.active='hl';finish('已切换至 Hyperliquid');break
      case 'idea':ideaForm();break
      case 'editIdea':ideaForm(n);break
      case 'deleteIdea':confirmAction('删除观点','删除后无法撤销，确认删除这条观点？','删除',()=>{account().ideas=account().ideas.filter(m=>m.id!==id);finish('观点已删除')});break
      case 'find':
        if(!n)break
        focus=n.ms;highlight=id
        if(!findBar(n.ms))redraw()
        else{
          const ix=data.indexOf(findBar(n.ms))
          chart.timeScale().setVisibleLogicalRange({from:ix-40,to:ix+40})
          side()
        }
        if(el.classList.contains('kc-pin'))dialog('交易观点 · '+ideaTitle(n),`<p>${HL.label(n.ms)} · ${px(n.price)}</p><p class="body-text">${esc(n.body)}</p>${n.demo?'':button('editIdea:'+n.id,'编辑观点','btn')}`)
        break
      case 'choose':trade=positions[+id];if(!demo()&&!localBars)select(trade);else focus=trade.exitMs||trade.entryMs;redraw();$('.kc-panel').scrollIntoView({block:'start'});break
      case 'detail':if(trade?.demo||trade?.open)dialog('交易详情',viewTrade(trade));else if(trade)tradeForm(trade);break
    }
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&pending&&!modal.open&&$('#kcPending')){pending=null;pendingBar();return}
    if(e.key==='Escape'&&full&&!modal.open){full=false;document.body.classList.remove('chart-full');const b=$('[data-k="expand"]');if(b)b.innerHTML=icon('Maximize2')}
  })
  return {dispose,render,coin,takeDraft,select,reset,locate}
})()
