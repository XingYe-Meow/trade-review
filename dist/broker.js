'use strict'
// The ledger stores normalized executions. Closed trades can be rebuilt when earlier fills arrive.
const Broker=(()=>{
  const columns={
    date:'成交日期|交易日期|发生日期|业务日期|交割日期|清算日期|日期|成交时间日期|成交日期时间|成交日期及时间|成交时间|交易时间|datetime|date|tradedate',
    time:'成交时间|交易时间|发生时间|委托时间|业务时间|时间|成交时刻|time|tradetime',
    code:'证券代码|股票代码|证券代号|股份代码|产品代码|证券编号|证券代码市场|标的代码|代码|symbol|ticker|code',
    name:'证券名称|证券简称|股票名称|股票简称|股份名称|标的名称|名称|品种名称|name',
    side:'买卖方向|买卖标志|买卖类型|买卖性质|买卖标识|买卖类别|交易方向|操作|操作类型|业务名称|业务类型|业务摘要|业务标志|交易类别|成交类别|交易类型|委托方向|委托类别|交易方式|方向|买卖|摘要|证券操作|side|action',
    qty:'成交数量|成交股数|发生数量|交易数量|交割数量|证券数量|股份数量|股份变动|数量|股数|qty|quantity|volume',
    price:'成交价格|成交均价|成交单价|成交价|交易价格|买卖均价|交易均价|单价|价格|均价|price',
    amount:'成交金额|成交额|交易金额|成交总额|成交价值|amount',
    total:'费用合计|总费用|总手续费|手续费合计|税费合计|交易费用合计|合计费用|费用总额|费用|totalfee|fees',
    fee:'佣金|交易佣金|手续费|交易手续费|佣金手续费|手续费佣金|净佣金|commission|fee',
    tax:'印花税|交易印花税|印花税费|税费|stampduty|tax',
    transfer:'过户费|交易过户费|过户费用|transferfee',
    other:'其他费|其它费|其他费用|其它费用|杂费|其他杂费|otherfee',
    service:'规费|交易规费|监管费|证管费|证券管理费',
    charges:'经手费|交易经手费|交易费',
    settlement:'结算费|清算费|交收费',
    serial:'成交编号|成交序号|成交号码|成交流水号|成交合同号|成交单号|成交号|流水号|交割编号|tradeid|executionid',
    account:'资金账号|资金帐号|资金账户|证券账户|证券账号|证券帐号|股东代码|股东账号|股东帐号|客户号|账户|账号|account'
  }
  const clean=v=>String(v??'').trim().replace(/^['’]/,'').replace(/^="([^"]*)"$/,'$1').trim()
  const norm=v=>clean(v).toLowerCase().replace(/[（(【\[].*?[）)】\]]/g,'').replace(/[\s_\-/:：]/g,'')
  const moneyFields=['fee','tax','transfer','other','service','charges','settlement']
  function mapFields(headers){
    const h=headers.map(norm),fields={}
    for(const [key,aliases] of Object.entries(columns)){
      const found=aliases.split('|').map(a=>h.indexOf(a)).find(i=>i>=0)
      fields[key]=found??-1
    }
    return fields
  }
  function detect(rows){
    let best={score:-1,index:0}
    rows.slice(0,100).forEach((row,index)=>{
      const fields=mapFields(row)
      const score=Object.entries(fields).reduce((s,[k,i])=>s+(i<0?0:['date','code','side','qty','price'].includes(k)?4:1),0)
      if(score>best.score)best={score,index,fields}
    })
    return best
  }
  function decode(bytes){
    if(bytes[0]===255&&bytes[1]===254)return new TextDecoder('utf-16le').decode(bytes)
    if(bytes[0]===254&&bytes[1]===255)return new TextDecoder('utf-16be').decode(bytes)
    try{return new TextDecoder('utf-8',{fatal:true}).decode(bytes)}
    catch{return new TextDecoder('gb18030').decode(bytes)}
  }
  function csv(text,delimiter){
    const result=[]
    let line=[],cell='',quoted=false
    for(let i=0;i<text.length;i++){
      const c=text[i]
      if(c==='"'&&quoted&&text[i+1]==='"'){cell+='"';i++}
      else if(c==='"'&&(quoted||!cell))quoted=!quoted
      else if(!quoted&&c===delimiter){line.push(cell);cell=''}
      else if(!quoted&&(c==='\r'||c==='\n')){
        line.push(cell);result.push(line);line=[];cell=''
        if(c==='\r'&&text[i+1]==='\n')i++
      }else cell+=c
    }
    if(quoted)throw Error('CSV 中有未闭合的双引号，请检查文件。')
    if(cell||line.length)result.push([...line,cell])
    return result
  }
  function parseFile(buf){
    const bytes=new Uint8Array(buf)
    if(!bytes.length)throw Error('文件为空。')
    const binary=bytes[0]===0x50&&bytes[1]===0x4b||bytes[0]===0xd0&&bytes[1]===0xcf||bytes[0]===9&&bytes[1]===8
    const text=binary?'':decode(bytes)
    if(!binary&&!/<(?:html|table|Workbook)\b/i.test(text.slice(0,4000))){
      const delimiters=[',','\t',';','|']
      const top=text.split(/\r\n|\n|\r/,100)
      const score=d=>Math.max(...top.map(l=>l.replace(/"[^"]*"/g,'').split(d).length))
      const delim=delimiters.sort((a,b)=>score(b)-score(a))[0]
      return [{name:'交割单',rows:csv(text,delim)}]
    }
    const book=XLSX.read(binary?bytes:text,{type:binary?'array':'string',dense:true,cellFormula:false,cellHTML:false,cellNF:false,cellText:false,raw:true,codepage:936})
    const sheets=[]
    for(const name of book.SheetNames){
      const sheet=book.Sheets[name]
      if(!sheet?.['!ref'])continue
      const range=XLSX.utils.decode_range(sheet['!ref'])
      if(range.e.r>150000||range.e.c>500)throw Error('工作表范围过大，请只保留成交明细区域。')
      const rows=XLSX.utils.sheet_to_json(sheet,{header:1,raw:true,blankrows:true,range:0})
      sheets.push({name,rows,epoch:book.Workbook?.WBProps?.date1904})

    }
    return sheets
  }
  function numeric(input){
    const value=clean(input).replace(/[,，￥¥$元\s]/g,'').replace(/^\((.+)\)$/,'-$1').replace(/−/g,'-')
    if(!value||/^(-+|无|N\/A)$/i.test(value))return 0
    const n=Number(value)
    if(!Number.isFinite(n)||Math.abs(n)>1e12)throw Error('数字格式异常')
    return n
  }
  function datePart(raw,epoch){
    const s=clean(raw),m=s.match(/^(\d{4})[-/.年]?(\d{1,2})[-/.月]?(\d{1,2})日?(?:[ T]?(\d.*))?$/)
    if(m){
      const date=m[1]+'-'+pad(m[2])+'-'+pad(m[3])
      if(isDate(date))return [date,m[4]||'']
    }
    if(+s>10000&&+s<80000){
      const d=XLSX.SSF.parse_date_code(+s,{date1904:!!epoch})
      if(d)return [[d.y,pad(d.m),pad(d.d)].join('-'),+s%1?[d.H,d.M,d.S].map(pad).join(':'):'']
    }
    throw Error('日期无法识别')
  }
  function timePart(raw){
    const s=clean(raw)
    if(!s||s==='--')return ''
    if(+s>0&&+s<1||(+s>10000&&+s<80000&&s.includes('.'))){
      const seconds=Math.round((+s%1)*86400)%86400
      return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(':')
    }
    const t=s.replace(/^.*[ T](?=\d\d?:)/,'').replace(/[.]\d+$/,'')
    const m=t.includes(':')?t.match(/^(\d{1,2}):(\d\d)(?::(\d\d))?$/):t.padStart(6,'0').match(/^(\d\d)(\d\d)(\d\d)$/)
    if(!m||+m[1]>23||+m[2]>59||+m[3]>59)throw Error('时间无法识别')
    return [pad(m[1]),m[2],m[3]||'00'].join(':')
  }
  function direction(raw){
    const s=clean(raw).toUpperCase().replace(/\s/g,'')
    if(/撤|废|配股|申购|赎回|回购|融券|卖券还款|利息|红利|股息|转入|转出|冲正|冲销|担保品划|开仓|平仓|做空|到期/.test(s))return ''
    if(/^(B|BUY|买|买进|证券买|股票买)$/.test(s)||s.includes('买入'))return 'B'
    if(/^(S|SELL|卖|证券卖|股票卖)$/.test(s)||s.includes('卖出'))return 'S'
    return ''
  }
  function parseRows(sheet,index,fields,reverse,alias=''){
    const entries=[],issues=[]
    const rows=sheet.rows
    for(let i=index+1;i<rows.length;i++){
      const row=rows[i]
      if(!row||!row.some(v=>clean(v)))continue
      const get=k=>clean(row[fields[k]])
      try{
        const side=direction(get('side'))
        if(!side)throw Error('非普通买卖或方向不明')
        const [date,clock]=datePart(get('date'),sheet.epoch)
        const time=timePart(fields.time===fields.date?clock:get('time')||clock)
        if(date>today())throw Error('成交日期晚于今天')
        let code=get('code').toUpperCase().replace(/\s/g,'').replace(/^(SH|SZ|BJ)[.]?(\d{6})$/,'$2').replace(/^(\d{6})[.](SH|SZ|BJ)$/,'$1')
        if(!code||code.length>40||/^(--|0+)$/.test(code))throw Error('证券代码无效')
        if(/^\d{1,5}$/.test(code))code=code.padStart(6,'0')
        const qty=Math.abs(numeric(get('qty')))
        const price=numeric(get('price'))||(qty?Math.abs(numeric(get('amount')))/qty:0)
        if(!qty||!(price>0)||price>1e12||qty<1e-8||Number(qty.toFixed(8))!==qty)throw Error('成交数量或价格无效')
        const fee=fields.total>=0&&get('total')!==''&&!/^(-+|无|N\/A)$/i.test(get('total'))?Math.abs(numeric(get('total'))):moneyFields.reduce((s,k)=>s+Math.abs(numeric(get(k))),0)
        const fill={date,time,code,name:get('name')||code,side,qty,price,fee:round(fee),account:get('account')||alias,serial:get('serial').replace(/^(-+|0+)$/,'')}
        entries.push({fill,line:i+1})
      }catch(e){issues.push({line:i+1,reason:e.message})}
    }
    if(reverse)entries.reverse()
    return {entries,issues}
  }
  const tuple=(...x)=>JSON.stringify(x)
  const idKey=f=>tuple(f.account,f.code,f.date,f.side,f.serial)
  const economic=f=>tuple(f.account,f.code,f.date,f.dir||f.side,f.ms||f.time,f.qty,f.price,f.fee)
  function merge(previous,parsed,batch){
    const counts=new Map(),ids=new Map(),unnumbered=new Map()
    for(const f of previous){
      counts.set(economic(f),(counts.get(economic(f))||0)+1)
      if(f.serial)ids.set(idKey(f),f)
      else unnumbered.set(economic(f),(unnumbered.get(economic(f))||0)+1)
    }
    const skipped=[...parsed.issues],fresh=[]
    let repeats=0,conflict=false
    for(const {fill:f,line} of parsed.entries){
      const fingerprint=economic(f),k=idKey(f),same=ids.get(k)
      if(f.serial&&same){
        if(economic(same)!==fingerprint){skipped.push({line,reason:'同一成交编号对应不同数据，请核对'});conflict=true}
        else repeats++
        counts.set(fingerprint,Math.max(0,(counts.get(fingerprint)||0)-1))
        continue
      }
      if(counts.get(fingerprint)>0&&(!f.serial||unnumbered.get(fingerprint)>0)){
        if(unnumbered.get(fingerprint)>0)unnumbered.set(fingerprint,unnumbered.get(fingerprint)-1)
        counts.set(fingerprint,counts.get(fingerprint)-1);repeats++;continue
      }
      if(f.serial)ids.set(k,f)
      fresh.push({...f,batch,id:batch+'_'+line})
    }
    return {fresh,skipped,repeats,conflict}
  }
  function match(fills,trades=[]){
    if(fills[0]?.dir)return HL.match(fills,trades)
    const previous=new Map(trades.map(t=>[t.id,t])),lots=new Map(),closed=[],unmatched=[]
    const sorted=[...fills].sort((a,b)=>a.date.localeCompare(b.date)||a.time.localeCompare(b.time))
    // Round cumulative allocations, so the portions always add up to the fee on the fill.
    function consume(lot,qty){
      const used=lot.used
      lot.used=Number((lot.used+qty).toFixed(8))
      const cents=Math.round(lot.f.fee*100)
      return Math.round(cents*lot.used/lot.f.qty)-Math.round(cents*used/lot.f.qty)
    }
    const remaining=lot=>Number((lot.f.qty-lot.used).toFixed(8))
    for(const f of sorted){
      const key=tuple(f.account,f.code)
      if(!lots.has(key))lots.set(key,{queue:[],head:0})
      const book=lots.get(key),lot={f,used:0}
      if(f.side==='B'){book.queue.push(lot);continue}
      while(remaining(lot)>0&&book.head<book.queue.length){
        const buy=book.queue[book.head],b=buy.f
        const qty=Math.min(remaining(lot),remaining(buy))
        const fee=(consume(buy,qty)+consume(lot,qty))/100
        const id='fifo-'+b.id+'-'+f.id,old=previous.get(id)
        closed.push({id,date:f.date,opened:b.date,name:f.name===f.code?b.name:f.name,code:f.code,
          entry:b.price,exit:f.price,qty,fee,side:'long',strategy:old?.strategy||'',memo:old?.memo||''})
        if(!remaining(buy))book.head++
      }
      if(remaining(lot)>0)unmatched.push({...f,qty:remaining(lot)})
    }
    const open=[]
    for(const book of lots.values())for(const lot of book.queue.slice(book.head))open.push({...lot.f,qty:remaining(lot)})
    return {closed:closed.reverse(),open,unmatched}
  }
  const imported=t=>t.id.startsWith('fifo-')
  function valid(fills){
    if(!Array.isArray(fills)||fills.some(f=>!f||!isDate(f.date)||!['B','S'].includes(f.side)||
      !['code','name','time','account','serial','batch','id'].every(k=>typeof f[k]==='string')||
      !f.code||!f.name||!/^[a-f0-9]{16}$/.test(f.batch)||!f.id.startsWith(f.batch+'_')||!/^\w+$/.test(f.id)||
      ![f.qty,f.price,f.fee].every(n=>Number.isFinite(n)&&n<=1e12)||f.qty<1e-8||f.price<=0||(!f.dir&&f.fee<0)||(f.dir&&(!['OL','OS','CL','CS','LS','SL'].includes(f.dir)||!Number.isSafeInteger(f.ms)||f.ms<1e12||f.ms>1e13||!HL.valid(f.code)))))return false
    return new Set(fills.map(f=>f.id)).size===fills.length
  }
  return {columns,moneyFields,parseFile,detect,mapFields,parseRows,merge,match,imported,valid}
})()
