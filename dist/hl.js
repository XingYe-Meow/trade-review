'use strict'
// Hyperliquid perpetual fills are stored as absolute instants. Calendar labels use local time.
const HL=(()=>{
  const clock=d=>[d.getHours(),d.getMinutes(),d.getSeconds()].map(pad).join(':')
  const input=ms=>ymd(new Date(ms))+'T'+clock(new Date(ms))
  const label=ms=>input(ms).replace('T',' ')
  const currency=v=>(v>0?'+':v<0?'−':'')+'$'+Math.abs(v).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:6})
  const symbol=s=>{
    const code=String(s||'').trim().replace(/[-/]?(PERP|USDC|USDT)$/i,'')
    const parts=code.split(':')
    return (parts.length===2?parts[0].toLowerCase()+':':'')+parts.at(-1).toUpperCase().replace(/^K(?=[A-Z]{2})/,(m)=>/^k/.test(parts.at(-1))?'k':'K')
  }
  const valid=s=>/^(@\d+|PURR\/USDC)$/.test(s)||/^(?:[a-z0-9_]{1,16}:)?[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$/.test(s)
  function stamp(value,utc=false,dmy=false,epoch=false){
    const s=String(value??'').trim()
    if(/^\d{10,13}$/.test(s))return +s*(s.length===10?1000:1)
    if(+s>=10000&&+s<80000){
      const ms=Math.round((+s-(epoch?24107:25569))*86400000)
      const d=new Date(ms)
      return utc?ms:new Date(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate(),d.getUTCHours(),d.getUTCMinutes(),d.getUTCSeconds(),d.getUTCMilliseconds()).valueOf()
    }
    if(!s)return NaN
    const m=s.match(/^(\d{1,4})[./-](\d{1,2})[./-](\d{1,4})[T,\s]+(\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?\s*(AM|PM)?\s*(Z|UTC|[+-]\d\d:?\d\d)?$/i)
    if(!m)return NaN
    const [y,mo,day]=m[1].length===4?[m[1],m[2],m[3]]:[m[3],dmy?m[2]:m[1],dmy?m[1]:m[2]]
    const date=y+'-'+pad(mo)+'-'+pad(day)
    if(!isDate(date))return NaN
    const h=m[8]?+m[4]%12+(m[8].toUpperCase()==='PM'?12:0):+m[4]
    return Date.parse(date+'T'+pad(h)+':'+m[5]+':'+(m[6]||'00')+'.'+(m[7]||'').padEnd(3,'0').slice(0,3)+(m[9]?.toUpperCase().replace('UTC','Z')||(utc?'Z':'')))
  }
  const fields={time:['time','timestamp','timeutc','datetime','时间','成交时间'],coin:['coin','symbol','market','币种'],dir:['dir','direction','方向','操作'],px:['px','price','成交价'],sz:['sz','size','qty','数量'],fee:['fee','手续费'],token:['feetoken'],serial:['tid','tradeid','fillid'],position:['startposition']}
  function detect(row){
    const cells=row.map(v=>String(v).toLowerCase().replace(/[\s_-]/g,''))
    const f=Object.fromEntries(Object.entries(fields).map(([key,names])=>[key,cells.findIndex(c=>names.includes(c))]))
    if(['coin','time','dir','px','sz'].some(k=>f[k]===-1))return null
    return f
  }
  function parse(sheet,index,f,alias,reverse,utc,dmy){
    const entries=[],issues=[]
    const directions={'openlong':'OL','openshort':'OS','closelong':'CL','closeshort':'CS','开多':'OL','平多':'CL','开空':'OS','平空':'CS','long>short':'LS','short>long':'SL'}
    for(let i=index+1;i<sheet.rows.length;i++){
      const row=sheet.rows[i]
      if(!row?.some(x=>String(x??'').trim()))continue
      const get=k=>String(row[f[k]]??'').trim()
      const num=k=>Number(get(k).replace(/[$,]/g,''))
      try{
        const ms=stamp(get('time'),utc,dmy,sheet.epoch)
        if(!Number.isFinite(ms)||ms>Date.now()+60000||ms<1e12)throw Error('时间无效，请核对时区和月日顺序')
        const dt=new Date(ms),code=symbol(get('coin'))
        const dir=directions[get('dir').toLowerCase().replace(/\s/g,'')]
        if(!valid(code)||!['OL','OS','CL','CS','LS','SL'].includes(dir))throw Error('仅支持永续合约开平仓和反手成交')
        const qty=Math.abs(num('sz')),price=num('px'),fee=num('fee')
        if(!(qty>=1e-8&&qty<=1e9&&price>0&&price<=1e12&&Number.isFinite(fee)))throw Error('价格、数量或手续费无效')
        if(get('token')&&!/^USDC$/i.test(get('token'))&&fee)throw Error('手续费非 USDC，未换算')
        const fill={date:ymd(dt),time:clock(dt),ms,dir,code,name:code,side:['OL','CS','SL'].includes(dir)?'B':'S',qty,price,fee,account:alias,serial:get('serial')}
        if(get('position')&&Number.isFinite(num('position')))fill.position=Math.abs(num('position'))
        entries.push({line:i+1,fill})
      }catch(e){issues.push({line:i+1,reason:e.message})}
    }
    if(reverse)entries.reverse()
    return {entries,issues}
  }
  const precision=n=>Number(n.toFixed(8))
  function match(fills,previous=[]){
    const books=new Map(),closed=[],unmatched=[],open=[],old=new Map(previous.map(t=>[t.id,t]))
    const book=(f,side)=>{
      const key=JSON.stringify([f.account,f.code,side])
      if(!books.has(key))books.set(key,{lots:[],head:0,total:0})
      return books.get(key)
    }
    function add(f,side,qty,fee){
      const b=book(f,side)
      b.lots.push({f,side,qty,fee})
      b.total=precision(b.total+qty)
    }
    for(const f of [...fills].sort((a,b)=>a.ms-b.ms)){
      const flip=f.dir==='LS'||f.dir==='SL'
      const side=(flip?f.dir[0]:f.dir[1])==='L'?'long':'short'
      if(f.dir[0]==='O'){add(f,side,f.qty,f.fee);continue}
      const b=book(f,side)
      if(flip&&f.position==null&&!b.total){unmatched.push({...f,sideName:side});continue}
      const closing=flip?Math.min(f.qty,f.position??b.total):f.qty
      let left=closing,allocated=0
      while(left>0&&b.head<b.lots.length){
        const lot=b.lots[b.head],qty=Math.min(left,lot.qty)
        const entryFee=precision(lot.fee*qty/lot.qty)
        const exitFees=precision(f.fee*(closing-left+qty)/f.qty)
        const id='fifo-'+lot.f.id+'-'+f.id,prior=old.get(id)
        closed.push({id,side,code:f.code,name:f.name,opened:lot.f.date,date:f.date,entryMs:lot.f.ms,exitMs:f.ms,entry:lot.f.price,exit:f.price,qty,
          fee:precision(entryFee+exitFees-allocated),strategy:prior?.strategy||'',memo:prior?.memo||''})
        allocated=exitFees
        lot.fee=precision(lot.fee-entryFee);lot.qty=precision(lot.qty-qty)
        left=precision(left-qty);b.total=precision(b.total-qty)
        if(!lot.qty)b.head++
      }
      if(left>0)unmatched.push({...f,qty:left,sideName:side})
      if(flip&&f.qty>closing)add(f,side==='long'?'short':'long',precision(f.qty-closing),precision(f.fee*(f.qty-closing)/f.qty))
    }
    for(const b of books.values())for(const lot of b.lots.slice(b.head)){
      open.push({...lot.f,sideName:lot.side,qty:lot.qty,fee:lot.fee})
    }
    return {closed:closed.reverse(),open,unmatched}
  }
  const direction=f=>({OL:'开多',OS:'开空',CL:'平多',CS:'平空',LS:'多转空',SL:'空转多'})[f.dir]||''
  return {detect,parse,match,stamp,input,label,valid,symbol,currency,direction}
})()
