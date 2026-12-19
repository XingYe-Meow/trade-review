'use strict'
// Only public, read-only Hyperliquid info requests are supported.
const HyperAPI=(()=>{
  const address=s=>/^0x[0-9a-f]{40}$/i.test(s)
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  async function info(body,signal){
    for(let i=0;i<4;i++){
      signal?.throwIfAborted()
      const timeout=AbortSignal.timeout(20000)
      let res
      try{
        res=await fetch('https://api.hyperliquid.xyz/info',{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(body),credentials:'omit',referrerPolicy:'no-referrer',signal:signal?AbortSignal.any([signal,timeout]):timeout})
      }catch(e){
        signal?.throwIfAborted()
        if(i>=2)throw Error('无法连接 Hyperliquid，请检查网络后重试。')
      }
      if(res?.ok)return res.json()
      if(res&&res.status!==429&&res.status<500)throw Error('查询失败（HTTP '+res.status+'），请核对主网地址。')
      if(i<3)await delay(1200*2**i)
    }
    throw Error('接口当前限流或暂不可用，请稍后重试。')
  }
  const spot=code=>/^@\d+$/.test(code)||code.includes('/')
  function markets(perps,spots,categories=[]){
    const groups=new Map(categories)
    const list=new Map()
    for(const m of perps)for(const item of m.universe){
      if(item.isDelisted||item.isInactive||!item.name)continue
      const code=item.name,split=code.indexOf(':')
      list.set(code,{code,name:code.slice(split+1),venue:split>=0?code.slice(0,split):'Hyperliquid',kind:split>=0?'hip':'perp',lev:item.maxLeverage,category:groups.get(code)})
    }
    const tokenMap=new Map(spots.tokens.map(t=>[t.index,t.name]))
    for(const p of spots.universe){
      if(p.isDelisted||p.isInactive||!p.name)continue
      const label=p.tokens.map(i=>tokenMap.get(i)||String(i)).join('/')
      list.set(p.name,{code:p.name,name:label,kind:'spot',venue:'现货'})
    }
    return [...list.values()]
  }
  async function directory(){
    const perp=async()=>{
      try{return await info({type:'allPerpMetas'})}
      catch{
        const dexes=await info({type:'perpDexs'})
        const out=[]
        for(const dex of dexes)out.push(await info(dex?{type:'meta',dex:dex.name}:{type:'meta'}))
        return out
      }
    }
    const [p,s,c]=await Promise.all([perp(),info({type:'spotMeta'}),info({type:'perpCategories'}).catch(()=>[])])
    return markets(p,s,Array.isArray(c)?c:[])
  }
  const id=(type,x)=>type==='userFunding'?[x.time,x.delta.coin,x.hash||''].join('|'):
    [x.time,x.coin,x.tid??x.hash,x.oid,x.side,x.px,x.sz].join('|')
  async function pages(type,user,start,end,signal,progress,request=info){
    const results=new Map()
    let cursor=start,limited=false
    for(;;){
      signal?.throwIfAborted()
      const body={type,user,startTime:cursor,endTime:end}
      if(type==='userFillsByTime')body.aggregateByTime=false
      const rows=await request(body,signal)
      if(!Array.isArray(rows))throw Error('接口返回格式异常，保留上一次同步结果。')
      let last=cursor
      for(const r of rows){
        if(!Number.isSafeInteger(r.time)||r.time<cursor||r.time>end)throw Error('接口时间范围异常，未覆盖本地记录。')
        last=Math.max(last,r.time)
        results.set(id(type,r),r)
      }
      progress?.(type,results.size)
      if(type==='userFillsByTime'&&results.size>=10000){limited=true;break}
      if(rows.length<500)break
      if(last===cursor){
        if(rows.length>=2000||type==='userFunding')limited=true
        if(cursor>=end)break
        cursor++
      }else cursor=last
      // Inclusive cursor plus deduplication keeps fills sharing a millisecond.
      await delay(100)
    }
    return {rows:[...results.values()],limited}
  }
  const directions={'openlong':'OL','openshort':'OS','closelong':'CL','closeshort':'CS','long>short':'LS','short>long':'SL'}
  const names={OL:'开多',OS:'开空',CL:'平多',CS:'平空',LS:'多转空',SL:'空转多',B:'买入',A:'卖出'}
  function normalize(r){
    const ms=r.time,dt=new Date(ms),code=r.coin,isSpot=spot(code)
    const direction=String(r.dir||'').replace(/\s/g,'').toLowerCase()
    let dir=isSpot?r.side:directions[direction]
    if(!dir&&!isSpot&&r.startPosition!=null&&Number.isFinite(+r.startPosition)){
      const position=+r.startPosition
      if(r.side==='B')dir=position>=0?'OL':+r.sz>-position?'SL':'CS'
      if(r.side==='A')dir=position<=0?'OS':+r.sz>position?'LS':'CL'
    }
    const serial=String(r.tid??'')
    const key=id('userFillsByTime',r)
    const uid=[ms,serial&&serial!=='0'?serial:[r.oid||'0',r.side,r.px,r.sz].join('_'),code].join('_').replace(/[^\w]/g,'_')
    if(!Number.isFinite(+r.px)||!Number.isFinite(+r.sz)||!Number.isFinite(+r.fee)||!(+r.px>0&&+r.sz>0))throw Error('成交价格、数量或费用不完整。')
    const f={key,id:'w_'+uid,batch:'0000000000000000',serial,ms,date:ymd(dt),time:HL.label(ms).slice(-8),code,name:code,side:r.side==='B'?'B':'S',account:'',dir:dir||'',
      action:names[dir]||r.dir||'其他',qty:+r.sz,price:+r.px,fee:+r.fee,feeToken:r.feeToken||'USDC',closed:+r.closedPnl||0,isSpot}
    if(r.startPosition!=null&&Number.isFinite(+r.startPosition))f.position=Math.abs(+r.startPosition)
    return f
  }
  function payment(r){
    const d=r.delta
    if(!d||d.type!=='funding'||!d.coin||!Number.isFinite(+d.usdc))throw Error('资金费字段不完整，保留上一次同步结果。')
    return {key:id('userFunding',r),ms:r.time,code:d.coin,amount:+d.usdc,rate:+d.fundingRate||0,qty:+d.szi||0,date:ymd(new Date(r.time))}
  }
  function combine(saved,fresh,convert){
    const map=new Map(saved.map(f=>[f.key,f]))
    for(const row of fresh){
      const item=convert(row)
      map.set(item.key,item)
    }
    return [...map.values()].sort((a,b)=>a.ms-b.ms)
  }
  async function sync(user,old,signal,progress,request=info,now=Date.now()){
    if(!address(user)||old&&old.address!==user)throw Error('请输入有效的 0x 钱包地址。')
    const start=Math.max(0,(old?.updated||0)-300000)
    const fills=await pages('userFillsByTime',user,start,now,signal,progress,request)
    const funding=await pages('userFunding',user,start,now,signal,progress,request)
    return {address:user,updated:now,limited:!!(fills.limited||old?.limited),fundingLimited:!!(funding.limited||old?.fundingLimited),
      events:combine(old?.events||[],fills.rows,normalize),payments:combine(old?.payments||[],funding.rows,payment)}
  }
  return {address,spot,markets,directory,normalize,payment,pages,sync}
})()
