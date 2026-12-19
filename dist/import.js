'use strict'
const Imports=(()=>{
  let draft=null,renderTable=null,library
  const loadExcel=()=>{
    if(globalThis.XLSX)return Promise.resolve()
    if(!library)library=new Promise((resolve,reject)=>{
      const script=document.createElement('script')
      script.src='vendor/xlsx.full.min.js'
      script.onload=resolve
      script.onerror=()=>{library=null;reject(Error('无法读取本地 Excel 组件，请检查网站文件。'))}
      document.head.append(script)
    })
    return library
  }
  let hl=false
  const target=()=>hl?'hl':'mine'
  const current=()=>state[target()].fills||[]
  const batchId=()=>crypto.randomUUID().replaceAll('-','').slice(0,16)
  const action=(id,label,cls='',attrs='')=>`<button type="button" data-import="${id}" class="${cls}" ${attrs}>${label}</button>`
  const textDate=f=>esc(f.date)+' '+esc(f.time)
  const shortAccount=f=>f.account?'尾号 '+esc(f.account.slice(-4)):'默认'
  const modeTitle=()=>hl?'导入成交<small>Hyperliquid 永续</small>':'导入交割单<small>我的账户</small>'
  const info='按资金账号和证券代码先进先出匹配。分批买卖按数量分摊双方费用，每次匹配生成一笔已平仓交易。'
  const hlInfo='按账户和合约分别匹配多空成交，采用先进先出法，按数量分摊手续费。盈亏由成交价差扣费计算，不含资金费。'
  function start(isHL=state.active==='hl'){
    hl=isHL
    draft=null
    dialog(modeTitle(),`
      <div class="import-start">
        <button class="dropzone" data-import="pick" type="button">
          <span>${icon('Upload',25)}</span><strong>点击选择或拖入${hl?'Hyperliquid 成交历史':'券商交割单'}</strong>
          <span class="hint">Excel（.xlsx、.xls）和 CSV · 支持 UTF-8、GBK</span>
        </button>
        <input hidden type="file" id="statement" accept=".csv,.xls,.xlsx,.tsv,.txt">
        <p class="err" id="readError" hidden></p>
        <div class="row"><b>${hl?'Trade History':'普通证券买卖'}</b>${action('template',icon('Download',15)+'下载 CSV 模板','link push')}</div>
        ${hl?'<p>选择 Hyperliquid 的 Trade History 导出文件，需包含 time、coin、dir、px 和 sz 列。请核对导出时区，多个钱包请分配不同的账户别名。</p><p>'+hlInfo+'</p>':`<p>需要成交日期、证券代码、买卖方向、数量和价格，建议保留成交时间、成交编号及各项费用。</p>
        <p>${info}请按单一币种导入，衍生品、融券和分红送转暂不处理。</p>`}
        <div class="private">${icon('HardDrive',17)}<span>文件仅在本机读取。确认后存入「${accountNames[target()]}」，与示例数据分开。</span></div>
        ${current().length?action('history','查看已导入的 '+current().length+' 条成交','link'):''}
      </div>`,true)
    const zone=$('.dropzone'),input=$('#statement')
    input.onchange=()=>read(input.files[0])
    zone.ondragover=e=>{e.preventDefault();zone.classList.add('over')}
    zone.ondragleave=()=>zone.classList.remove('over')
    zone.ondrop=e=>{e.preventDefault();zone.classList.remove('over');read(e.dataTransfer.files[0])}
    const read=async file=>{
      if(!file)return
      const error=$('#readError')
      input.value='';error.hidden=true
      zone.disabled=true;zone.querySelector('strong').textContent='正在解析成交明细…'
      try{
        if(file.size>25*1024*1024)throw Error('文件超过 25 MB，请按日期分开导入。')
        if(!/\.(xlsx?|csv|tsv|txt)$/i.test(file.name))throw Error('请选择 Excel 或 CSV 文件。')
        const [buf]=await Promise.all([file.arrayBuffer(),loadExcel()])
        if(!zone.isConnected||!modal.open)return
        const sheets=Broker.parseFile(buf).filter(s=>s.rows.length)
        if(!sheets.length)throw Error('工作簿没有可读取的内容。')
        const scores=sheets.map(s=>s.rows.slice(0,100).some(HL.detect)?100:Broker.detect(s.rows).score)
        draft={sheets,sheet:scores.indexOf(Math.max(...scores)),filename:file.name,batch:batchId(),reverse:false,alias:''}
        configure()
      }catch(e){
        error.textContent=/[\u4e00-\u9fa5]/.test(e.message)?e.message:'文件无法解析，请解除工作簿密码，或另存为 Excel / CSV 后重试。'
        error.hidden=false;zone.disabled=false;zone.querySelector('strong').textContent='重新选择交割单'
      }
    }
  }
  function configure(index){
    const sheet=draft.sheets[draft.sheet],guess=Broker.detect(sheet.rows)
    const hlIndex=sheet.rows.slice(0,100).findIndex(HL.detect)
    draft.index=index??(hlIndex>=0?hlIndex:guess.index)
    draft.fields=Broker.mapFields(sheet.rows[draft.index]||[])
    const header=sheet.rows[draft.index]||[]
    draft.hlFields=HL.detect(header)
    hl=!!draft.hlFields
    const options=Array.from(header,(v,i)=>'<option value="'+i+'">'+(i+1)+' · '+esc(String(v??'').slice(0,45))+'</option>').join('')
    const maps=Object.entries(Broker.columns).map(([k,v])=>`<label>${v.split('|')[0]}${['date','code','qty','side'].includes(k)?' *':''}<select data-field="${k}"><option value="-1">未指定</option>${options}</select></label>`).join('')
    dialog(modeTitle(),`
      <div class="filebar">${icon('FileText',20)}<b>${esc(draft.filename)}</b>${action('new','重新选择','link push')}</div>
      <div class="mapbar">
        <label>工作表<select id="sheetIndex">${draft.sheets.map((s,i)=>`<option value="${i}" ${i===draft.sheet?'selected':''}>${esc(s.name)}</option>`).join('')}</select></label>
        <label>表头行<input id="headRow" type="number" min="1" max="${sheet.rows.length}" value="${draft.index+1}"></label>
        <label>同一时间或缺少时间<select id="reverse"><option>按原行序</option><option ${draft.reverse?'selected':''}>按逆序</option></select></label>
        <label>缺少账号时使用<input id="alias" maxlength="30" placeholder="默认账户" value="${esc(draft.alias)}"></label>
      </div>
      ${hl?`<div class="hl-options">
        <label>无时区的时间<select id="timezone"><option>当前设备时区</option><option>UTC</option></select></label>
        <label>日期格式<select id="dateStyle"><option>年在前或月/日/年</option><option>日/月/年</option></select></label>
        <p class="hint">盈亏按 FIFO 扣费，不含资金费。请核对时间与多空方向。</p>
      </div>`:`<details id="mapping"><summary>核对列名与费用</summary><p>成交价和成交金额至少指定一项。费用合计优先，其他费用列仅在合计空缺时相加。请检查佣金是否已包含规费，避免重复计算。</p>
        <div class="fields">${maps}</div></details>`}
      <section id="importPreview"></section>
      <div class="footer">${btn('close','取消','btn')}${action('save','确认导入','btn primary','disabled')}</div>`,true)
    modal.classList.add('statement')
    for(const el of modal.querySelectorAll('[data-field]')){
      el.value=draft.fields[el.dataset.field]
      el.onchange=()=>{draft.fields[el.dataset.field]=Number(el.value);preview()}
    }
    if(hl){
      $('#timezone').onchange=preview;$('#dateStyle').onchange=preview
      $('#timezone').selectedIndex=/utc/i.test(header[draft.hlFields.time])?1:0
    }
    $('#alias').oninput=e=>{draft.alias=e.target.value.trim();preview()}
    $('#sheetIndex').onchange=e=>{draft.sheet=Number(e.target.value);configure()}
    $('#headRow').onchange=e=>{if(e.target.value&&e.target.validity.valid)configure(+e.target.value-1)}
    $('#reverse').onchange=e=>{draft.reverse=!!e.target.selectedIndex;preview()}
    preview()
  }
  function prepare(fills){
    const old=state[target()].trades,existing=old.filter(Broker.imported),manual=old.filter(t=>!Broker.imported(t))
    const result=Broker.match(fills,existing),next=new Map(result.closed.map(t=>[t.id,t]))
    const oldMap=new Map(existing.map(t=>[t.id,t]))
    const changed=result.closed.filter(t=>!oldMap.has(t.id)||oldMap.get(t.id).qty!==t.qty||oldMap.get(t.id).fee!==t.fee)
    const removed=existing.filter(t=>!next.has(t.id))
    return {...result,changed,removed,delta:round(metrics(result.closed).net-metrics(existing).net),
      account:{...state[target()],fills,trades:[...result.closed,...manual]}}
  }
  function stats(data){
    return '<div class="import-stats">'+data.map(([k,v])=>'<div><span>'+k+'</span><strong>'+v+'</strong></div>').join('')+'</div>'
  }
  function preview(){
    const {sheets,sheet,index,fields,reverse,batch}=draft
    const area=$('#importPreview'),button=$('[data-import="save"]')
    button.disabled=true;draft.plan=null
    const missing=['date','code','qty','side'].filter(k=>fields[k]<0).map(k=>Broker.columns[k].split('|')[0])
    if(fields.price<0&&fields.amount<0)missing.push('成交价格或金额')
    const assigned=Object.entries(fields).filter(([k,v])=>v>=0&&!(k==='time'&&v===fields.date)).map(([,v])=>v)
    if(!hl&&(missing.length||new Set(assigned).size!==assigned.length)){
      $('#mapping').open=true
      area.innerHTML='<div class="warning">'+(missing.length?'请指定'+missing.join('、'):'同一列不能分配给多个字段，请检查映射。')+'</div>'
      return
    }
    const parsed=hl?HL.parse(sheets[sheet],index,draft.hlFields,draft.alias,reverse,$('#timezone').selectedIndex===1,$('#dateStyle').selectedIndex===1):Broker.parseRows(sheets[sheet],index,fields,reverse,draft.alias)
    const {fresh,repeats,skipped,conflict}=Broker.merge(current(),parsed,batch)
    const plan=prepare([...current(),...fresh])
    draft.plan=plan
    const hints=[]
    if(fresh.some(f=>!f.account)&&current().some(f=>f.account))hints.push('本次部分成交没有账号，将记入默认账户。跨文件匹配需保持账号一致。')
    if(hl?draft.hlFields.fee<0:fields.total<0&&!Broker.moneyFields.some(k=>fields[k]>=0))hints.push('未识别费用列，按 0 计算。')
    if(fresh.some(f=>!f.serial))hints.push('缺少成交编号时，按账号、代码、日期时间、方向、数量、价格和费用去重。')
    if(fresh.some(f=>!f.time))hints.push('缺少成交时间，请检查同日买卖行序。')
    if(plan.removed.length)hints.push('补录将重新匹配，替换 '+plan.removed.length+' 笔旧结果。其中 '+plan.removed.filter(t=>t.memo||t.strategy).length+' 笔含策略或备注，请先备份。')
    if(conflict)hints.push('成交编号冲突，请检查表头或源文件后重新导入。')
    if(plan.unmatched.length)hints.push('缺少对应开仓的成交暂不计盈亏，可补导更早的交割单。')
    area.innerHTML=stats([['新增成交',fresh.length+' 条'],['重复跳过',repeats+' 条'],['新增或更新平仓',plan.changed.length+' 笔'],['净盈亏变化',hl?HL.currency(plan.delta):money(plan.delta)]])+
      (hints.length?'<div class="warning">'+hints.join(' ')+'</div>':'')+
      '<div id="executionTable"></div><p class="hint">仅与已导入的交割单匹配。持仓和待补开仓显示导入后总数，手动记录不参与去重。</p>'
    tables([['平仓匹配',plan.changed,'closed'],['新增成交',fresh,'fills'],['持仓',plan.open,'fills'],['待补开仓',plan.unmatched,'fills'],['跳过行',skipped,'issues']])
    button.textContent=fresh.length?'确认导入 '+fresh.length+' 条':'没有新增成交'
    button.disabled=!fresh.length||conflict
  }
  function tables(tabs){
    const first=tabs.findIndex(t=>t[1].length)
    renderTable=(which,page=0)=>{
      const [,rows,kind]=tabs[which]
      const titles=kind==='issues'?['文件行号','原因']:kind==='closed'?['标的','入场时间','出场时间','数量','入场价','出场价','费用','净盈亏']:['成交时间','标的','方向','数量','成交价',kind==='fills'&&['持仓','待补开仓'].includes(tabs[which][0])?'原单费用':'费用','账号','成交编号']
      const limit=25,pages=Math.ceil(rows.length/limit)
      const body=rows.slice(page*limit,(page+1)*limit).map(f=>{
        const label=(f.entryMs?(f.side==='short'?'空 · ':'多 · '):'')+esc(f.name)+(f.name===f.code?'':' · '+esc(f.code))
        const cells=kind==='issues'?[f.line,esc(f.reason)]:kind==='closed'?[label,f.entryMs?HL.label(f.entryMs):esc(f.opened),f.exitMs?HL.label(f.exitMs):f.date,compact(f.qty),price(f.entry),price(f.exit),compact(f.fee),f.entryMs?HL.currency(pnl(f)):money(pnl(f))]:[textDate(f),label,f.dir?HL.direction(f):f.side==='B'?'买入':'卖出',compact(f.qty),price(f.price),compact(f.fee),shortAccount(f),esc(f.serial)||'—']
        return '<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>'
      }).join('')
      $('#executionTable').innerHTML=`<div class="import-tabs">${tabs.map(([k,rs],i)=>action('tab:'+i,k+' '+rs.length,which===i?'selected':'')).join('')}</div>
        ${body?`<div class="scroll"><table class="${kind}"><thead><tr>${titles.map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`:'<p class="nothing">暂无记录</p>'}
        ${pages>1?`<div class="footer">${action('tab:'+which+':'+(page-1),'上一页','link',page?'':'disabled')}${page+1} / ${pages}${action('tab:'+which+':'+(page+1),'下一页','link',page+1===pages?'disabled':'')}</div>`:''}`
    }
    renderTable(Math.max(0,first))
  }
  function commit(plan){
    const before=state
    const displayError=msg=>{
      let e=modal.querySelector('.save-error')
      if(!e){e=document.createElement('p');e.className='err save-error';modal.append(e)}
      e.textContent=msg;e.scrollIntoView({block:'nearest'})
    }
    if(!plan||!validateAccount(plan.account))return displayError('校验失败，本次没有写入数据。请检查日期、价格和数量。')
    state={...state,active:target(),[target()]:plan.account,...(hl?{wallet:null}:{})}
    if(!save()){
      state=before;displayError('未写入数据。请检查浏览器剩余存储空间，确认没有其他页面正在修改账户。');return
    }
    draft=null;modal.close();period='all';query='';filter='all';pageNo=1
    month=plan.closed[0]?.date.slice(0,7)||today().slice(0,7)
    if(page!=='trades')location.hash='trades'
    else render()
    if(hl)Kline.reset()
    showToast(accountName()+' 已更新 · 共 '+plan.closed.length+' 笔交割单平仓记录')
  }
  function summary(){
    if(!account().fills?.length)return ''
    const result=Broker.match(account().fills)
    return `<div class="card ledger-summary">${icon('Table2',20)}<strong>交割单</strong><span>${account().fills.length} 条成交 · ${result.open.length} 条持仓 · ${result.unmatched.length} 条待补开仓</span>${btn('ledger','查看明细','link push')}</div>`
  }
  function history(mine=state.active!=='demo',useHL=state.active==='hl'){
    hl=useHL
    const book=mine?state[target()]:state.demo
    const fills=book.fills||[],result=Broker.match(fills,book.trades)
    dialog('交割单明细<small>'+(mine?accountNames[target()]:'示例账户')+'</small>',stats([['累计成交',fills.length+' 条'],['已平仓',result.closed.length+' 笔'],['待补开仓',result.unmatched.length+' 条'],['已实现净盈亏',money(metrics(result.closed).net)]])+
      '<p class="hint">'+(hl?hlInfo:info)+' 持仓和待补开仓均显示剩余数量。</p><div id="executionTable"></div>'+
      '<div class="footer">'+(fills.length&&mine?action('undo','撤销最近一次导入','danger'):'')+btn('close','关闭','btn push')+action('new','继续导入','btn primary')+'</div>',true)
    modal.classList.add('statement')
    tables([['成交明细',[...fills].reverse(),'fills'],['已平仓',result.closed,'closed'],['持仓',result.open,'fills'],['待补开仓',result.unmatched,'fills']])
  }
  function undo(){
    const batch=current().at(-1)?.batch
    if(!batch)return
    const retained=current().filter(f=>f.batch!==batch)
    const plan=prepare(retained)
    confirmAction('撤销最近一次导入',`将移除 ${current().length-retained.length} 条成交，重新计算后保留 ${plan.closed.length} 笔交割单平仓记录。被移除的匹配记录及其备注将一同删除。手动交易和复盘笔记不受影响。`,'确认撤销',()=>commit(plan))
  }
  function annotate(t){
    dialog(Wallet.active()?'钱包成交':'交割单交易',`<form id="annotate" data-id="${t.id}">
      <h3>${esc(t.name)} · ${esc(t.code)}</h3>
      <div class="result">入场 ${t.entryMs?HL.label(t.entryMs):esc(t.opened)}<b>${price(t.entry)} × ${compact(t.qty)}</b></div>
      <div class="result">出场 ${t.exitMs?HL.label(t.exitMs):t.date}<b>${price(t.exit)} × ${compact(t.qty)}</b></div>
      <div class="result">费用 ${compact(t.fee)} · 净盈亏 ${money(pnl(t))}</div>
      ${field('交易策略','strategy',t.strategy,'text','maxlength="32"')}
      <label>交易备注<textarea name="memo" rows="3">${esc(t.memo)}</textarea></label>
      <p class="hint">${Wallet.active()?'成交数据来自钱包同步，策略和备注仅保存在当前浏览器。':'成交数据由交割单生成。需要修正时，可在交割单明细中撤销最近一次导入。'}</p>
      ${footer('保存')}</form>`)
  }
  document.addEventListener('click',e=>{
    const control=e.target.closest('[data-import]')
    if(!control)return
    const [k,i,p]=control.dataset.import.split(':')
    if(k==='pick')$('#statement').click()
    if(k==='new')start(hl)
    if(k==='history')history(true,hl)
    if(k==='undo')undo()
    if(k==='tab'){
      renderTable(+i,Number(p)||0)
      $('.import-tabs .selected')?.scrollIntoView({block:'nearest',inline:'nearest'})
    }
    if(k==='save'&&draft?.plan)commit(draft.plan)
    if(k==='template'&&hl)return download('Hyperliquid-Trades.csv','time,coin,dir,px,sz,ntl,fee,closedPnl\r\n2025-01-06 09:00:00,BTC,Open Long,96000,0.01,960,0.4,0\r\n2025-01-06 12:00:00,BTC,Close Long,97000,0.01,970,0.4,10\r\n','text/csv;charset=utf-8')
    if(k==='template')download('券商交割单模板.csv','\ufeff成交日期,成交时间,证券代码,证券名称,买卖方向,成交数量,成交价格,佣金,印花税,过户费,其他费,成交编号,资金账号\r\n2025-01-06,09:35:10,600000,示例股票,证券买入,200,10,5,0,0.02,0,10001,A\r\n2025-01-07,10:20:00,600000,示例股票,证券卖出,100,11,5,0.55,0.01,0,10002,A\r\n','text/csv;charset=utf-8')
  })
  document.querySelector('dialog').addEventListener('close',()=>{draft=null;renderTable=null})
  return {start,history,summary,annotate,loadExcel}
})()
