// Run with node --test broker.test.cjs. All rows here are synthetic.
const fs=require('node:fs')
const vm=require('node:vm')
const test=require('node:test')
const assert=require('node:assert/strict')
const XLSX=require('./dist/vendor/xlsx.full.min.js')
const api=vm.runInNewContext(['data','hl','broker'].map(f=>fs.readFileSync(__dirname+'/dist/'+f+'.js','utf8')).join('\n')+'\n;({Broker,HL,metrics,validateAccount})',{TextDecoder,XLSX})
const {Broker:B,metrics,validateAccount}=api
const headers=['成交日期','成交时间','证券代码','买卖方向','成交数量','成交价格','佣金','印花税','成交编号','资金账号']
function parse(raw,prev=[],batch='1234567890abcdef',alias=''){
  const sheet=B.parseFile(raw)[0]
  const {index,fields}=B.detect(sheet.rows)
  const parsed=B.parseRows(sheet,index,fields,false,alias)
  return B.merge(prev,parsed,batch)
}
const csv=rows=>Buffer.from([headers,...rows].map(r=>r.join(',')).join('\n'))
const one=[20250102,93100,1,'证券买入',100,10,5.01,0,'001','A']
const two=[20250103,101000,1,'买入',100,14,5.02,0,'002','A']
const sell=[20250104,143000,1,'证券卖出',-150,15,5.02,1.1,'003','A']
test('Excel dates, CSV quotes and Excel text codes',()=>{
  const {fresh}=parse(Buffer.from('表头\n日期,证券代码,证券名称,成交数量,成交价,买卖标志\n45659,="000001","股票,示例","1,000",10,买入'))
  assert.equal(fresh[0].date,'2025-01-02')
  assert.equal(fresh[0].qty,1000)
  assert.equal(fresh[0].code,'000001')
  assert.equal(fresh[0].name,'股票,示例')
})
for(const bookType of ['xlsx','xls']){
  test(bookType+' 逆序交易及部分平仓',()=>{
    const wb=XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['明细'],headers,sell,two,one]),'成交')
    const {fresh}=parse(XLSX.write(wb,{bookType,type:'buffer'}))
    const {closed,open}=B.match(fresh)
    assert.equal(closed.length,2)
    assert.equal(metrics(closed).net,536.36)
    assert.equal(open[0].qty,50)
    assert.equal(open[0].price,14)
    assert.ok(validateAccount({trades:closed,notes:[],fills:fresh}))
  })
}
test('Earlier history can resolve unmatched sells without crossing accounts',()=>{
  const other=[...one];other[9]='B'
  const {fresh}=parse(csv([sell,other]))
  assert.equal(B.match(fresh).unmatched[0].qty,150)
  const backfill=parse(csv([one,two]),fresh,'aaaaaaaaaaaaaaaa')
  const result=B.match([...fresh,...backfill.fresh])
  assert.equal(metrics(result.closed).net,536.36)
  assert.equal(result.open.length,2)
  assert.equal(result.unmatched.length,0)
})
test('Duplicates retain identical split fills within a file, conflicts are reported',()=>{
  const row=[...one];row[8]=''
  const raw=csv([row,row,sell])
  const {fresh}=parse(raw)
  assert.equal(fresh.length,3)
  assert.equal(parse(raw,fresh).repeats,3)
  assert.equal(parse(csv([[...sell.slice(0,5),21,...sell.slice(6)]]),fresh).conflict,true)
})
test('Fees reconcile to the cent over many partial closes',()=>{
  const buy=[...one];buy[4]=7
  const sales=Array.from({length:7},(_,i)=>[20250104,100000+i,1,'卖出',1,10,0,0,i+1,'A'])
  const {closed,open}=B.match(parse(csv([buy,...sales])).fresh)
  assert.equal(open.length,0)
  assert.equal(metrics(closed).net,-5.01)
})
test('Total fee overrides components, amount supplies price, unsupported rows excluded',()=>{
  const result=parse(Buffer.from('成交日期\t证券代码\t成交金额\t成交数量\t操作\t费用合计\t佣金\n2025/1/1\t000001\t2000\t100\t买入\t6\t5\n20250103\t000001\t1\t0\t红利入账\t0\t0'))
  assert.equal(result.skipped.length,1)
  assert.equal(result.fresh[0].price,20)
  assert.equal(result.fresh[0].fee,6)
})
const {HL}=api
function perp(rows){
  const header=['time','coin','dir','px','sz','ntl','fee','feeToken','closedPnl','tid']
  const parsed=HL.parse({rows:[header,...rows]},0,HL.detect(header),'test',false,false,false)
  assert.equal(parsed.issues.length,0)
  return B.merge([],parsed,'abcde12345678901').fresh
}
test('Hyperliquid timestamps respect explicit UTC offsets and US date layout',()=>{
  const ms=Date.parse('2025-12-17T02:03:04.050Z')
  assert.equal(HL.stamp('12/17/2025, 10:03:04.050 +0800'),ms)
  assert.equal(HL.stamp('2025-12-17T02:03:04.050Z'),ms)
  assert.equal(HL.stamp('17/12/2025 02:03:04.050',true,true),ms)
  assert.equal(HL.stamp(ms),ms)
})
test('Hyperliquid closes a short and flips the remainder into a long with proportional fees',()=>{
  const fills=perp([
    ['2025-12-17 10:01:00','ETH','Open Short',2000,2,4000,.05,'USDC',0,1],
    ['2025-12-17 10:01:10','ETH','Short > Long',1900,3,5700,.09,'USDC',0,2],
    ['2025-12-17 10:01:21','ETH','Close Long',1910,1,1910,.03,'USDC',0,3]
  ])
  const result=B.match(fills)
  assert.equal(result.closed.length,2)
  assert.equal(result.closed[0].side,'long')
  assert.equal(result.closed[1].side,'short')
  assert.equal(result.closed[1].exitMs-result.closed[1].entryMs,10000)
  assert.equal(metrics(result.closed).net,209.83)
  assert.ok(validateAccount({trades:result.closed,notes:[],fills}))
  assert.equal(result.open.length,0)
})
test('Long and short lots remain separate, maker rebates survive, and partial entries reconcile',()=>{
  const fills=perp([
    [1734500180000,'BTC','Open Short',100000,.02,2000,-.000123,'USDC'],
    [1734500190000,'BTC','Close Short',99900,.01,999,.003,'USDC'],
    [1734500200000,'BTC','Close Long',99000,.01,990,.005,'USDC']
  ])
  const result=B.match(fills)
  assert.equal(result.open[0].qty,.01)
  assert.equal(result.unmatched.length,1)
  assert.equal(result.closed.length,1)
  assert.equal(result.closed[0].fee,.0029385)
  assert.equal(result.closed[0].entryMs,1734500180000)
  assert.ok(validateAccount({trades:result.closed,notes:[],fills}))
})
