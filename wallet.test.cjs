const {test}=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm'),fs=require('node:fs')
const {api,matcher}=vm.runInNewContext(['data','hl','hyper-api'].map(n=>fs.readFileSync(__dirname+'/dist/'+n+'.js','utf8')).join('\n')+'\n;({api:HyperAPI,matcher:HL})',{setTimeout})
const user='0x'+'1'.repeat(40),base=1735000000000
function fill(n){
  const buy=n%2===0
  return {time:base+Math.floor(n/3),tid:n+1,oid:n+2,coin:'BTC',dir:buy?'Open Long':'Close Long',side:buy?'B':'A',px:buy?'95000':'95100',sz:'0.1',fee:'0.05',feeToken:'USDC',closedPnl:buy?'0':'10'}
}
const fund=n=>({time:base+Math.floor(n/2),hash:'0x00',delta:{type:'funding',coin:n%2?'ETH':'BTC',szi:'.1',usdc:n%2?'-0.02':'0.03',fundingRate:'0.000001'}})
function fake(rows,fees,calls=[]){
  return async body=>{
    calls.push(body)
    const list=body.type==='userFunding'?fees:rows
    return list.filter(r=>r.time>=body.startTime&&r.time<=body.endTime).slice(0,body.type==='userFunding'?500:2000)
  }
}
const list=(n,f)=>Array.from({length:n},(_,i)=>f(i))
test('Malformed inputs are rejected before use',async()=>{
  assert(!api.address('0x'+'a'.repeat(64)))
  assert(!api.address('0x'+'g'.repeat(40)))
  await assert.rejects(api.sync('bad',null,null,null,fake([],[])))
})
test('10,000 fills and 1,501 payments with inclusive boundary timestamps',async()=>{
  const calls=[]
  const result=await api.sync(user,null,null,null,fake(list(10000,fill),list(1501,fund),calls),base+10000)
  assert.equal(result.events.length,10000)
  assert.equal(result.payments.length,1501)
  assert(result.limited)
  assert.equal(calls[1].startTime,fill(1999).time)
  const trades=matcher.match(result.events)
  assert.equal(trades.closed.length,5000)
  assert.equal(trades.closed[0].fee,.1)
  assert.equal(trades.open.length,0)
  assert.equal(trades.unmatched.length,0)
})
test('Incremental updates deduplicate overlaps and preserve historical rows',async()=>{
  const t=base+600000
  const old=await api.sync(user,null,null,null,fake(list(2,fill),list(2,fund)),t)
  const more={...fill(2),time:t-5000}
  const calls=[]
  const request=fake([more],[{...fund(3),time:t+100}],calls)
  const a=await api.sync(user,old,null,null,request,t+2000)
  const b=await api.sync(user,a,null,null,request,t+4000)
  assert.equal(calls[0].startTime,t-300000)
  assert.equal(b.events.length,3)
  assert.equal(b.payments.length,3)
  assert.equal(b.payments.at(-1).amount,-.02)
  await assert.rejects(api.sync(user,b,null,null,async body=>{if(body.type==='userFunding')throw Error('offline');return []}))
  assert.equal(b.events.length,3)
  assert.equal(b.updated,t+4000)
})
test('Spot names and HIP-3 identifiers remain distinct and delisted markets are hidden',()=>{
  const m=api.markets([{universe:[{name:'BTC'},{name:'xyz:BTC'},{name:'OLD',isDelisted:true}]}],{tokens:[{index:0,name:'USDC'},{index:99,name:'HYPE'}],universe:[{name:'@107',tokens:[99,0]}]})
  assert.equal(m.length,3)
  assert.equal(m[1].kind,'hip')
  assert.equal(m[2].name,'HYPE/USDC')
  const spot=api.normalize({...fill(1),coin:'@107',dir:'Sell'})
  assert.equal(spot.action,'卖出')
})
