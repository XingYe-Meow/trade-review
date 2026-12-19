'use strict'
const $=s=>document.querySelector(s)
const main=$('main'),modal=$('dialog'),pop=$('#popover')
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function icon(name,size=18){
  const shapes=icons[name].map(([tag,attrs])=>'<'+tag+' '+Object.entries(attrs).map(([k,v])=>k+'="'+v+'"').join(' ')+'/>').join('')
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${shapes}</svg>`
}
const btn=(act,label,cls='',attrs='')=>`<button type="button" class="${cls}" data-act="${act}" ${attrs}>${label}</button>`
const tool=(act,name,label,cls='icon-btn',size=18)=>btn(act,icon(name,size),cls,`aria-label="${label}" title="${label}"`)
const pages={home:['交易总览','LayoutDashboard'],kline:['K 线复盘','ChartCandlestick'],trades:['交易记录','ArrowLeftRight'],notes:['复盘笔记','NotebookPen'],analysis:['统计分析','ChartNoAxesColumn']}
const periods={7:'近7天',30:'近30天',90:'近90天',month:'本月',year:'今年',all:'全部时间',custom:'自定义日期'}
let state,storageFailed=false,snapshot=null
try{
  snapshot=localStorage.getItem(key)
  state=JSON.parse(snapshot)
  if(state&&(!validateAccount(state.mine)||!validateAccount(state.demo)||(state.hl&&!validateAccount(state.hl))))throw Error()
}catch{storageFailed=true;state=null}
if(!state)state={active:'demo',mine:blank(),demo:sample(),red:false,currency:'¥'}
state.hl??=blank()
const account=()=>state.active==='demo'?state.demo:state.active==='hl'?Wallet.book():state.mine
const accountNames={hl:'Hyperliquid',mine:'我的账户',demo:'示例账户'}
const accountName=()=>state.active==='hl'?Wallet.name():accountNames[state.active]
const unit=()=>state.active==='hl'?'$':['¥','$','€','HK$'].includes(state.currency)?state.currency:'¥'
const fmt=(n,p=2)=>Number(n).toLocaleString('en-US',{minimumFractionDigits:p,maximumFractionDigits:p})
const compact=n=>n.toLocaleString('en-US',{maximumFractionDigits:Math.abs(n)<1e-7?15:8})
const signed=(n,p=2,currency=true)=>(n>0?'+':n<0?'−':'')+(currency?unit():'')+fmt(Math.abs(n),p)
const tone=v=>v>0?'pos':v<0?'neg':''
const money=n=>`<b class="${tone(n)}">${signed(n)}</b>`
const price=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:8})
const pct=n=>n==null?'—':fmt(n,1)+'%'
const ratio=n=>n==null?'—':fmt(n)
const sorted=rows=>[...rows].sort((a,b)=>b.date.localeCompare(a.date))
const initialPeriod=()=>account().fills?.length&&!account().trades.some(t=>inRange(t.date,rangeFor('30')))?'all':'30'
let page,period=initialPeriod(),start=shift(today(),-29),end=today(),month=today().slice(0,7),chartMode='net'
if(period==='all'&&account().fills?.length)month=sorted(account().fills)[0].date.slice(0,7)
let query='',filter='all',pageNo=1,group='strategy',toastTimer,anchor
const range=()=>rangeFor(period,start,end)
const visible=()=>sorted(account().trades.filter(t=>inRange(t.date,range())))
const showToast=msg=>{
  clearTimeout(toastTimer)
  const box=$('#toast');box.textContent=msg;box.hidden=false
  toastTimer=setTimeout(()=>box.hidden=true,3200)
}
function save(){
  try{
    if(storageFailed)throw Error()
    if(localStorage.getItem(key)!==snapshot){
      showToast('其他页面已更新数据，当前更改未保存。请备份或刷新。')
      return false
    }
    Wallet.capture()
    const next=JSON.stringify(state)
    localStorage.setItem(key,next)
    snapshot=next
    return true
  }catch{showToast('无法保存到浏览器，请先导出备份。');return false}
}
async function syncSession(){
  if(storageFailed||modal.open)return
  const latest=localStorage.getItem(key)
  if(snapshot===latest)return
  if(!latest){location.reload();return}
  try{
    const next=JSON.parse(latest)
    if(!validateAccount(next.mine)||!validateAccount(next.demo)||(next.hl&&!validateAccount(next.hl)))return
    next.hl??=blank()
    state=next;snapshot=latest;await Wallet.hydrate();hideMenu();render()
  }catch{showToast('其他页面的数据无法读取')}
}
window.addEventListener('storage',syncSession)
modal.addEventListener('close',syncSession)
function finish(msg){
  if(modal.open)modal.close()
  if(save())showToast(msg)
  render()
}
function go(){
  page=Object.hasOwn(pages,location.hash.slice(1))?location.hash.slice(1):'home'
  if(page==='kline'&&state.active==='mine')state.active='hl'
  query='';filter='all';pageNo=1;hideMenu();modal.close();render()
  window.scrollTo(0,0)
}
function render(){
  Kline.dispose()
  document.body.classList.toggle('red',!!state.red)
  document.title=pages[page][0]+' · 复盘手记'
  $('#nav').innerHTML=Object.entries(pages).map(([id,[label,name]])=>`<a href="#${id}" ${page===id?'aria-current="page"':''}>${icon(name,19)}${label}</a>`).join('')
  $('#account').innerHTML=tool('settings','Settings','偏好设置','icon-btn',21)+'<span class="sep"></span>'+btn('accounts',`<img src="avatar.svg" alt=""><span>${accountName()}</span>${icon('ChevronDown',16)}`,'account')
  if(page==='kline'){Kline.render();return}
  const rows=visible()
  main.innerHTML=`${storageFailed?'<div class="warning">当前浏览器存储不可用或原有数据异常，新增内容仅在本次打开期间可用，请先导出备份。</div>':''}
    <div class="heading">
      <h1>${pages[page][0]}</h1>
      <div class="actions">
        ${['home','trades'].includes(page)&&!Wallet.active()?Wallet.button():''}
        ${btn('period',icon('CalendarDays',17)+(period==='custom'?start+' 至 '+end:periods[period])+icon('ChevronDown',15),'btn date-btn')}
        ${['home','trades'].includes(page)&&!Wallet.active()?btn('broker',icon('Upload',17)+(state.active==='hl'?'导入成交':'导入交割单'),'btn broker-launch'):''}
        ${page==='notes'?btn('note',icon('Plus',19)+'写复盘','btn primary'):btn('add',icon('Plus',19)+'记录交易','btn primary')}
      </div>
    </div>
    ${['home','trades','analysis'].includes(page)?Wallet.summary():''}
    ${page==='home'?dashboard(rows):page==='trades'?records():page==='notes'?journal():analytics(rows)}`
  if(page==='home')drawChart(rows)
  if(page==='trades')drawRecords()
  if(page==='notes')drawNotes()
}
function dashboard(rows){
  return `${summary(rows)}
    <div class="panels">
      <section class="card trend">
        <div class="card-head"><h2>盈亏走势</h2><div class="seg">${['net','day'].map((m,i)=>btn('chart:'+m,['累计盈亏','每日盈亏'][i],m===chartMode?'active':'')).join('')}</div></div>
        <div id="chart"></div>
      </section>
      <section class="card calendar">${calendar()}</section>
    </div>
    <section class="card recent">
      <div class="card-head"><h2>最近交易</h2><a href="#trades" class="more">查看全部 ${icon('ChevronRight',16)}</a></div>
      ${table(rows.slice(0,5))}
    </section>`
}
function smooth(pts){
  return pts.map(([x,y],i)=>{
    if(i===0)return 'M'+x+','+y
    const [a,b]=pts[i-1],gap=(x-a)*.26
    return `C${a+gap},${b} ${x-gap},${y} ${x},${y}`
  }).join(' ')
}
function tiny(values,i){
  if(!values.length)return ''
  const colors=['var(--pos)','#417bff','#ff9c36','#8a64f8'],color=colors[i]
  const max=Math.max(...values),min=Math.min(...values)
  let graphic
  if(i===3){
    graphic=values.map((v,k)=>{
      const step=110/values.length,h=4+v/(max||1)*36
      return `<rect x="${k*step}" y="${44-h}" width="${step*.64}" height="${h}" rx="1.6" fill="${color}" opacity="${.48+v/(max||1)*.5}"/>`
    }).join('')
  }else{
    const pts=values.map((v,k)=>[1+k*108/(values.length-1||1),40-(v-min)/(max-min||1)*34])
    const d=smooth(pts)
    graphic=`<defs><linearGradient id="spark${i}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".21"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d} L109 48 H1Z" fill="url(#spark${i})"/><path d="${d}" stroke="${color}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`
  }
  return `<svg class="spark" viewBox="0 0 110 48" aria-hidden="true">${graphic}</svg>`
}
function summary(rows){
  const [lo,hi]=range(),s=metrics(rows)
  const before=lo?metrics(account().trades.filter(t=>inRange(t.date,[shift(lo,-Math.round((localDate(hi)-localDate(lo))/86400000)-1),shift(lo,-1)]))):null
  const all=[...rows].reverse(), tail=all.slice(-18)
  let v=0
  const lines=[tail.map(t=>v+=pnl(t)),[],[],[]]
  for(let i=all.length-tail.length+1;i<=all.length;i++){
    const sub=metrics(all.slice(Math.max(0,all.length-30),i))
    lines[1].push(sub.rate);lines[2].push(sub.ratio??0)
  }
  const days=[...new Set(all.map(t=>t.date))].slice(-16)
  lines[3]=days.map(d=>rows.filter(t=>t.date===d).length)
  const info=[
    [Wallet.active()?'平仓净盈亏':'净盈亏',signed(s.net),'net','所选期间内所有已平仓交易的盈亏之和，已扣除手续费。'],
    ['胜率',pct(s.rate),'rate','盈利笔数除以总交易笔数。持平交易计入总笔数。'],
    ['盈亏比',ratio(s.ratio),'ratio','平均每笔盈利除以平均每笔亏损的绝对值。需要同时有盈利和亏损交易。'],
    ['交易笔数',s.count+'<small>笔</small>','count','按平仓日期统计的交易总数。每条记录计作一笔。']
  ]
  return '<div class="summary">'+info.map(([name,value,k,help],i)=>{
    const b=before?.[k],diff=before?.count&&b&&s[k]!=null?(s[k]-b)/Math.abs(b)*100:null
    const compare=diff==null?'—':`<b class="${tone(diff)}">${diff===0?'':icon(diff>0?'ArrowUpRight':'ArrowDownRight',15)}${fmt(Math.abs(diff),1)}%</b>`
    return `<section class="card kpi">
      <div class="k-label">${name}${btn('info:'+k,icon('Info',15),'info',`aria-label="${name}说明" data-help="${help}"`)}</div>
      <strong class="${i===0?tone(s.net):''} ${value.length>12&&i===0?'long-value':''}">${value}</strong>
      <div class="comparison">${lo?'较上期 '+compare:'全部时间'}</div>
      ${tail.length>1?tiny(lines[i],i):''}
    </section>`
  }).join('')+'</div>'
}
function byDate(rows){
  const map=new Map()
  for(const t of rows){
    if(!map.has(t.date))map.set(t.date,[])
    map.get(t.date).push(t)
  }
  return map
}
function empty(label='暂无交易记录',action='add',button='记录交易'){
  return `<div class="empty">${icon('Inbox',32)}${label}${action?btn(action,button,'link'):''}</div>`
}
function drawChart(rows){
  const box=$('#chart')
  if(!rows.length){box.innerHTML=empty();return}
  const W=box.clientWidth,H=box.clientHeight
  const daily=chartMode==='day',series=[],groups=byDate([...rows].reverse())
  let total=0
  if(!daily)series.push({date:'期初',value:0})
  for(const [date,entries] of groups){
    if(daily)series.push({date,value:metrics(entries).net})
    else for(const e of entries)series.push({date,value:round(total+=pnl(e)),name:e.name})
  }
  const amounts=series.map(t=>t.value)
  const min=Math.min(0,...amounts),max=Math.max(0,...amounts)
  const target=(max-min||5)/5,scale=10**Math.floor(Math.log10(target))
  const step=([1,1.5,2,2.5,3,4,5,6,8,10].find(k=>k*scale>=target)||10)*scale
  const low=Math.floor(min/step)*step,high=Math.ceil(max/step)*step||(!min?step*5:0)
  const tick=v=>unit()+Number(v.toFixed(6)).toLocaleString('en-US',{maximumFractionDigits:6})
  const left=Math.max(tick(high).length,tick(low).length)*7.3+13,right=W-12,top=14,bottom=H-34
  const dx=(right-left)/(series.length-(daily?0:1))
  const x=i=>left+dx*(i+(daily ? .5 : 0)),y=v=>bottom-(v-low)/(high-low)*(bottom-top)
  const pts=series.map((t,i)=>[x(i),y(t.value)])
  let axes=''
  for(let v=low;v<high+step*.1;v+=step){
    axes+=`<line x1="${left}" x2="${right}" y1="${y(v)}" y2="${y(v)}" stroke="#e1e6f0" stroke-dasharray="${Math.abs(v)<step*.01?'0':'4 4'}"/><text x="${left-12}" text-anchor="end" y="${y(v)+4}">${tick(v)}</text>`
  }
  const dateList=[...groups.keys()],nLabels=Math.min(dateList.length,Math.max(2,Math.floor((right-left)/76)))
  for(let k=0;k<nLabels;k++){
    const index=Math.round(k*(dateList.length-1)/(nLabels-1||1)),date=dateList[index]
    const i=k===0?0:k===nLabels-1?series.length-1:series.findIndex(t=>t.date===date)
    const anchor=k===nLabels-1?'end':!k?'start':'middle'
    axes+=`<text x="${x(i)}" y="${H-6}" text-anchor="${anchor}">${date.slice(5).replace('-','/')}</text>`
  }
  const d=smooth(pts),endY=pts.at(-1)[1]
  const bars=pts.map(([a,b],i)=>`<rect x="${a-Math.min(dx*.31,17)}" width="${Math.min(dx*.62,34)}" y="${Math.min(b,y(0))}" height="${Math.abs(b-y(0))}" rx="3" fill="var(--${amounts[i]<0?'neg':'pos'})" opacity=".85"/>`).join('')
  box.innerHTML=`<svg width="${W}" height="${H}" role="img" aria-label="${daily?'每日':'累计'}盈亏图，共${dateList.length}个交易日">
    <defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="#377cff" stop-opacity=".24"/><stop offset="1" stop-color="#377cff" stop-opacity=".015"/></linearGradient></defs>
    ${axes}
    ${daily?bars:`<path d="${d} V${bottom} H${left}Z" fill="url(#area)"/>
    <path d="${d}" stroke="#316ffc" stroke-width="3" fill="none" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${right}" cy="${endY}" r="10" fill="#316ffc" fill-opacity=".13"/><circle cx="${right}" cy="${endY}" r="5" fill="#316ffc" stroke="white" stroke-width="2"/>`}
    <g id="tracker" visibility="hidden"><path d="M0 ${top}V${bottom}" stroke="#8aa9eb" stroke-dasharray="4 4"/><circle r="5" stroke="#fff" stroke-width="2" fill="#316ffc"/></g></svg><div class="tip" hidden></div>`
  const tip=box.querySelector('.tip'),tracker=box.querySelector('#tracker')
  const locate=e=>Math.min(series.length-1,Math.max(0,Math.round((e.clientX-box.getBoundingClientRect().left-left)/dx-(daily ? .5 : 0))))
  box.onpointermove=e=>{
    const i=locate(e),[a,b]=pts[i],t=series[i]
    tracker.setAttribute('transform',`translate(${a} 0)`);tracker.setAttribute('visibility','visible')
    tracker.lastElementChild.setAttribute('cy',b)
    tip.innerHTML=`<span>${t.date} ${esc(t.name)}</span><strong>${signed(t.value)}</strong>`;tip.hidden=false
    tip.style.left=Math.max(0,a+tip.offsetWidth+16<W?a+12:a-tip.offsetWidth-12)+'px'
    tip.style.top=Math.max(0,b-62)+'px'
  }
  box.onpointerleave=()=>{tip.hidden=true;tracker.setAttribute('visibility','hidden')}
  box.onclick=e=>{const day=series[locate(e)].date;if(isDate(day))dayView(day)}
}
let redraw
window.addEventListener('resize',()=>{
  hideMenu()
  clearTimeout(redraw)
  redraw=setTimeout(()=>{if($('#chart'))drawChart(visible())},80)
})
function calendar(){
  const [year,m]=month.split('-').map(Number),first=month+'-01',now=today()
  const offset=(localDate(first).getDay()+6)%7
  const total=new Date(year,m,0).getDate(),cells=Math.ceil((total+offset)/7)*7
  const days=byDate(account().trades),notes=new Set(account().notes.map(n=>n.date))
  let grid=''
  for(let i=0;i<cells;i++){
    const d=i-offset+1,day=shift(first,d-1),dim=d<1||d>total
    if(dim){grid+='<span class="day dim">'+Number(day.slice(-2))+'</span>';continue}
    const list=days.get(day),p=list?metrics(list).net:0
    const label=Math.abs(p)>=10000?(p>0?'+':'−')+fmt(Math.abs(p)/10000,1)+'万':signed(p,Number.isInteger(p)||Math.abs(p)>=100?0:2,false)
    grid+=btn('day:'+day,`<span>${d}</span>${list?'<b>'+label+'</b>':''}${notes.has(day)?'<i></i>':''}`,`day ${list?tone(p):''} ${day===now?'today':''}`,`aria-label="${day} ${list?signed(p):''}" title="${day} ${list?signed(p):''}"`)
  }
  return `<div class="card-head"><h2>盈亏日历</h2><div class="month">${tool('month:-1','ChevronLeft','上个月')}${btn('month:0',year+'年'+m+'月','','title="回到本月"')}${tool('month:1','ChevronRight','下个月')}</div></div>
    <div class="week">${[...'一二三四五六日'].map(d=>'<span>'+d+'</span>').join('')}</div>
    <div class="grid" style="grid-template-rows:repeat(${cells/7},1fr)">${grid}</div>`
}
function table(rows){
  if(!rows.length)return account().fills?.length?empty('当前时段暂无已平仓记录','ledger','查看交割单明细'):empty()
  return `<div class="scroll"><table><thead><tr>${['交易标的','方向','开仓价','平仓价','交易数量','净盈亏','交易策略','平仓日期',''].map(x=>'<th>'+x+'</th>').join('')}</tr></thead>
    <tbody>${rows.map(t=>`<tr data-row="${t.id}">
      <td><button type="button" class="stock" data-act="edit:${t.id}">${esc(t.name)} <span>${t.code===t.name?'':esc(t.code)}</span></button></td>
      <td>${t.side==='long'?'<span class="side pos">'+icon('TrendingUp',15)+'做多</span>':'<span class="side neg">'+icon('TrendingDown',15)+'做空</span>'}</td>
      <td>${price(t.entry)}</td><td>${price(t.exit)}</td><td>${compact(t.qty)}</td><td>${money(pnl(t))}</td>
      <td>${t.strategy?'<span class="tag">'+esc(t.strategy)+'</span>':'—'}</td><td class="date">${t.date}</td>
      <td>${state.active==='hl'?tool('kline:'+t.id,'ChartCandlestick','查看 K 线'):''}${tool('options:'+t.id,'Ellipsis','交易操作')}</td>
    </tr>`).join('')}</tbody></table></div>`
}
function searchBox(placeholder){
  return `<label class="search">${icon('Search',17)}<input id="query" type="search" aria-label="搜索" placeholder="${placeholder}" value="${esc(query)}"></label>`
}
function records(){
  return `${Wallet.active()?'':Imports.summary()}<section class="card"><div class="filters">${searchBox('搜索标的、代码、策略或备注')}
    <select id="filter" aria-label="筛选交易">${Object.entries({all:'全部交易',pos:'盈利',neg:'亏损',long:'做多',short:'做空'}).map(([k,v])=>`<option value="${k}" ${filter===k?'selected':''}>${v}</option>`).join('')}</select>
    ${btn('csv',icon('Download',16)+'导出 CSV','btn push')}</div><div id="list"></div></section>`
}
function matching(){
  const q=query.trim().toLowerCase()
  return visible().filter(t=>(filter==='all'||filter===tone(pnl(t))||filter===t.side)&&
    [t.name,t.code,t.strategy,t.memo,t.date].some(s=>s.toLowerCase().includes(q)))
}
function drawRecords(){
  const rows=matching(),total=Math.max(1,Math.ceil(rows.length/15))
  pageNo=Math.min(total,Math.max(1,pageNo))
  $('#list').innerHTML=(rows.length?table(rows.slice((pageNo-1)*15,pageNo*15)):empty('没有符合条件的交易','reset','重置筛选'))+
    `<div class="pager">共 ${rows.length} 笔 <span>净盈亏 ${money(metrics(rows).net)}</span><div class="push">${btn('page:-1',icon('ChevronLeft'),'icon-btn',pageNo===1?'disabled':'aria-label="上一页"')}${pageNo} / ${total}${btn('page:1',icon('ChevronRight'),'icon-btn',pageNo===total?'disabled':'aria-label="下一页"')}</div></div>`
}
function journal(){
  return `<section class="card"><div class="filters">${searchBox('搜索笔记标题或内容')}</div><div id="notes"></div></section>`
}
function drawNotes(){
  const days=byDate(account().trades)
  const list=sorted(account().notes.filter(n=>inRange(n.date,range())&&(n.title+n.body+n.date).toLowerCase().includes(query.trim().toLowerCase())))
  $('#notes').innerHTML=list.map(n=>`<article data-act="note:${n.date}"><div class="row"><span class="date">${n.date}</span>${days.has(n.date)?money(metrics(days.get(n.date)).net):''}${tool('note:'+n.date,'SquarePen','编辑笔记','icon-btn push')}</div><h2>${esc(n.title)}</h2><p>${esc(n.body)}</p></article>`).join('')||empty('暂无符合条件的笔记','note','写复盘')
}
function analytics(rows){
  const groups=new Map()
  for(const t of rows){
    const label=group==='side'?(t.side==='long'?'做多':'做空'):t[group]||'未分类'
    if(!groups.has(label))groups.set(label,[])
    groups.get(label).push(t)
  }
  const list=[...groups].map(([label,trades])=>({label,...metrics(trades)})).sort((a,b)=>b.net-a.net)
  const max=Math.max(1,...list.map(x=>Math.abs(x.net)))
  return `${summary(rows)}<section class="card"><div class="card-head"><h2>表现分析</h2><div class="seg">${['strategy','name','side'].map((k,i)=>btn('group:'+k,['策略','标的','方向'][i],group===k?'active':'')).join('')}</div></div>
  ${!rows.length?empty():`<div class="scroll"><table class="stats"><thead><tr><th>分组</th><th>交易笔数</th><th>盈利 / 亏损笔数</th><th>胜率</th><th>盈亏比</th><th>净盈亏</th><th>盈亏对比</th></tr></thead>
  <tbody>${list.map(s=>`<tr><td>${esc(s.label)}</td><td>${s.count}</td><td>${s.wins} / ${s.losses}</td><td>${pct(s.rate)}</td><td>${ratio(s.ratio)}</td><td>${money(s.net)}</td><td><div class="meter"><div class="${tone(s.net)}" style="width:${Math.abs(s.net)/max*100}%"></div></div></td></tr>`).join('')}</tbody></table></div>`}
  </section>`
}
function hideMenu(){pop.hidden=true;anchor=null}
function menu(el,html){
  if(el===anchor){hideMenu();return}
  anchor=el;pop.innerHTML=html;pop.hidden=false
  const r=el.getBoundingClientRect()
  pop.style.left=Math.max(12,Math.min(innerWidth-pop.offsetWidth-12,r.right-pop.offsetWidth))+'px'
  pop.style.top=(r.bottom+8+pop.offsetHeight>innerHeight&&r.top>pop.offsetHeight?r.top-pop.offsetHeight-6:r.bottom+8)+'px'
}
function dialog(title,content,wide=false){
  hideMenu()
  modal.className=wide?'wide':''
  modal.innerHTML=`<div class="dialogHead"><h2 id="dialogTitle">${title}</h2>${tool('close','X','关闭')}</div>${content}`
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
}
function field(label,k,v='',type='text',attrs=''){
  return `<label>${label}<input type="${type}" name="${k}" value="${esc(v)}" ${attrs}></label>`
}
function dates(k,date= today(),extra=''){
  return field('日期',k,date,'date','required min="1900-01-01" max="'+today()+'" '+extra)
}
function footer(label,other=''){
  return `<div class="footer">${other}${btn('close','取消','btn push')}<button class="btn primary">${label}</button></div>`
}
function tradeForm(t,day){
  if(t&&Broker.imported(t))return Imports.annotate(t)
  const hl=state.active==='hl'
  const when=day&&day!==today()?new Date(day+'T12:00:00').valueOf():Date.now()
  const item=t||{date:day||today(),side:'long',fee:0}
  if(hl&& !t)Object.assign(item,{code:Kline.coin(),entryMs:when-3600000,exitMs:when,...Kline.takeDraft()})
  const number='step="any" min="0.00000001" max="1000000000000" required placeholder="0.00"'
  const options=[...new Set(account().trades.map(x=>x.strategy).filter(Boolean))]
  dialog((t?'编辑交易':'记录交易')+'<small>'+accountName()+'</small>',`
  <form id="trade" data-id="${t?.id||''}">
    <div class="form-grid">
      ${hl?field('永续合约','code',item.code,'text','required placeholder="BTC" maxlength="32"')+'<input type="hidden" name="name">':`${field('交易标的','name',item.name,'text','required maxlength="40" placeholder="例如 宁德时代"')}
      ${field('代码（选填）','code',item.code,'text','maxlength="28" placeholder="例如 300750"')}`}
      <label>交易方向<select name="side"><option value="long">做多</option><option value="short" ${item.side==='short'?'selected':''}>做空</option></select></label>
      ${hl?field('入场时间（本地）','entryTime',HL.input(item.entryMs),'datetime-local','step="1" required')+field('出场时间（本地）','exitTime',HL.input(item.exitMs),'datetime-local','step="1" required'):dates('date',item.date).replace('日期','平仓日期')}
      ${field('开仓价','entry',item.entry,'number',number)}${field('平仓价','exit',item.exit,'number',number)}
      ${field('交易数量','qty',item.qty,'number',number)}${field('手续费合计','fee',item.fee,'number','min="0" step="any" max="1000000000000" required')}
    </div>
    ${field('交易策略（选填）','strategy',item.strategy,'text','list="strategies" maxlength="32" placeholder="选择或输入策略"')}
    <datalist id="strategies">${options.map(s=>`<option value="${esc(s)}">`).join('')}</datalist>
    <label>交易备注（选填）<textarea name="memo" rows="2" placeholder="记录开平仓理由、执行情况或改进点…">${esc(item.memo)}</textarea></label>
    <div class="result">净盈亏 <span id="preview">—</span></div>
    ${footer('保存交易',t?tool('delete:'+t.id,'Trash2','删除交易','icon-btn danger'):'')}
  </form>`,true)
  preview()
}
function tradeValues(){
  const t=Object.fromEntries(new FormData($('#trade')))
  for(const k of ['qty','fee','entry','exit'])t[k]=Number(t[k])
  for(const k of ['name','code','strategy','memo'])t[k]=t[k].trim()
  if(t.entryTime){
    t.entryMs=Date.parse(t.entryTime);t.exitMs=Date.parse(t.exitTime)
    t.opened=t.entryTime.slice(0,10);t.date=t.exitTime.slice(0,10)
    t.name=t.code=HL.symbol(t.code)
    delete t.entryTime;delete t.exitTime
  }
  return t
}
function preview(){
  const t=tradeValues()
  $('#preview').innerHTML=t.qty>0&&t.entry>0&&t.exit>0&&t.fee>=0?money(pnl(t)):'—'
}
function dayView(day){
  const rows=account().trades.filter(t=>t.date===day),s=metrics(rows),n=account().notes.find(x=>x.date===day)
  dialog(day+' · 交易复盘',`<div class="result">${s.count} 笔交易 ${money(s.net)}</div>
   <div class="day-list">${rows.map(t=>btn('edit:'+t.id,`<span>${esc(t.name)} <small>${t.side==='long'?'做多':'做空'}</small></span>${money(pnl(t))}`)).join('')||'<p>当天暂无交易</p>'}</div>
   ${n?`<h3>${esc(n.title)}</h3><p class="body-text">${esc(n.body)}</p>`:''}
   ${day<=today()?`<div class="footer">${btn('note:'+day,icon('NotebookPen',17)+(n?'编辑复盘':'写复盘'),'btn')}${btn('add:'+day,icon('Plus',18)+'记录交易','btn primary')}</div>`:''}`)
}
function noteForm(date=today()){
  const n=account().notes.find(x=>x.date===date)
  dialog((n?'编辑复盘':'写复盘')+'<small>'+accountName()+'</small>',`<form id="note" data-date="${n?.date||''}">
    ${dates('date',date)}${field('标题','title',n?.title,'text','maxlength="80" required placeholder="今天的交易有哪些收获？"')}
    <label>复盘内容<textarea name="body" rows="8" required placeholder="回顾交易计划、执行纪律和情绪变化，写下下次想做的调整。">${esc(n?.body)}</textarea></label>
    ${footer('保存笔记',n?tool('delNote:'+date,'Trash2','删除笔记','icon-btn danger'):'')}
  </form>`,true)
}
function settings(){
  dialog('偏好设置',`<form id="settings">
    <label>盈亏颜色<select name="colors"><option value="green">绿盈红亏</option><option ${state.red?'selected':''} value="red">红盈绿亏</option></select></label>
    ${state.active==='hl'?'<p>Hyperliquid 永续合约按 USDC 计价，以 $ 显示。</p>':`<label>显示货币（仅调整符号）<select name="currency">${['¥','$','HK$','€'].map((x,i)=>'<option '+(unit()===x?'selected':'')+' value="'+x+'">'+['人民币 ¥','美元 $','港元 HK$','欧元 €'][i]+'</option>').join('')}</select></label>`}
    <h3>${accountName()} · 数据管理</h3>
    <p>数据仅保存在当前浏览器。清理缓存或更换设备前，请导出交易和笔记备份。</p>
    <div class="row">${btn('backup',icon('Download',16)+'导出备份','btn')}${Wallet.active()?btn('walletOff','切回手动账户','btn'):btn('import',icon('Upload',16)+'恢复备份','btn')}</div>
    <h3>标的分区</h3><div class="row">${btn('watchBackup',icon('Download',16)+'导出分区','btn')}${btn('watchRestore',icon('Upload',16)+'导入分区','btn')}</div>
    ${footer('保存设置')}</form>`)
}
function confirmAction(title,body,label,cb){
  dialog(title,'<p>'+esc(body)+'</p><div class="footer">'+btn('close','取消','btn')+btn('yes',label,'btn destructive')+'</div>')
  modal.querySelector('[data-act="yes"]').onclick=cb
}
function download(filename,body,type){
  const a=document.createElement('a')
  a.href=URL.createObjectURL(new Blob([body],{type}));a.download=filename;a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),2000)
}
function csv(){
  const rows=matching()
  if(!rows.length){showToast('没有可导出的交易');return}
  const cells=v=>'"'+(typeof v==='string'&&/^[\s=+@-]/.test(v)?"'":'')+String(v).replaceAll('"','""')+'"'
  const data=[['平仓日期','标的','代码','方向','开仓价','平仓价','数量','手续费','净盈亏','交易策略','备注'],
    ...rows.map(t=>[t.date,t.name,t.code,t.side==='long'?'做多':'做空',t.entry,t.exit,t.qty,t.fee,pnl(t),t.strategy,t.memo])]
  if(state.active==='hl'){
    data[0].push('入场时间（本地）','出场时间（本地）')
    rows.forEach((t,i)=>data[i+1].push(HL.label(t.entryMs),HL.label(t.exitMs)))
  }
  download(accountName()+'-交易记录-'+today()+'.csv','\ufeff'+data.map(row=>row.map(cells).join(',')).join('\r\n'),'text/csv;charset=utf-8')
}
$('#restore').onchange=async e=>{
  const file=e.target.files[0];if(!file)return
  e.target.value=''
  try{
    const data=JSON.parse(await file.text())
    if(!validateAccount(data))throw Error()
    const cryptoRecord=data.trades.some(t=>t.entryMs)||data.fills?.some(f=>f.dir)
    if(cryptoRecord&&state.active!=='hl'){dialog('请选择 Hyperliquid 账户','<p>这份备份含有永续合约交易，请先切换到 Hyperliquid 账户再恢复。</p>');return}
    if(state.active==='hl'&&(data.trades.some(t=>!t.entryMs)||data.fills?.some(f=>!f.dir))){dialog('账户类型不符','<p>请在普通交易账户中恢复这份备份。</p>');return}
    confirmAction('恢复备份',`将用备份中的 ${data.trades.length} 笔交易、${data.ideas?.length||0} 条观点和 ${data.notes.length} 篇笔记替换「${accountName()}」中的现有数据。请确认已备份当前记录。`,'确认替换',()=>{
      state[state.active]=data;period='all';Kline.reset();finish('备份已恢复')
    })
  }catch{dialog('无法恢复','<p>文件格式有误，请选择由复盘手记导出的 JSON 备份。</p>')}
}
function errorMessage(form,msg){
  let el=form.querySelector('.err')
  if(!el){el=document.createElement('p');el.className='err';form.querySelector('.footer').before(el)}
  el.textContent=msg
}
modal.addEventListener('click',e=>{
  if(storageFailed||!e.target.closest('button')||e.target.closest('[data-act="close"]'))return
  if(snapshot!==localStorage.getItem(key)){
    e.preventDefault();e.stopImmediatePropagation()
    let message=modal.querySelector('.conflict')
    if(!message){
      message=document.createElement('p');message.className='conflict err'
      message.textContent='其他标签页已更新记录。请复制需要保留的内容，关闭窗口后重新编辑。'
      modal.append(message)
    }
    message.scrollIntoView({block:'nearest'})
  }
},true)
modal.onsubmit=e=>{
  e.preventDefault()
  const f=e.target,d=Object.fromEntries(new FormData(f))
  if(f.id==='annotate'){
    const t=account().trades.find(t=>t.id===f.dataset.id)
    if(t){t.strategy=d.strategy.trim();t.memo=d.memo.trim();finish('复盘信息已保存')}
  }else if(f.id==='trade'){
    const t=tradeValues()
    if(state.active==='hl'&&(!HL.valid(t.code)||t.exitMs> Date.now()||t.entryMs>t.exitMs))return errorMessage(f,'请核对合约与时间，入场不能晚于出场，出场不能晚于当前时间。')
    if(!t.name)return errorMessage(f,'请填写交易标的')
    t.id=f.dataset.id||crypto.randomUUID()
    if(!validateAccount({trades:[t],notes:[]}))return errorMessage(f,'请检查交易内容和日期')
    const rows=account().trades,index=rows.findIndex(x=>x.id===t.id)
    if(index>=0)rows[index]=t
    else rows.unshift(t)
    if(!inRange(t.date,range()))period='all'
    month=t.date.slice(0,7);query='';filter='all';pageNo=1
    if(t.entryMs)Kline.select(t)
    finish('交易已保存至'+accountName())
  }else if(f.id==='note'){
    if(!d.title.trim()||!d.body.trim())return errorMessage(f,'请填写标题和复盘内容')
    if(f.dataset.date!==d.date&&account().notes.some(n=>n.date===d.date))return errorMessage(f,'该日期已有笔记，请打开原笔记进行编辑。')
    account().notes=account().notes.filter(n=>n.date!==f.dataset.date).concat(d)
    month=d.date.slice(0,7);query=''
    if(!inRange(d.date,range()))period='all'
    finish('笔记已保存至'+accountName())
  }else if(f.id==='periodForm'){
    if(d.start>d.end)return errorMessage(f,'结束日期不能早于开始日期')
    start=d.start;end=d.end;period='custom';pageNo=1;month=end.slice(0,7);modal.close();render()
  }else if(f.id==='settings'){
    state.red=d.colors==='red';if(state.active!=='hl')state.currency=d.currency;finish('设置已保存')
  }
}
document.addEventListener('input',e=>{
  if(e.target.closest('#trade'))preview()
  if(e.target.id==='query'){
    query=e.target.value;pageNo=1
    if(page==='trades')drawRecords()
    else drawNotes()
  }
})
document.addEventListener('change',e=>{
  if(e.target.id==='filter'){filter=e.target.value;pageNo=1;drawRecords()}
})
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideMenu()})
window.addEventListener('scroll',hideMenu)
modal.addEventListener('click',e=>{
  if(e.target===modal){
    const r=modal.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()
  }
})
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act]'),row=e.target.closest('tr[data-row]')
  if(!el&&!row){hideMenu();return}
  const [act,id]=(el?el.dataset.act:'edit:'+row.dataset.row).split(':')
  const item=id?account().trades.find(t=>t.id===id):undefined
  if(!['accounts','period','options','info'].includes(act))hideMenu()
  switch(act){
    case 'period':menu(el,['7','30','90','month','year','all','custom'].map(k=>btn('range:'+k,periods[k]+(period===k?icon('Check',16):''),period===k?'selected':'')).join(''));break
    case 'range':
      if(id==='custom')dialog('自定义日期',`<form id="periodForm">${dates('start',start).replace('日期','开始日期')}${dates('end',end).replace('日期','结束日期')}${footer('应用')}</form>`)
      else{period=id;pageNo=1;month=today().slice(0,7);render()}
      break
    case 'accounts':menu(el,btn('wallet',icon('Wallet',17)+'同步钱包')+['hl','mine','demo'].map(k=>btn('account:'+k,icon(k==='hl'?'Waves':k==='mine'?'UserRound':'FlaskConical',17)+accountNames[k]+(state.active===k?icon('Check',16):''),state.active===k?'selected':'')).join('')+'<p>各账户的记录独立保存</p>');break
    case 'account':state.active=id;if(page==='kline'&&id==='mine')location.hash='home';period=initialPeriod();query='';filter='all';pageNo=1;month=today().slice(0,7);finish('已切换至'+accountName());break
    case 'info':menu(el,'<p class="help">'+el.dataset.help+'<br>较上期为与前一段等长时间相比的相对变化。</p>');break
    case 'chart':chartMode=id;render();break
    case 'group':group=id;render();break
    case 'month':
      if(id==='0')month=today().slice(0,7)
      else{const d=localDate(month+'-01');d.setMonth(d.getMonth()+Number(id));if(isDate(ymd(d)))month=ymd(d).slice(0,7)}
      $('.calendar').innerHTML=calendar();break
    case 'day':dayView(id);break
    case 'note':noteForm(id);break
    case 'add':tradeForm(null,id);break
    case 'kline':Kline.select(item);location.hash='kline';break
    case 'options':menu(el,(state.active==='hl'?btn('kline:'+id,icon('ChartCandlestick',16)+'查看 K 线'):'')+btn('edit:'+id,icon('Pencil',16)+'编辑交易')+btn('day:'+item.date,icon('BookOpen',16)+'当日复盘')+(Broker.imported(item)?btn('ledger',icon('Table2',16)+'交割单明细'):btn('delete:'+id,icon('Trash2',16)+'删除交易','danger')));break
    case 'edit':tradeForm(item);break
    case 'delete':confirmAction('删除交易',`确认删除 ${item.date} 的「${item.name}」交易记录？此操作无法撤销。`,'删除',()=>{account().trades=account().trades.filter(t=>t.id!==id);finish('交易已删除')});break
    case 'delNote':confirmAction('删除笔记','确定删除 '+id+' 的复盘笔记？此操作无法撤销。','删除',()=>{account().notes=account().notes.filter(n=>n.date!==id);finish('笔记已删除')});break
    case 'page':pageNo+=Number(id);drawRecords();window.scrollTo(0,0);break
    case 'reset':period='all';filter='all';query='';pageNo=1;render();break
    case 'csv':csv();break
    case 'settings':settings();break
    case 'watchBackup':Markets.backup();break
    case 'watchRestore':Markets.restore();break
    case 'backup':download(accountName()+'-复盘手记-'+today()+'.json',JSON.stringify(Wallet.active()?{...account(),walletEvents:Wallet.events(),walletFunding:Wallet.funding()}:account(),null,2),'application/json');break
    case 'import':if(Wallet.active()){showToast('请切回手动账户后恢复备份，避免覆盖钱包数据。');break}$('#restore').click();break
    case 'broker':Imports.start(state.active==='hl');break
    case 'wallet':Wallet.manage();break
    case 'walletOff':Wallet.off();break
    case 'walletFills':Wallet.ledger(false);break
    case 'walletFunding':Wallet.ledger(true);break
    case 'ledger':if(Wallet.active())Wallet.ledger();else Imports.history();break
    case 'close':modal.close();break
  }
})
window.addEventListener('hashchange',go)
async function boot(){
  if(state.wallet){
    await Wallet.hydrate()
    period=initialPeriod()
    month=(Wallet.events().at(-1)?.date||today()).slice(0,7)
  }
  go();Wallet.start()
}
boot()