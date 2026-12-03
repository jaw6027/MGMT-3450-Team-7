import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const resources=new Map([
 ['/field-help.js',['field-help.js','text/javascript; charset=utf-8']],
 ['/field-guide.js',['field-guide.js','text/javascript; charset=utf-8']],
 ['/field-help.css',['field-help.css','text/css; charset=utf-8']]
]);
export function serveFieldHelp(req,res,pathname){
 const resource=resources.get(pathname);if(!resource)return false;
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405,{'Allow':'GET, HEAD'});res.end();return true;}
 res.writeHead(200,{'Content-Type':resource[1],'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff'});
 res.end(req.method==='HEAD'?undefined:readFileSync(fileURLToPath(new URL(resource[0],import.meta.url))));return true;
}
