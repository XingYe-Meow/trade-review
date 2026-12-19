'use strict'
const pad=n=>String(n).padStart(2,'0')
const ymd=d=>[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-')
const today=()=>ymd(new Date())
const localDate=s=>new Date(s+'T12:00:00')
const shift=(s,n)=>{const d=localDate(s);d.setDate(d.getDate()+n);return ymd(d)}
const isDate=s=>typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && s>='1900-01-01' && s<'9999' && ymd(localDate(s))===s
const round=n=>Math.round(n*100)/100
const pnl=t=>Number(((t.exit-t.entry)*t.qty*(t.side==='long'?1:-1)-t.fee).toFixed(t.entryMs?8:2))
const sum=xs=>Number(xs.reduce((a,b)=>a+b,0).toFixed(8))
function metrics(rows){
  const amounts=rows.map(pnl), wins=amounts.filter(v=>v>0), losses=amounts.filter(v=>v<0)
  const count=rows.length, gain=sum(wins), loss=-sum(losses)
  return {net:sum(amounts),count,rate:count?wins.length/count*100:null,
    ratio:loss&&gain?(gain/wins.length)/(loss/losses.length):null,
    wins:wins.length,losses:losses.length,gain,loss}
}
function rangeFor(mode,start,end){
  const now=today()
  if(mode==='all')return ['','']
  if(mode==='custom')return [start,end]
  if(mode==='month')return [now.slice(0,8)+'01',now]
  if(mode==='year')return [now.slice(0,4)+'-01-01',now]
  return [shift(now,1-Number(mode)),now]
}
const inRange=(date,[from,to])=>(!from||date>=from)&&(!to||date<=to)
const blank=()=>({trades:[],notes:[]})
const key='tradeReview.journal.1'
function sample(){
  const market=[
    ['贵州茅台','600519',1423.8,100],['宁德时代','300750',265.4,500],
    ['中芯国际','688981',97.7,1000],['东方财富','300059',24.2,2000],
    ['中际旭创','300308',168.25,500],['中国平安','601318',57.82,1000],
    ['比亚迪','002594',113.2,1000],['招商银行','600036',42.16,1000],
    ['工业富联','601138',58.43,1000],['紫金矿业','601899',28.57,2000]
  ]
  const setups=['突破回踩','趋势跟随','均线反弹','区间交易']
  const profits=[680,1170,-520,1640,420,-470,-810,1280,1470,590,-630,1960,820,-460,-820,1240,1650,-540,820,1740,1230]
  const days=[]
  for(let d=today();days.length<92;d=shift(d,-1)){
    if(![0,6].includes(localDate(d).getDay())) days.push(d)
  }
  const trades=[]
  days.forEach((date,i)=>{
    const net=i===21?760:i<21?profits[20-i]:Math.round((profits[(i*13)%21]*0.78-30)/20)*20
    let parts
    if(i===21||i===20)parts=[net]
    else if([6,13].includes(i))parts=[net-280,560,-610,330]
    else if(i%5===0)parts=[net-640, -420,1060]
    else if(i%4===1)parts=[net+380,-380]
    else if(i%4===2)parts=[350,net-350]
    else if(i%4===3)parts=[net]
    else parts=[net-460,460]
    parts.forEach((n,j)=>{
      const k=i*5+parts.length-j-1
      const [name,code,price,size]=market[[1,0,3,4,6,7,2,8,5,9][(k+i*2)%10]]
      const qty=size===2000&&n%20?1000:size
      const side=(k+i*2)%5===2?'short':'long',fee=qty===2000?40:20
      const entry=round(price+(k%13-3)*0.32)
      const exit=round(entry+(side==='long'?1:-1)*(n+fee)/qty)
      trades.unshift({id:'demo-'+k,date,name,code,entry,exit,qty,fee,side,strategy:setups[(k+1)%4],
        memo:k===0?'放量突破后缩量回踩，按计划分批止盈。':k===1?'跌破支撑位，按计划止损。':''})
    })
  })
  const notes=[
    {date:days[0],title:'回踩确认后再进场',body:'今天按计划等到回踩确认才买入，止损也执行得比较及时。\n\n明天只做盘前列入观察的标的，开仓前先写下离场条件。'},
    {date:days[2],title:'震荡行情下的仓位管理',body:'早盘追进的两笔交易都缺少成交量确认。下次先观察区间上下沿，避免在中间位置反复交易。'},
    {date:days[4],title:'复查本周的交易纪律',body:'执行得最好的是提前设定目标价。下一周继续记录每次偏离计划的原因。'}
  ]
  return {trades,notes}
}
function validateAccount(v){
  if(!v||!Array.isArray(v.trades)||!Array.isArray(v.notes)||(v.fills!==undefined&&!Broker.valid(v.fills)))return false
  const str=s=>typeof s==='string',positive=n=>Number.isFinite(n)&&n>0&&n<=1e12
  if(v.ideas!==undefined&&(!Array.isArray(v.ideas)||!v.ideas.every(n=>n&&str(n.id)&&/^[\w-]+$/.test(n.id)&&str(n.code)&&HL.valid(n.code)&&
    Number.isSafeInteger(n.ms)&&n.ms>=1e12&&n.ms<1e13&&str(n.body)&&positive(n.price)&&['long','short','neutral'].includes(n.bias))))return false
  return v.trades.every(t=>t&&isDate(t.date)&&str(t.id)&&/^[\w-]+$/.test(t.id)&&str(t.name)&&t.name.trim()&&
    str(t.strategy)&&str(t.code)&&str(t.memo)&&['long','short'].includes(t.side)&&
    positive(t.qty)&&positive(t.entry)&&positive(t.exit)&&Number.isFinite(t.fee)&&Math.abs(t.fee)<=1e12&&(t.entryMs==null?t.fee>=0:(Number.isSafeInteger(t.entryMs)&&Number.isSafeInteger(t.exitMs)&&t.entryMs>=1e12&&t.entryMs<=t.exitMs&&t.exitMs<1e13)))&&
    new Set(v.trades.map(t=>t.id)).size===v.trades.length&&
    v.notes.every(n=>n&&isDate(n.date)&&str(n.title)&&str(n.body))&&
    new Set(v.notes.map(n=>n.date)).size===v.notes.length
}
