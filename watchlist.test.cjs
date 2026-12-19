const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const W=vm.runInNewContext(['hl','watchlist'].map(k=>fs.readFileSync(__dirname+'/dist/'+k+'.js','utf8')).join('\n')+'\n;Watchlist')
const rows=['SOL','BTC','ETH','kPEPE','HYPE','STX'].map(code=>({code,name:code,kind:'perp'})).concat([
  {code:'xyz:STX',name:'STX',kind:'hip',category:'stocks'},
  {code:'xyz:GOLD',name:'GOLD',kind:'hip',category:'commodities'},
  {code:'xyz:XYZ100',name:'XYZ100',kind:'hip',category:'indices'},
  {code:'xyz:JPY',name:'JPY',kind:'hip',category:'FX'},
  {code:'para:OTHERS',name:'OTHERS',kind:'hip',category:'crypto'},
  {code:'hyna:BTC',name:'BTC',kind:'hip',category:'crypto'},
  {code:'@107',name:'HYPE/USDC',kind:'spot'}
])
function codes(p,group){
  return Array.from(W.view(p,rows).filter(m=>m.group===group),m=>m.code)
}
test('Default crypto section has exactly three primary perpetuals without duplicate spot or HIP-3 symbols',()=>{
  const p=W.defaults()
  assert.deepEqual(codes(p,'crypto'),['BTC','ETH','HYPE'])
  assert.deepEqual(codes(p,'stocks'),['xyz:STX'])
  assert.deepEqual(codes(p,'fx'),['xyz:JPY'])
  assert.deepEqual(codes(p,'commodities'),['xyz:GOLD'])
  assert.deepEqual(codes(p,'indices'),['xyz:XYZ100'])
  assert.equal(W.view(p,rows).length,7)
})
test('Moving items keeps their identities and alias, deleting their section retains them',()=>{
  const p=W.defaults()
  p.groups.push({name:'复盘',color:W.colors[1],id:'review'})
  p.items.ETH={alias:'以太'}
  W.move(p,['ETH','xyz:STX'],'review',null,W.view(p,rows))
  assert.deepEqual(codes(p,'review'),['ETH','xyz:STX'])
  W.move(p,['xyz:STX'],'review','ETH',W.view(p,rows))
  assert.deepEqual(codes(p,'review'),['xyz:STX','ETH'])
  W.deleteGroup(p,'review')
  assert.deepEqual(codes(p,'other'),['xyz:STX','ETH'])
  assert.equal(W.item(p,'ETH').alias,'以太')
  assert(W.valid(p))
})
test('Visibility and explicit additions persist across directory refresh and offline fallback',()=>{
  const p=W.defaults()
  p.items.ETH={hidden:true}
  p.items.SOL={added:true,group:'other',alias:'手动添加'}
  const restored=JSON.parse(JSON.stringify(p))
  assert(W.valid(restored))
  for(const updated of [rows,[],[...rows].reverse()]){
    const list=W.view(restored,updated)
    assert(!list.some(m=>m.code==='ETH'))
    assert.equal(list.find(m=>m.code==='SOL').alias,'手动添加')
  }
})
test('Removing an automatic group assigns new arrivals to the ungrouped section',()=>{
  const p=W.defaults()
  W.deleteGroup(p,'stocks')
  assert.deepEqual(codes(p,'other'),['xyz:STX'])
  W.deleteGroup(p,'other')
  assert(W.valid(p))
})
