// The owner's page: opened from a private link, no app and no login.
import QRCode from 'qrcode';
import type { Q } from './db.ts';
import { demoToken } from './seed.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const CSS = `*{box-sizing:border-box;margin:0}body{font:400 16px/24px 'Inter Tight',Inter,system-ui,sans-serif;color:#0B0F19;background:#fff}
main{max-width:480px;margin:0 auto;padding:24px 16px 32px}h1{font-weight:300;font-size:30px;line-height:36px;letter-spacing:-.02em;margin:16px 0 8px}
h2{font-weight:500;font-size:18px;border-top:1px solid #0B0F19;padding-top:16px;margin-top:24px}.m{color:#5B6474;font-size:14px;line-height:20px}
.r{padding:16px 0;border-bottom:1px solid #E3E7EE}label{display:block;font-weight:500;font-size:14px;margin:24px 0 8px}
input,textarea{width:100%;min-height:52px;padding:12px 16px;font:inherit;border:1px solid #C3CAD6;border-radius:6px}input:focus,textarea:focus{outline:2px solid #2347FF;outline-offset:-1px}
button{width:100%;min-height:52px;font:500 16px/22px inherit;font-family:inherit;border:0;cursor:pointer;margin-top:16px}.p{background:#2347FF;color:#fff;clip-path:polygon(0 0,100% 0,100% calc(100% - 15px),calc(100% - 12px) 100%,0 100%)}
.t{background:none;color:#2347FF}button:disabled{background:#E3E7EE;color:#5B6474}.e{color:#BD271B;font-size:14px;margin-top:12px}[hidden]{display:none}`;

export const ownerPage = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer"><title>Confirm today's visit</title><style>${CSS}</style></head><body><main id="app"><p class="m">Loading…</p></main>
<script>
const app=document.getElementById('app'),token=location.pathname.split('/').pop(),api='/api/v1/public/ack/'+token;
const key=(crypto.randomUUID?crypto.randomUUID():String(Math.random()).slice(2)+Date.now());
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const say=(h,p)=>app.replaceChildren(el('h1','',h),el('p','m',p));
const day=d=>new Date(d+'T00:00:00Z').toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
(async()=>{try{
 const r=await fetch(api),d=await r.json();
 if(!r.ok)return say(r.status===410?'This link has expired':'This link does not work',d.error.message);
 if(d.status!=='pending')return say('Thank you','Your answer is saved. You can close this page.');
 const first=d.bdm_name.split(' ')[0],f=document.createDocumentFragment();
 f.append(el('p','m','Private link, no login'),el('h1','',first+' visited your shop'),el('p','m',d.outlet_name+', '+day(d.visit_date)),el('h2','','What you agreed'));
 const rows=[['distributor_commitments',first+' will do'],['retailer_intents','You said'],['next_steps','Next step'],['issues','Problem noted']];
 for(const[k,l]of rows)for(const t of d.summary[k]){const x=el('div','r');x.append(el('p','m',l),el('p','',t));f.append(x)}
 const lab=el('label','','Your name (optional)');lab.htmlFor='n';const name=el('input');name.id='n';name.maxLength=80;name.autocomplete='name';
 const box=el('div');box.hidden=true;const cl=el('label','','What is wrong?');cl.htmlFor='c';const com=el('textarea');com.id='c';com.maxLength=500;com.rows=3;box.append(cl,com);
 const err=el('p','e');err.setAttribute('role','alert');const yes=el('button','p','Yes, this is right'),no=el('button','t','Something is wrong');
 const send=async decision=>{yes.disabled=no.disabled=true;err.textContent='';try{
  const r=await fetch(api,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({decision,responder_name:name.value.trim()||null,comment:decision==='dispute'?com.value.trim():null})});
  const d=await r.json();if(r.ok)return say('Thank you',decision==='dispute'?'Your comment is saved with the visit.':'Your confirmation is saved. You can close this page.');
  if(r.status===410)return say('This link was already used',d.error.message);err.textContent=d.error.message}catch{err.textContent='No connection. Try again.'}yes.disabled=no.disabled=false};
 yes.onclick=()=>{if(box.hidden)return send('acknowledge');if(!com.value.trim()){err.textContent='Write what is wrong first.';return com.focus()}send('dispute')};
 no.onclick=()=>{box.hidden=!box.hidden;yes.textContent=box.hidden?'Yes, this is right':'Send';no.textContent=box.hidden?'Something is wrong':'Go back';err.textContent='';if(!box.hidden)com.focus()};
 f.append(lab,name,box,err,yes,no,el('p','m','This page shows only what was agreed. It never shows your billing or dues.'));app.replaceChildren(f);
}catch{say('No connection','Check your internet and open the link again.')}})();
</script></body></html>`;

export async function stickerSheet(q: Q) {
  const outlets = await q.query(`SELECT code, name, town FROM outlets WHERE status <> 'closed' ORDER BY code`);
  const cards = await Promise.all(outlets.map(async (o) =>
    `<figure>${await QRCode.toString(`fieldiq://o/${demoToken(o.code)}`, { type: 'svg', margin: 1 })}<figcaption><b>${esc(o.name)}</b><br>FieldIQ ${esc(o.code)}, ${esc(o.town)}</figcaption></figure>`));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>FieldIQ sample stickers</title>
<style>${CSS}main{max-width:1000px}div.g{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:24px;margin-top:24px}figure{border:1px solid #E3E7EE;padding:16px;break-inside:avoid}</style></head>
<body><main><h1>Sample counter stickers</h1><p class="m">Scan these with the app to check in. They work only with the sample data.</p><div class="g">${cards.join('')}</div></main></body></html>`;
}
