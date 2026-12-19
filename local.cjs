// Local, read-only static site. No network dependencies, uploads or telemetry.
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const {spawn} = require('node:child_process')
const root = path.join(__dirname,'dist')
const types = {'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.txt':'text/plain'}
const url = 'http://127.0.0.1:5137/'
const open = () => {
  if(process.argv.includes('--open')) spawn('explorer.exe',[url],{stdio:'ignore',windowsHide:true,detached:true}).unref()
}
const server = http.createServer((req,res)=>{
  res.setHeader('X-Trade-Journal','local')
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  const uri=req.url.split('?')[0]
  const filename=uri==='/'?'index.html':uri.slice(1)
  const type=types[path.extname(filename)]
  if(!['127.0.0.1:5137','localhost:5137'].includes(req.headers.host)||
     !['GET','HEAD'].includes(req.method)||!type||!/^(vendor\/)?[\w.-]+$/.test(filename)){
    res.writeHead(404);res.end();return
  }
  fs.readFile(path.join(root,filename),(err,body)=>{
    if(err){res.writeHead(404);res.end();return}
    res.writeHead(200,{'Content-Type':type+'; charset=utf-8'})
    res.end(body)
  })
})
server.on('error',async err=>{
  if(err.code==='EADDRINUSE'){
    const check=await fetch(url).catch(()=>null)
    if(check?.headers.get('x-trade-journal')==='local'){open();return}
  }
  console.error(err.message)
  process.exitCode=1
})
server.listen(5137,'127.0.0.1',()=>{console.log('Trade Journal  '+url);open()})
