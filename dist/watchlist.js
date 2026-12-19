'use strict'
// Exchange codes are immutable. Personal names, hidden flags and grouping are a separate view.
const Watchlist=(()=>{
  const crypto=['BTC','ETH','HYPE']
  const colors=['#3376fa','#8b62e8','#069e88','#e59a26','#5793b1','#df6382','#64748b']
  const presets=[['crypto','加密货币'],['stocks','股票'],['indices','指数'],['commodities','商品'],['fx','外汇'],['rates','利率'],['preipo','上市前'],['other','未分区']]
  const defaults=()=>({groups:presets.map(([id,name],i)=>({id,name,color:colors[i%colors.length]})),items:{},order:[]})
  const validCode=code=>typeof code==='string'&&code!=='__proto__'&&HL.valid(code)
  function category(m){
    const cat=String(m.category||'').toLowerCase()
    if(cat==='crypto'||m.kind==='spot'||m.kind==='perp')return 'crypto'
    if(cat==='stock')return 'stocks'
    if(presets.some(([id])=>cat===id))return cat
    if(/^(hyna:|mkts:BVIV$|para:(TOTAL2|OTHERS|BTCD|TREAD|DRV|HYPE2|VAR)$|io:PRL$)/i.test(m.code))return 'crypto'
    if(/^(XYZ100|KR200|JP225|SP500|NIFTY|US500)$/i.test(m.name))return 'indices'
    if(/^(GOLD|SILVER|COPPER|PLATINUM|PALLADIUM|NATGAS|CL|BRENTOIL|OIL)$/i.test(m.name))return 'commodities'
    if(/^(JPY|GBP|EUR)$/.test(m.name))return 'fx'
    if(/^(2Y|10Y|30Y)$/.test(m.name))return 'rates'
    if(/^(xyz|io|para):/.test(m.code))return 'stocks'
    return 'other'
  }
  function valid(p){
    if(!p||!Array.isArray(p.groups)||!p.groups.every(g=>g&&typeof g.id==='string'&&/^[a-z0-9-]+$/.test(g.id)&&
      !['all','traded'].includes(g.id)&&typeof g.name==='string'&&g.name.trim()&&g.name.length<=18&&colors.includes(g.color)))return false
    const ids=new Set(p.groups.map(g=>g.id))
    return ids.size===p.groups.length&&ids.has('other')&&p.items&&typeof p.items==='object'&&!Array.isArray(p.items)&&
      Object.entries(p.items).every(([code,x])=>validCode(code)&&x&&typeof x==='object'&&(!x.group||ids.has(x.group))&&
        ['label','alias'].every(k=>x[k]==null||typeof x[k]==='string')&&['added','hidden'].every(k=>x[k]==null||typeof x[k]==='boolean'))&&
      Array.isArray(p.order)&&p.order.every(validCode)
  }
  const item=(p,c)=>Object.hasOwn(p.items,c)?p.items[c]:{}
  function visible(p,m){
    const x=item(p,m.code)
    if(x.hidden)return false
    if(x.added)return true
    return category(m)==='crypto'?crypto.includes(m.code):true
  }
  function view(p,rows){
    const map=new Map(rows.map(m=>[m.code,m]))
    for(const code of crypto)if(!map.has(code)&&!rows.length)map.set(code,{code,name:code,kind:'perp',venue:'Hyperliquid'})
    for(const [code,x] of Object.entries(p.items))if(x.added&&!map.has(code))map.set(code,{code,name:x.label||code,kind:'manual',venue:'自定义'})
    const index=new Map(p.groups.map((g,i)=>[g.id,i]))
    const order=new Map(p.order.map((c,i)=>[c,i]))
    const result=[]
    for(const m of map.values()){
      if(!validCode(m.code)||!visible(p,m))continue
      const x=item(p,m.code),group=x.group||category(m)
      result.push({...m,alias:x.alias||'',group:index.has(group)?group:'other'})
    }
    const rank=m=>order.get(m.code)??(p.order.length+(crypto.includes(m.code)?crypto.indexOf(m.code):5))
    return result.sort((a,b)=>index.get(a.group)-index.get(b.group)||rank(a)-rank(b))
  }
  function move(p,codes,group,before,list){
    for(const code of codes)p.items[code]={...item(p,code),group}
    const rest=list.map(m=>m.code).filter(c=>!codes.includes(c))
    const at=rest.indexOf(before)
    rest.splice(at<0?rest.length:at,0,...codes)
    p.order=rest
  }
  function deleteGroup(p,id){
    if(id==='other')return
    p.groups=p.groups.filter(g=>g.id!==id)
    for(const x of Object.values(p.items))if(x.group===id)x.group='other'
  }
  return {crypto,colors,defaults,valid,validCode,item,category,visible,view,move,deleteGroup}
})()
