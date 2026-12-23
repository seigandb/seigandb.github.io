'use strict';
const D=window.SEIGAN_DATA, C=D.cases, O=D.organizations, main=document.querySelector('#main');
const nav=[['my','★','マイ自治体'],['home','⌂','全国ホーム'],['search','⌕','全国検索'],['orgs','▤','地域・組織'],['topics','◇','政策分野'],['updates','↻','新着・更新'],['schedule','▦','審査予定'],['stats','▥','統計・比較'],['saved','☆','調査リスト'],['coverage','▧','収集状況'],['about','ⓘ','その他']];
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safe=u=>{try{const x=new URL(u);return x.protocol==='https:'?E(x.href):''}catch{return ''}};
const link=(u,t)=>safe(u)?'<a href="'+safe(u)+'" target="_blank" rel="noopener noreferrer">'+E(t)+'</a>':'未取得・未確認';
const params=()=>new URLSearchParams(location.hash.split('?')[1]||'');
const route=()=>location.hash.slice(1).split('?')[0]||'home';
const go=(r,p={})=>{location.hash=r+(Object.keys(p).length?'?'+new URLSearchParams(p):'')};
const sortCases=a=>[...a].sort((x,y)=>y.year-x.year||x.org.localeCompare(y.org,'ja')||y.number.localeCompare(x.number,'ja',{numeric:true}));
let saved=[];try{saved=JSON.parse(localStorage.getItem('seiganSaved')||'[]')}catch{}
const persist=()=>{try{localStorage.setItem('seiganSaved',JSON.stringify(saved))}catch{}};
let research=false, chosen='', detailTab='表示切替', listPosition=null, previousSearch='search', lastResults=[], limit=50;
const prefs=['北海道','青森県','岩手県','宮城県','秋田県','山形県','福島県','茨城県','栃木県','群馬県','埼玉県','千葉県','東京都','神奈川県','新潟県','富山県','石川県','福井県','山梨県','長野県','岐阜県','静岡県','愛知県','三重県','滋賀県','京都府','大阪府','兵庫県','奈良県','和歌山県','鳥取県','島根県','岡山県','広島県','山口県','徳島県','香川県','愛媛県','高知県','福岡県','佐賀県','長崎県','熊本県','大分県','宮崎県','鹿児島県','沖縄県'];
const ward='千代田 中央 港 新宿 文京 台東 墨田 江東 品川 目黒 大田 世田谷 渋谷 中野 杉並 豊島 北 荒川 板橋 練馬 足立 葛飾 江戸川'.split(' ').map(n=>n+'区');
const orgSort=(a,b)=>prefs.indexOf(a.pref)-prefs.indexOf(b.pref)||(a.name===a.pref?-1:b.name===b.pref?1:0)||(ward.includes(a.name)&&ward.includes(b.name)?ward.indexOf(a.name)-ward.indexOf(b.name):ward.includes(a.name)?-1:ward.includes(b.name)?1:a.name.localeCompare(b.name,'ja'));
const unique=a=>[...new Set(a.filter(Boolean))];
const opts=(a,v)=>a.map(x=>'<option value="'+E(x)+'" '+(x===v?'selected':'')+'>'+E(x)+'</option>').join('');
const panel=(t,body)=>'<section class="panel"><h2>'+E(t)+'</h2>'+body+'</section>';
const notice=t=>'<p class="notice">'+E(t)+'</p>';
const header=(t,sub='')=>'<div class="muted">ホーム › '+E(t)+'</div><h1>'+E(t)+'</h1>'+(sub?'<p class="muted">'+E(sub)+'</p>':'');
const caseURL=c=>'#case?id='+encodeURIComponent(c.id);
function toggleSave(id){saved=saved.includes(id)?saved.filter(x=>x!==id):[...saved,id];persist();render()}
function resultClass(v){v=String(v||'');return /不採択|否決/.test(v)?'negative':/継続|審議未了|審査中/.test(v)?'pending':/採択|可決/.test(v)?'positive':'neutral'}
const resultTag=c=>'<span class="result-chip '+resultClass(c.result)+'">'+E(c.result||'未確認')+'</span>';

const LIST_MODES=[['background','① 背景色'],['stripe','② 左側ライン'],['large','③ 大型カード'],['group','④ 収録状況別'],['compact','⑤ コンパクト'],['detail','⑥ 収録詳細']];
let listMode='background', listPriority=false;
try{const v=localStorage.getItem('seiganListModeV1');if(LIST_MODES.some(x=>x[0]===v))listMode=v;listPriority=localStorage.getItem('seiganListPriorityV1')==='1'}catch{}
const coverageRows=new Map();let coverageReady=false,coveragePromise=null;
const pdfRows=new Map();
let detailRouteKey='', selectedBodyPDF=0, bodyPageOverride=null;
const pdfPageIndex=new Map();
function pdfStart(d){const m=pdfPageIndex.get(d.url.split('#')[0]);const n=Number(d.body_start_page||m?.body_start_page);return Number.isInteger(n)&&n>=1&&n<=10000?n:1}
function pdfAt(d,n=pdfStart(d)){const u=new URL(d.url);u.hash='page='+n+'&view=Fit';return u.href}

function availableBodies(c){return pdfDocs(c).filter(d=>d.kind==='body'&&d.status!=='unavailable'&&safe(d.url))}
// Embedded-PDF policy: explicit document denial wins; known council restrictions are conservative defaults.
function bodyEmbedPolicy(c,d){
 const states=[d.embed_status,c.pdf_embed_status,pdfPageIndex.get(d.url.split('#')[0])?.embed_status];
 if(states.includes('blocked')||states.includes('link_only')||d.embed_allowed===false||c.pdf_embed_allowed===false)return 'blocked';
 const org=String(c.org||'').normalize('NFKC').replace(/\s+/g,'').replace(/議会$/,'');
 if(org==='千代田区'||org==='東京都千代田区')return 'blocked';
 if(states.includes('unknown'))return 'unknown';
 return 'allowed';
}
function bodyLinkOnly(c,doc,docs,pos,page,policy){
 const message=policy==='blocked'?'公式サイトの埋め込み制限により、この画面ではPDFを表示しません。公式原本を別窓でご確認ください。':'PDFの埋め込み可否が未確認のため、公式原本を別窓でご確認ください。';
 return '<section class="pdf-embed-section pdf-link-only"><div class="row between"><h3>'+E(c.kind==='請願'?'請願本文':'陳情本文')+'（公式PDF）</h3>'+link(pdfAt(doc,page),'公式PDFを別窓で開く ↗')+'</div>'+(docs.length>1?'<label>表示する本文PDF <select id="pdfBodySelect">'+docs.map((d,i)=>'<option value="'+i+'" '+(i===pos?'selected':'')+'>本文PDF '+(i+1)+'</option>').join('')+'</select></label>':'')+notice(message)+'</section>';
}
function providedBodyImages(c){
 const docs=Array.isArray(c.body_images)?c.body_images.filter(d=>d&&typeof d.path==='string'&&/^assets\/petition-body\/[a-z0-9-]+\.webp$/.test(d.path)&&(d.redacted===true||d.page===2)&&Number.isInteger(d.page)&&d.page>0):[];
 if(!docs.length)return '';
 return '<section class="pdf-embed-section provided-body-images" aria-label="陳情本文（提供資料）"><h3>'+E(c.kind==='請願'?'請願本文':'陳情本文')+'（提供資料）</h3><p class="muted">提供資料（1・2ページ）。1ページ目の陳情者の氏名・住所は削除済みです。本文は提出された陳情の記載内容であり、当サイトが事実認定したものではありません。</p>'+docs.map(d=>'<figure style="margin:12px 0"><a href="'+E(d.path)+'" target="_blank" rel="noopener noreferrer" aria-label="陳情本文 '+d.page+'ページ目を原寸で開く"><img class="petition-body-image" src="'+E(d.path)+'" alt="陳情本文 '+d.page+'ページ目" width="'+E(d.width)+'" height="'+E(d.height)+'" style="display:block;width:100%;max-width:900px;height:auto;margin:0 auto;border:1px solid var(--line,#ddd)" decoding="async"></a><figcaption class="muted" style="text-align:center">'+E(d.page)+'ページ目（画像をタップ・クリックすると原寸表示）</figcaption></figure>').join('')+'</section>';
}
function embeddedBody(c){const docs=availableBodies(c);if(!docs.length)return '';const pos=Math.min(selectedBodyPDF,docs.length-1),doc=docs[pos],start=pdfStart(doc),page=bodyPageOverride||start;const policy=bodyEmbedPolicy(c,doc);if(policy!=='allowed')return bodyLinkOnly(c,doc,docs,pos,page,policy);return '<section class="pdf-embed-section"><div class="row between"><h3>'+E(c.kind==='請願'?'請願本文':'陳情本文')+'（公式PDF）</h3>'+link(pdfAt(doc,page),'別窓で開く ↗')+'</div>'+(docs.length>1?'<label>表示する本文PDF <select id="pdfBodySelect">'+docs.map((d,i)=>'<option value="'+i+'" '+(i===pos?'selected':'')+'>本文PDF '+(i+1)+'</option>').join('')+'</select></label>':'')+'<div class="row pdf-page-controls"><button type="button" data-pdf-page="'+start+'">本文開始ページ（'+start+'）</button><button type="button" data-pdf-page="1">最初のページへ</button><small>'+((doc.body_start_page||pdfPageIndex.get(doc.url.split('#')[0])?.body_start_page)?'本文開始位置登録済み':'本文開始位置未確認：先頭表示')+'</small></div><iframe class="pdf-embed-frame" title="公式本文PDF" src="'+safe(pdfAt(doc,page))+'" referrerpolicy="no-referrer"></iframe><p class="muted pdf-fallback">表示されない場合やスマートフォンで閲覧しにくい場合は、上の「別窓で開く」から公式PDFを開いてください。公式サイト側で埋め込みが制限される場合があります。</p></section>'}
document.addEventListener('change',e=>{if(e.target.id==='pdfBodySelect'){selectedBodyPDF=Number(e.target.value)||0;bodyPageOverride=null;render()}});
function pdfDocs(c){return pdfRows.get(c.id)||[]}
function bodyPDF(c){return pdfDocs(c).some(d=>d.kind==='body'&&d.status!=='unavailable')}
document.addEventListener('click',e=>{const b=e.target.closest('[data-pdf-page]');if(b){bodyPageOverride=Number(b.dataset.pdfPage)||1;render()}});
function pdfMarkup(c,compact=false){const docs=pdfDocs(c);if(!docs.length)return compact?'':notice('公式PDFリンクは未登録です。出典の公式掲載ページをご確認ください。');return '<div class="official-pdfs'+(compact?' compact-pdfs':'')+'">'+docs.map(d=>{const label=({body:'本文PDF',attachment:'添付資料PDF',result:'審査結果PDF',minutes:'議事録PDF',related:'公式関連PDF'})[d.kind]||'公式関連PDF';return '<div class="pdf-item">'+(d.status==='unavailable'?'<span class="pdf-unavailable">'+E(label)+'（リンク利用不可）</span>':link(d.kind==='body'?pdfAt(d):d.url,label+'を開く ↗'))+(compact?'':'<small>'+E(d.kind==='related'?'資料の種類・本文内容は未確認です。':d.kind==='body'?'公式掲載原本へのリンクです。':'公式関連資料へのリンクです。')+'</small>')+'</div>'}).join('')+'</div>'}
function registerPDF(c){const docs=[];if(c.original&&safe(c.original))docs.push({kind:'body',url:c.original,body_start_page:c.body_start_page,embed_status:c.pdf_embed_status,embed_allowed:c.pdf_embed_allowed});for(const d of (Array.isArray(c.documents)?c.documents:[])){if(d&&safe(d.url)&&['body','attachment','result','minutes','related'].includes(d.kind)&&!docs.some(x=>x.url===d.url))docs.push({kind:d.kind,url:d.url,status:d.status,body_start_page:d.body_start_page,embed_status:d.embed_status,embed_allowed:d.embed_allowed})}pdfRows.set(c.id,docs)}
async function preparePDFPageIndex(){const loader=window.seiganLoader;if(loader.index.files['data/pdf_body_pages.json']){const rows=await loader.file('data/pdf_body_pages.json');for(const [url,v] of Object.entries(rows))if(safe(url)&&Number.isInteger(v.body_start_page)&&v.body_start_page>0)pdfPageIndex.set(url,v)}}
async function preparePDFs(){const loader=window.seiganLoader;await preparePDFPageIndex();await Promise.all(loader.index.shards.map(async sh=>{const data=await loader.file(sh.path);for(const c of data.cases)registerPDF(c)}))}
function registerCaseCoverage(c){
 if(coverageReady)return;
 const events=Array.isArray(c.events)&&c.events.some(t=>typeof t==='string'&&t.trim());
 const sessions=(Array.isArray(c.sessions)?c.sessions:[]).filter(s=>s&&Array.isArray(s.speeches));
 const recorded=sessions.map(s=>s.speeches.filter(t=>t&&typeof t.text==='string'&&t.text.trim())).filter(x=>x.length);
 const n=recorded.reduce((a,x)=>a+x.length,0);
 coverageRows.set(c.id,{level:n?'minutes':events?'history':'basic',speeches:n,sessions:recorded.length,events,draft:sessions.some(s=>s.edition==='draft'),joint:sessions.some(s=>s.joint===true)});
}
function recordInfo(c){return coverageRows.get(c.id)||{level:'unknown',speeches:0,sessions:0,events:false}}
async function prepareCoverage(){
 if(coverageReady)return;if(coveragePromise)return coveragePromise;
 coveragePromise=(async()=>{const loader=window.seiganLoader,index=loader.index;
 if(index.files['data/record_coverage.json']){
 const data=await loader.file('data/record_coverage.json');
 if(Object.keys(data).length===C.length&&C.every(c=>Object.hasOwn(data,c.id)&&['minutes','history','basic'].includes(data[c.id].level)&&Number.isInteger(data[c.id].speeches)&&Number.isInteger(data[c.id].sessions))){for(const c of C)coverageRows.set(c.id,data[c.id]);coverageReady=true;return}
 }
 await Promise.all(index.shards.map(async sh=>{const data=await loader.file(sh.path);for(const c of data.cases){const events=Array.isArray(c.events)&&c.events.some(t=>typeof t==='string'&&t.trim());coverageRows.set(c.id,{level:events?'history':'basic',speeches:0,sessions:0,events})}}));
 await Promise.all(Object.entries(loader.lookup).filter(([id,v])=>v.detail).map(async ([id,v])=>{const d=await loader.file(v.detail);if(d.case_id!==id)throw Error('detail identity mismatch');const sessions=(d.fields.sessions||[]).map(x=>(x.speeches||[]).filter(t=>typeof t.text==='string'&&t.text.trim())).filter(x=>x.length);const n=sessions.reduce((a,x)=>a+x.length,0);const old=recordInfo({id});coverageRows.set(id,{level:n?'minutes':old.level,speeches:n,sessions:sessions.length,events:old.events,draft:(d.fields.sessions||[]).some(x=>x.edition==='draft'),joint:(d.fields.sessions||[]).some(x=>x.joint===true)})}));
 coverageReady=true;
 })();try{await coveragePromise}finally{coveragePromise=null}
}
const coverageLabel={minutes:'議事録あり',history:'審査経過あり',basic:'基本情報のみ',unknown:'収録状況未確認'};
const coverageRank={minutes:3,history:2,basic:1,unknown:0};
const statusText=c=>{const i=recordInfo(c);return i.level==='minutes'?i.speeches+'発言・収録審査 '+i.sessions+'回':i.level==='history'?'審査経過を収録・発言未収録':i.level==='basic'?'発言記録は未収録':'収録状況の確認が必要'};
const statusBadge=c=>'<span class="record-availability '+recordInfo(c).level+'">'+E(recordInfo(c).draft?'議事録あり（未定稿を含む）':coverageLabel[recordInfo(c).level])+'</span>'+(recordInfo(c).joint?'<span class="record-availability history">共同審査</span>':'');

function minutesQuickLinks(){
 const p=params(),mine=browseMode==='mine',isSearch=route()==='search';
 const base=isSearch?Object.fromEntries(p):mine?{mine:'1'}:{};
 const scope=base.mine==='1'?C.filter(c=>myIds.includes(councilId(c))):C;
 const count=window.seiganLoader.index.minutes_cases;
 const all=coverageReady?scope.filter(c=>recordInfo(c).speeches>0).length:base.mine!=='1'&&Number.isInteger(count)&&count>=0?count:null;
 const next={...base,record:'minutes'},back={...base};delete back.record;
 const active=isSearch&&p.get('record')==='minutes';
 const href=x=>'#search'+(Object.keys(x).length?'?'+new URLSearchParams(x):'');
 return '<section class="minutes-quick no-print" aria-label="議事録を探す"><a class="minutes-quick-main" href="'+E(href(next))+'" '+(active?'aria-current="page"':'')+'>議事録が読める案件だけ表示'+(all===null?'':' <strong>'+all+'件</strong>')+'</a>'+(active?'<a class="minutes-quick-back" href="'+E(href(back))+'">すべての案件に戻る</a>':'')+'<small>'+ (base.mine==='1'?'マイ自治体の収録範囲':'全国の収録範囲')+' ｜ 発言本文が収録された案件のみ</small></section>';
}

function listControls(){return '<div class="list-controls no-print"><strong>一覧の表示方式</strong><div class="chips" role="group" aria-label="一覧の表示方式">'+LIST_MODES.map(([v,t])=>'<button type="button" data-list-mode="'+v+'" aria-pressed="'+(listMode===v)+'">'+t+'</button>').join('')+'</div><label><input type="checkbox" id="listPriority" '+(listPriority?'checked':'')+'> 議事録ありを優先表示</label><div class="list-legend"><span class="record-availability minutes">議事録あり</span><span class="record-availability history">審査経過あり</span><span class="record-availability basic">基本情報のみ</span></div></div>'}
function officialNumber(c){
 const raw=c.official_number||c.number_raw;
 if(typeof raw==='string'&&raw.trim())return raw.trim();
 const n=String(c.number??'').trim(), y=Number(c.year)-2018;
 if(c.org==='大田区'&&Number.isInteger(y)&&y>=4&&y<=8&&/^\d+$/.test(n)&&['請願','陳情'].includes(c.kind))return y+'第'+n+'号';
 return n;
}
function numberLabel(c){const n=officialNumber(c);return n?(n.includes(c.kind)?n:c.kind+' '+n):c.kind+'（番号未確認）'}
function coverageCard(c,mode=listMode){const i=recordInfo(c),title='<a class="resulttitle" href="'+caseURL(c)+'" data-preview="'+E(c.id)+'">'+E(c.title)+'</a>',meta='<small>'+E(c.org+'議会 ｜ '+c.year+'年 ｜ '+numberLabel(c))+'</small>',save='<button type="button" aria-label="調査リスト" data-save="'+E(c.id)+'">'+(saved.includes(c.id)?'★':'☆')+'</button>',read='<a class="case-open" href="'+caseURL(c)+(i.speeches?'&view=line':'')+'">'+(i.speeches?'LINE風議事録を読む':'案件詳細・審査記録')+' ›</a>';
 const extra=mode==='detail'?'<div class="record-grid">'+[['基本情報',true],['審査経過',i.events||i.sessions>0],['発言記録',i.speeches>0],['動画',false]].map(([t,v])=>'<span class="'+(v?'yes':'no')+'">'+(v?'✓ ':'— ')+t+'</span>').join('')+'</div>':'';
 const counts=mode==='large'&&i.speeches?'<div class="record-counts"><strong>'+i.speeches+'<small> 発言</small></strong><strong>'+i.sessions+'<small> 収録審査</small></strong></div>':'';
 return '<article class="case-list-card coverage-card mode-'+mode+' level-'+i.level+(chosen===c.id?' selected':'')+'" data-record-level="'+i.level+'" data-case-id="'+E(c.id)+'"><div class="row between">'+meta+statusBadge(c)+'</div>'+title+counts+extra+'<div class="record-description">'+E(statusText(c))+'</div><div class="row between">'+resultTag(c)+'<small>'+E(c.committee||'委員会未確認')+'</small>'+save+'</div>'+pdfMarkup(c,true)+read+'</article>';
}
function renderCaseList(rows){if(listMode==='group'){return '<div class="case-list grouped">'+['minutes','history','basic','unknown'].map(l=>{const a=rows.filter(c=>recordInfo(c).level===l);return a.length?'<section class="coverage-group"><h3>'+coverageLabel[l]+' ('+a.length+'件・表示中)</h3>'+a.map(c=>coverageCard(c,'stripe')).join('')+'</section>':''}).join('')+'</div>'}return '<div class="case-list">'+rows.map(c=>coverageCard(c)).join('')+'</div>'}
document.addEventListener('click',e=>{const t=e.target.closest('[data-list-mode]');if(t&&LIST_MODES.some(x=>x[0]===t.dataset.listMode)){listMode=t.dataset.listMode;try{localStorage.setItem('seiganListModeV1',listMode)}catch{}render()}});
document.addEventListener('change',e=>{if(e.target.id==='listPriority'){listPriority=e.target.checked;try{localStorage.setItem('seiganListPriorityV1',listPriority?'1':'0')}catch{}limit=50;render()}});

const entry=c=>coverageCard(c,listMode==='group'?'stripe':listMode);
const metrics=()=>'<div class="metrics">'+[['登録対象議会',O.length],['案件取得済み議会',unique(C.map(c=>c.org)).length],['一覧登録件数',C.length],['対象期間','2022–2026']].map(([t,v])=>'<div class="metric"><small>'+E(t)+'</small><strong>'+E(v)+'</strong></div>').join('')+'</div>';
const topics={'教育・学校':'学校|教育|給食|教員','子育て':'子育て|保育|児童','福祉・介護':'福祉|介護|障害|生活保護','交通・鉄道':'交通|鉄道|空港|バス|道路','環境・公園':'環境|公園|ごみ|清掃','議会改革':'議会|議員|議決','医療・保健':'医療|保健|ワクチン','情報公開':'情報公開|公文書|公開'};

const MY_KEY='seiganMyCouncilsV1', MODE_KEY='seiganBrowseModeV1';
const orgById=new Map(O.map(o=>[String(o.id),o]));
const shardOrg=new Map((window.seiganLoader.index.shards||[]).map(x=>[x.path,String(x.organization_id)]));
function councilId(c){const path=window.seiganLoader.lookup[c.id]?.shard;const id=shardOrg.get(path);if(id&&orgById.has(id))return id;const matches=O.filter(o=>o.name===c.org);return matches.length===1?String(matches[0].id):''}
function readLocal(k,f){try{return localStorage.getItem(k)??f}catch{return f}}
function writeLocal(k,v){try{localStorage.setItem(k,v);return true}catch{return false}}
let myIds=[];try{const v=JSON.parse(readLocal(MY_KEY,'[]'));if(Array.isArray(v))myIds=[...new Set(v.map(String))].filter(id=>orgById.has(id)).slice(0,5)}catch{}
let browseMode=readLocal(MODE_KEY,'all')==='mine'?'mine':'all';
let myMessage='', myQuery='';
const myCases=()=>C.filter(c=>myIds.includes(councilId(c)));
const mySearch=(extra={})=>'#search?'+new URLSearchParams({mine:'1',...extra});
const myCount=id=>C.filter(c=>councilId(c)===id).length;
function storeMy(){myMessage=writeLocal(MY_KEY,JSON.stringify(myIds))?'登録内容を保存しました。':'このブラウザでは保存できません。現在の画面内でのみ有効です。'}
function modeBar(){return '<section class="browse-modes no-print" aria-label="閲覧モード"><a href="#my" data-browse="mine" '+(browseMode==='mine'?'aria-current="page"':'')+'>★ マイ自治体 <small>'+myIds.length+'/5</small></a><a href="#home" data-browse="all" '+(browseMode==='all'?'aria-current="page"':'')+'>全国横断検索</a></section>'}
function myPicker(){
 const available=O.filter(o=>!myIds.includes(String(o.id))&&(!myQuery||(o.pref+' '+o.name).normalize('NFKC').includes(myQuery.normalize('NFKC')))).sort(orgSort);
 const sel=available.map(o=>'<option value="'+E(o.id)+'">'+E(o.pref+' '+o.name+'議会')+(myCount(String(o.id))?'（収録あり）':'（未収録）')+'</option>').join('');
 return '<form id="myPicker" class="my-picker"><label for="myQuery">自治体名・都道府県で絞り込み</label><input id="myQuery" name="q" value="'+E(myQuery)+'" placeholder="例：東京都、大田区"><label for="myCouncil">登録する自治体</label><select id="myCouncil" name="id" required><option value="">選択してください</option>'+sel+'</select><button class="primary" '+(myIds.length>=5||!available.length?'disabled':'')+'>追加する</button></form>';
}
function myHome(){
 const a=myCases(),years=unique(a.map(c=>String(c.year))).sort().reverse();
 const cards=myIds.map(id=>{const o=orgById.get(id),rows=sortCases(C.filter(c=>councilId(c)===id));return '<article class="my-council"><div class="row between"><h2>'+E(o.name)+'議会</h2><button type="button" data-my-remove="'+E(id)+'" aria-label="'+E(o.name)+'を登録解除">解除</button></div><p class="muted">'+E(o.pref)+' ｜ '+(rows.length?rows.length+'件収録済み':'案件未収録')+'</p><div class="row"><a class="my-link" href="'+E(mySearch({orgid:id}))+'">案件一覧</a><a href="#org?id='+encodeURIComponent(id)+'">議会情報</a></div>'+(rows.length?'<div class="chips my-years">'+unique(rows.map(c=>String(c.year))).sort().reverse().map(y=>'<a href="'+E(mySearch({orgid:id,year:y}))+'">'+E(y)+'年 '+rows.filter(c=>String(c.year)===y).length+'件</a>').join('')+'</div>'+rows.slice(0,3).map(entry).join(''):notice('まだ案件を取得していません。提出件数0件という意味ではありません。'))+'</article>'}).join('');
 main.innerHTML='<section class="panel my-hero"><div class="row between"><h1>マイ自治体</h1><strong>'+myIds.length+' / 5 登録</strong></div><p>関心のある自治体の請願・陳情をまとめて確認できます。</p><form id="mySearch" class="searchline"><input name="q" aria-label="登録自治体内の検索語" placeholder="登録自治体内で検索"><button class="primary">検索</button></form><p><a href="'+E(mySearch())+'">登録自治体の全案件（'+a.length+'件）を見る</a> ｜ <a href="'+E(mySearch({record:'minutes'}))+'">議事録あり（'+a.filter(c=>recordInfo(c).speeches>0).length+'件）</a></p></section>'+(!myIds.length?notice('まず関心のある自治体を登録してください。未登録時に全国の案件を混ぜて表示しません。'):'')+panel('自治体を登録・変更（最大5件）',myPicker()+'<p role="status" class="muted">'+E(myMessage||(myIds.length>=5?'上限に達しました。追加するには登録を解除してください。':'登録はこのブラウザに保存されます。'))+'</p>')+'<div class="my-grid">'+cards+'</div>';
 document.querySelector('#mySearch').onsubmit=e=>{e.preventDefault();go('search',{mine:'1',q:new FormData(e.target).get('q')})};
 document.querySelector('#myPicker').onsubmit=e=>{e.preventDefault();const id=String(new FormData(e.target).get('id')||'');if(orgById.has(id)&&!myIds.includes(id)&&myIds.length<5){myIds.push(id);storeMy();myQuery='';render()}};
 document.querySelector('#myQuery').oninput=e=>{myQuery=e.target.value;const old=document.querySelector('#myCouncil');const tmp=document.createElement('div');tmp.innerHTML=myPicker();old.replaceChildren(...tmp.querySelector('select').childNodes);document.querySelector('#myPicker button').disabled=myIds.length>=5||old.options.length<=1};
}
document.addEventListener('click',e=>{const t=e.target.closest('[data-browse],[data-my-remove]');if(!t)return;if(t.dataset.browse){browseMode=t.dataset.browse;writeLocal(MODE_KEY,browseMode);if(route()===(browseMode==='mine'?'my':'home'))render()}if(t.dataset.myRemove){myIds=myIds.filter(id=>id!==t.dataset.myRemove);storeMy();render()}});

function home(){main.innerHTML='<section class="panel hero"><h1>全国の請願・陳情を調べる</h1><p class="muted">地域・組織を越えて、公的機関に提出された請願・陳情を検索</p><form id="homeSearch" class="searchline"><input name="q" aria-label="検索語" placeholder="件名・キーワード・自治体名"><button class="primary">検索</button></form><p class="muted">検索範囲：登録済み全案件　｜　<a href="#search">詳細検索条件</a></p></section>'+metrics()+panel('検索対象をすばやく選択','<div class="chips">'+['全国すべて','東京23区','大田区','千代田区','都道府県議会','政令指定都市','教育委員会','組合・広域連合'].map(x=>'<button data-scope="'+E(x)+'">'+E(x)+'</button>').join('')+'</div>')+'<div class="two">'+panel('2026年の掲載案件（取得済み分）',sortCases(C).filter(c=>c.year===2026).slice(0,6).map(entry).join('')+'<a href="#search?year=2026">一覧を見る ›</a>')+'<div>'+panel('政策分野から探す','<div class="chips">'+Object.keys(topics).map(t=>'<button data-topic="'+E(t)+'">'+E(t)+'</button>').join('')+'</div>')+panel('全国の収集状況','<p>'+E(O.length)+'議会を登録。現在の案件収録済み議会は'+E(unique(C.map(c=>councilId(c))).length)+'議会です。</p><a href="#coverage">取得範囲を確認 ›</a>')+'</div></div>'+notice('全国版の内部検証用。未取得は提出件数0件を意味しません。');document.querySelector('#homeSearch').onsubmit=e=>{e.preventDefault();go('search',{q:new FormData(e.target).get('q')})}}
function getFiltered(p){const q=(p.get('q')||'').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean),topic=p.get('topic');return sortCases(C.filter(c=>(p.get('mine')!=='1'||myIds.includes(councilId(c)))&&(!p.get('orgid')||councilId(c)===p.get('orgid'))&&(!p.get('org')||c.org===p.get('org'))&&(!p.get('year')||String(c.year)===p.get('year'))&&(!p.get('kind')||c.kind===p.get('kind'))&&(!p.get('result')||c.result===p.get('result'))&&(!p.get('committee')||c.committee===p.get('committee'))&&(!p.get('original')||bodyPDF(c))&&(!p.get('pdf')||pdfDocs(c).some(d=>d.status!=='unavailable'))&&(!topic||!topics[topic]||new RegExp(topics[topic]).test(c.title))&&q.every(t=>(c.title+' '+c.org+' '+c.number+' '+officialNumber(c)).normalize('NFKC').toLowerCase().includes(t))))}
function searchCouncilNames(){const names=unique(C.map(c=>c.org));const wanted=new Set(names);const ordered=unique([...O].sort(orgSort).map(o=>o.name)).filter(n=>wanted.has(n));const seen=new Set(ordered);return ordered.concat(names.filter(n=>!seen.has(n)).sort((a,b)=>a.localeCompare(b,'ja')));}
function filters(p){const mine=p.get('mine')==='1';return '<form id="filters" class="filters panel">'+(mine?'<input type="hidden" name="mine" value="1"><label>登録自治体</label><select name="orgid"><option value="">登録自治体すべて</option>'+myIds.map(id=>'<option value="'+E(id)+'" '+(p.get('orgid')===id?'selected':'')+'>'+E(orgById.get(id).name)+'</option>').join('')+'</select>':'')+'<h2>検索条件</h2><label for="fq">件名・キーワード</label><input id="fq" name="q" value="'+E(p.get('q'))+'">'+[...(mine?[]:[['org','対象議会',searchCouncilNames()]]),['year','提出・掲載基準年',['2026','2025','2024','2023','2022']],['kind','文書種類',unique(C.map(c=>c.kind))],['result','審査結果',unique(C.map(c=>c.result)).sort()],['committee','委員会',unique(C.map(c=>c.committee)).sort()],['topic','政策分野',Object.keys(topics)]].map(([k,t,a])=>'<label>'+t+'</label><select name="'+k+'"><option value="">すべて</option>'+opts(a,p.get(k))+'</select>').join('')+'<label>収録状況</label><select name="record"><option value="">すべて</option>'+['minutes','history','basic'].map(v=>'<option value="'+v+'" '+(p.get('record')===v?'selected':'')+'>'+coverageLabel[v]+'</option>').join('')+'</select><label><input type="checkbox" name="original" value="1" style="width:auto" '+(p.get('original')?'checked':'')+'> 本文PDFリンクあり</label><label><input type="checkbox" name="pdf" value="1" style="width:auto" '+(p.get('pdf')?'checked':'')+'> 公式関連PDFリンクあり</label><div class="row" style="margin-top:12px"><button class="primary">絞り込む</button><a href="'+(mine?'#search?mine=1':'#search')+'">解除</a></div></form>'}
function preview(c){return c?panel('案件プレビュー','<small>'+E(c.org+'議会　'+c.year+'年　'+numberLabel(c))+'</small><h3 style="margin-top:12px">'+E(c.title)+'</h3><p>'+E(c.result||'未確認')+'</p><p>'+E(c.committee||'委員会未確認')+'</p><p>'+link(c.original,'公式原本PDF')+'</p><p>'+link(c.source,'公式出典')+'</p><a href="'+caseURL(c)+'">個別詳細を開く ›</a><p><button data-save="'+E(c.id)+'">'+(saved.includes(c.id)?'調査リストから削除':'調査リストに追加')+'</button></p>'):panel('案件プレビュー','<p class="muted">一覧から案件を選択してください。</p>')}
function search(){const p=params(),a=getFiltered(p).filter(c=>!p.get('record')||recordInfo(c).level===p.get('record'));if(listPriority||listMode==='group')a.sort((x,y)=>coverageRank[recordInfo(y).level]-coverageRank[recordInfo(x).level]);lastResults=a.map(c=>c.id);if(!a.some(c=>c.id===chosen))chosen='';main.innerHTML=header(p.get('record')==='minutes'?'議事録が読める案件一覧':p.get('mine')==='1'?'マイ自治体の検索':'全国検索','取得済みの案件を対象に検索します。未取得の組織は検索結果に含まれません。')+'<div class="layout '+(research?'research':'')+'">'+filters(p)+'<section class="panel"><div class="row between"><h2>検索結果 '+a.length+'件</h2><button id="researchMode">'+(research?'標準表示':'調査モード')+'</button></div><p class="muted">検索範囲：'+E(p.get('mine')==='1'?(orgById.get(p.get('orgid'))?.name||'マイ自治体のみ'):p.get('org')||'登録済み全議会')+'　'+E(p.get('year')||'全対象年')+'</p>'+listControls()+renderCaseList(a.slice(0,limit))+(a.length>limit?'<p><button id="more">さらに50件表示（残り'+(a.length-limit)+'件）</button></p>':'')+(!a.length?notice('取得済み範囲に該当する案件がありません。'):'')+'</section>'+(research?preview(C.find(c=>c.id===chosen)):'')+'</div>';if(p.get('q')?.trim() && p.get('mine')!=='1'){
 const section=document.createElement('section');
 section.className='panel';
 const title=document.createElement('h2');
 title.textContent='議事録の発言者名・役職';
 const url='speaker-search-preview.html?'+new URLSearchParams({q:p.get('q')});
 const link=document.createElement('a');
 link.href=url;
 link.textContent='発言者検索を別ページで開く';
 const frame=document.createElement('iframe');
 frame.title='議事録の発言者名・役職の検索結果';
 frame.src=url;
 frame.style.cssText='width:100%;height:30rem;border:0';
 section.append(title,link,frame);
 main.querySelector('.layout').before(section);
}document.querySelector('#filters').onsubmit=e=>{e.preventDefault();limit=50;chosen='';go('search',Object.fromEntries([...new FormData(e.target)].filter(x=>x[1])))};document.querySelector('#researchMode').onclick=()=>{research=!research;render()};const more=document.querySelector('#more');if(more)more.onclick=()=>{limit+=50;render()}}
function regionCounts(){
 const map=new Map();
 for(const c of C){const id=councilId(c);if(!id)continue;if(!map.has(id))map.set(id,{count:0,years:new Set(),minutes:0});const v=map.get(id);v.count++;if(Number(c.year)>=2022&&Number(c.year)<=2026)v.years.add(Number(c.year));if(recordInfo(c).level==='minutes')v.minutes++}
 return map;
}
function regionURL(pref,status='all',q=''){return '#orgs?'+new URLSearchParams({pref,status,...(q?{q}:{})})}
function orgs(){
 const p=params(),pref=p.get('pref')||'',q=p.get('q')||'',status=['acquired','missing'].includes(p.get('status'))?p.get('status'):'all',counts=regionCounts();
 const scoped=O.filter(o=>(!pref||o.pref===pref)&&(!q||(o.name+o.pref).includes(q)));
 const has=o=>(counts.get(String(o.id))?.count||0)>0;
 const acquired=scoped.filter(has).length;
 const a=scoped.filter(o=>status==='all'||(status==='acquired'?has(o):!has(o))).sort(orgSort);
 const modes=[['all','組織登録',scoped.length],['acquired','案件取得済み',acquired],['missing','案件未取得',scoped.length-acquired]];
 main.innerHTML=header((pref||'全国')+'の組織別収集状況','2022～2026年の公開データに基づく集計。未取得は提出ゼロ件を意味しません。')+
 '<p><a href="#coverage">‹ 地域別登録・案件取得状況に戻る</a></p>'+
 panel('都道府県を選択','<div class="chips">'+prefs.map(x=>'<a href="'+E(regionURL(x,status))+'">'+E(x)+'</a>').join('')+'</div>')+
 panel('組織別状況　'+a.length+'議会','<div class="chips" role="group" aria-label="取得状況">'+modes.map(([v,t,n])=>'<a href="'+E(regionURL(pref,v,q))+'" '+(v===status?'aria-current="page" style="font-weight:bold;text-decoration:underline"':'')+'>'+t+' '+n+'</a>').join('')+'</div><form id="orgSearch" class="searchline"><input name="q" value="'+E(q)+'" placeholder="組織名を入力"><button>絞り込む</button><a href="'+E(regionURL('',status))+'">全地域</a></form><div class="orggrid" style="margin-top:16px">'+a.map(o=>{const v=counts.get(String(o.id)),n=v?.count||0;return '<button data-orgid="'+E(o.id)+'"><strong>'+E(o.name+'議会')+'</strong><br><small>'+E(o.pref)+' ｜ '+(n?n+'件取得済み':'案件未取得')+'</small><br><small>掲載年 '+(v?.years.size||0)+'/5年 ｜ 議事録あり '+(v?.minutes||0)+'件</small><br><small>'+[2022,2023,2024,2025,2026].map(y=>y+' '+(v?.years.has(y)?'○':'未取得')).join(' ｜ ')+'</small></button>'}).join('')+'</div>'+(!a.length?notice('該当する組織はありません。'):''));
 document.querySelector('#orgSearch').onsubmit=e=>{e.preventDefault();go('orgs',{pref,status,q:new FormData(e.target).get('q')})}
}
function org(){const o=O.find(x=>x.id===params().get('id'));if(!o){main.innerHTML=notice('組織が見つかりません');return}const a=C.filter(c=>councilId(c)===String(o.id));main.innerHTML=header(o.name+'議会',o.pref+'　｜　現在の閲覧範囲：この組織')+panel('組織情報','<p>'+link(o.url,'公式サイト')+'</p><p>一覧登録：'+(a.length?a.length+'件':'未取得')+'</p><p><a href="#orgs">地域・組織に戻る</a>　'+(a.length?'<a href="#search?org='+encodeURIComponent(o.name)+'">案件を検索</a>':'')+'</p>')+(a.length?panel('年度別一覧',[2026,2025,2024,2023,2022].map(y=>'<p><a href="#search?org='+encodeURIComponent(o.name)+'&year='+y+'">'+y+'年　'+a.filter(c=>c.year===y).length+'件</a></p>').join(''))+panel('掲載案件',sortCases(a).slice(0,8).map(entry).join('')):notice('案件一覧は未取得です。提出がないという意味ではありません。'))}


const VIEW_MODES=[['cards','色分けカード'],['editorial','報道記事風'],['chat','対話形式'],['line','LINE風'],['compact','コンパクト'],['timeline','時系列'],['table','一覧表'],['minutes','議事録風']];
// A shared URL affects this page, never the recipient's saved preferences by itself.
const caseViewValid=v=>VIEW_MODES.some(x=>x[0]===v);
const caseStatsValid=v=>v==='show'||v==='hide';
const validSetting=(p,key,valid)=>{const a=p.getAll(key);return a.length===1&&valid(a[0])?a[0]:null};
let personalCaseView=readLocal('seiganCaseView','line'),personalCaseStats=readLocal('seiganCaseStatsV1','show');
if(!caseViewValid(personalCaseView))personalCaseView='line';
if(!caseStatsValid(personalCaseStats))personalCaseStats='show';
let caseView=personalCaseView,caseStats=personalCaseStats,caseFont=16,hiddenRoles=new Set();
try{const n=Number(localStorage.getItem('seiganCaseFont'));if(n>=12&&n<=24)caseFont=n}catch{}
function resolveCasePresentation(p=params()){
 return {view:validSetting(p,'view',caseViewValid)||personalCaseView,stats:validSetting(p,'stats',caseStatsValid)||personalCaseStats};
}
function sharedCaseURL(c){
 const url=new URL(caseURL(c),location.href),p=new URLSearchParams(url.hash.split('?')[1]);
 p.set('view',caseView);p.set('stats',caseStats);url.hash='case?'+p.toString();return url.href;
}
function setCasePresentation(key,value){
 if(route()!=='case')return;
 const p=params(),current=resolveCasePresentation(p);
 if(key==='view'&&caseViewValid(value)){
  personalCaseView=value;writeLocal('seiganCaseView',value);current.view=value;
 }else if(key==='stats'&&caseStatsValid(value)){
  personalCaseStats=value;writeLocal('seiganCaseStatsV1',value);current.stats=value;
 }else if(key!=='reset')return;
 if(key==='reset'){p.delete('view');p.delete('stats')}
 else{p.set('view',current.view);p.set('stats',current.stats)}
 const hash='#case?'+p.toString();
 history.replaceState(null,'',hash);detailRouteKey=location.hash;render();
}

const roleNames={document:'案件資料',procedure:'手続記録',result:'審査結果',member:'議員',official:'理事者',staff:'議会事務局',witness:'意見陳述者',auditor:'監査委員',chair:'議事進行',unknown:'発言者・役割未確認',chairUnknown:'委員長等・発言内容未確定'};
function caseHistory(c){
 const a=[{label:'掲載案件',date:String(c.year)+'年',text:c.title,role:'document'}];
 if(c.date)a.push({label:'受理・付託（公式記載）',date:c.date,text:c.committee||'担当委員会未確認',role:'procedure'});
 else if(c.committee)a.push({label:'担当委員会',date:'日付未確認',text:c.committee,role:'procedure'});
 for(const t of (c.events||[]))if(typeof t==='string'&&t)a.push({label:'審査経過（公式記載）',date:'',text:t,role:'procedure'});
 const classification=stanceAnalysis(c),stanceMap=new Map(classification.rows.map(x=>[x.sessionIndex+':'+x.speechIndex,x]));
 for(const [si,session] of (Array.isArray(c.sessions)?c.sessions:[]).entries()){
  if(!session||!Array.isArray(session.speeches))continue;
  if(session.edition==='draft'||session.joint===true){
   const related=(session.joint_case_ids||[]).map(id=>C.find(x=>x.id===id)).filter(Boolean);
   const description=[session.edition==='draft'?'公式掲載の未定稿・審査部分抜粋です。確定版と異なる場合があります。':'',session.joint===true?'共同審査：'+related.map(x=>numberLabel(x)).join('、')+'。以下は対象案件に共通する記録で、各発言がこの案件だけに向けられたとは限りません。':''].filter(Boolean).join('\n');
   a.push({label:'議事録の収録範囲・版情報',date:session.date||'',text:description,role:'document',source:session.source||'',session:session.committee||''});
  }
  for(const [pi,sp] of session.speeches.entries()){if(!sp||typeof sp.text!=='string'||!sp.text.trim())continue;
   const role=['member','official','chair','staff','witness','auditor'].includes(sp.role)?sp.role:'unknown';
   const record={label:sp.speaker||roleNames[role],date:session.date||'',text:sp.text,role,source:sp.source||session.source||'',party:sp.party||'',session:session.committee||''};
   if(!isChairSpeech(sp)){a.push(record);continue}
   const t=speechDisplayText(record),classified=chairSpeechForCase(t,c,session,sp);
   const evidence=stanceMap.get(si+':'+pi)||matchedRegisteredStance(sp,session,c.stances||[]);
   if(evidence){a.push({...record,role:'member'});continue}
   for(const part of classified.parts)a.push({...record,text:part.text,role:part.kind==='procedure'?'chair':part.kind==='question'?'member':'chairUnknown'});
  }
 }
 if(c.result||c.decision)a.push({label:'審査・議決結果',date:c.decision||'日付未確認',text:c.result||'結果未確認',role:'result'});
 return a;
}
// Display only: remove a verified repeated speaker header, never a name in the spoken text.
function speechDisplayText(record){
 const text=record.text,label=record.label;
 if(typeof text!=='string'||typeof label!=='string'||!['member','official','chair','unknown','staff','witness','auditor','chairUnknown'].includes(record.role))return text;
 const name=label.trim();
 if(!name||Object.values(roleNames).includes(name))return text;
 const norm=s=>s.normalize('NFKC').replace(/[\s\u3000]/g,'');
 const target=norm(name.replace(/^[○◎●◆◇◯□■▲△※]+\s*/u,'').replace(/[：:]\s*$/u,''));
 if(!target)return text;
 // Only a marked, bracketed or clearly delimited leading header is eligible.
 const candidates=[
  /^[\s\u3000]*[○◎●◆◇◯□■▲△※]+[\s\u3000]*([^\r\n：:　 \t]{1,100}(?:[ \t　]+[^\r\n：:　 \t]{1,60}){0,5}?)(?:[：:]|[ \t　]+|\r?\n)[\s\u3000]*/u,
  /^[\s\u3000]*[（(【\[]([^）)】\]\r\n]{1,150})[）)】\]][\s\u3000]*(?:[：:][\s\u3000]*)?/u,
  /^[\s\u3000]*([^\r\n：:]{1,150}?)[：:][\s\u3000]*/u
 ];
 // Match exact normalized label against prefixes, allowing whitespace within names.
 for(let end=1;end<=Math.min(text.length,200);end++){
  const raw=text.slice(0,end),rest=text.slice(end);
  const prefix=raw.replace(/^[\s\u3000]*[○◎●◆◇◯□■▲△※]+[\s\u3000]*/u,'');
  if(norm(prefix)!==target)continue;
  const sep=rest.match(/^(?:[：:][\s\u3000]*|[ \t　]+|\r?\n[\s\u3000]*)/u);
  if(!sep)continue;
  if(!/^[\s\u3000]*[○◎●◆◇◯□■▲△※]/u.test(raw)&&!/^[:：]/u.test(rest)&&!/^　|^ {2,}|^\t|^\r?\n/u.test(rest))continue;
  const body=rest.slice(sep[0].length);
  if(body.trim())return body;
 }
 for(const pattern of candidates){const m=text.match(pattern);if(m&&norm(m[1])===target&&text.slice(m[0].length).trim())return text.slice(m[0].length);}
 return text;
}
function historyView(c){
 const all=caseHistory(c),a=all.filter(x=>!hiddenRoles.has(x.role)).map(x=>({...x,text:speechDisplayText(x)}));
 const buttons='<div class="caseviews no-print" role="group" aria-label="表示形式">'+VIEW_MODES.map(([v,t])=>'<button type="button" data-caseview="'+v+'" aria-pressed="'+(caseView===v)+'" class="'+(caseView===v?'active':'')+'">'+t+'</button>').join('')+'</div>';
 const filters='<div class="viewtools no-print"><strong>表示調整</strong> '+Object.entries(roleNames).map(([v,t])=>'<label><input type="checkbox" data-historyrole="'+v+'" '+(!hiddenRoles.has(v)?'checked':'')+'> '+E(t)+'</label>').join('')+'<label>文字サイズ <select id="historyFont">'+[12,14,16,18,20,22,24].map(n=>'<option '+(caseFont===n?'selected':'')+' value="'+n+'">'+n+'px</option>').join('')+'</select></label><button type="button" data-printcase="1">印刷・PDF保存</button></div>';
 const meta=x=>'<small class="recordmeta">'+E([x.date,x.session,x.party].filter(Boolean).join(' ｜ '))+'</small>';
 const src=x=>x.source?'<small>'+link(x.source,'公式議事録')+'</small>':'';
 const tag=x=>'<span class="recordtag">'+E(roleNames[x.role]||x.role)+'</span>';
 const h=x=>'<h3>'+E(x.label)+'</h3>';
 const p=x=>'<p class="recordtext">'+E(x.text)+'</p>';
 let body='';
 if(caseView==='line')body='<div class="casechat">'+a.map(x=>'<div class="chatitem role-'+x.role+(x.role==='official'?' right':'')+(['chair','procedure','result'].includes(x.role)?' center':'')+'">'+meta(x)+'<div class="chatlabel">'+E(x.label)+' '+tag(x)+'</div><div class="bubble">'+E(x.text)+'</div>'+src(x)+'</div>').join('')+'</div>';
 else if(caseView==='cards')body='<div class="recordcards">'+a.map(x=>'<article class="recordcard role-'+x.role+'">'+tag(x)+meta(x)+h(x)+p(x)+src(x)+'</article>').join('')+'</div>';
 else if(caseView==='editorial')body='<div class="editorialview">'+a.map(x=>'<section>'+meta(x)+h(x)+p(x)+src(x)+'</section>').join('')+'</div>';
 else if(caseView==='chat')body='<div class="dialogview">'+a.map(x=>'<article class="dialogrecord role-'+x.role+'"><div>'+tag(x)+h(x)+meta(x)+'</div><div>'+p(x)+src(x)+'</div></article>').join('')+'</div>';
 else if(caseView==='compact')body='<div class="compactview">'+a.map(x=>'<article>'+meta(x)+' <strong>'+E(x.label)+'</strong> '+tag(x)+' '+E(x.text)+' '+src(x)+'</article>').join('')+'</div>';
 else if(caseView==='timeline')body='<ol class="casetime">'+a.map(x=>'<li>'+meta(x)+h(x)+p(x)+src(x)+'</li>').join('')+'</ol>';
 else if(caseView==='minutes')body='<div class="caseminutes">'+a.map(x=>'<article>'+meta(x)+h(x)+p(x)+src(x)+'</article>').join('')+'</div>';
 else body='<div class="tablewrap"><table><thead><tr><th>日付</th><th>記録種別</th><th>内容</th></tr></thead><tbody>'+a.map(x=>'<tr><td>'+E(x.date||'未確認')+'</td><td>'+E(x.label)+'</td><td>'+E(x.text)+' '+src(x)+'</td></tr>').join('')+'</tbody></table></div>';
 const speechCount=all.filter(x=>['member','official','chair','unknown','chairUnknown','staff','witness','auditor'].includes(x.role)).length;

 return '<section class="casehistory" style="--history-font:'+caseFont+'px"><h2>議事録全体（収録範囲）</h2>'+buttons+filters+notice(speechCount?'収録された発言記録と公式一覧情報を表示。委員長等の発言は内容別に区分して表示します（発言者・順序は保持）。自動分類は誤判定の可能性があります。':'現在は公式一覧の記載事項のみ。発言記録ではありません。未取得の議事録・本文・審査経過は補作しません。')+(c.review_note?notice(c.review_note):'')+(Array.isArray(c.sessions)&&c.sessions.some(s=>s.boundary==='partial')?notice('一部の審査記録は抜粋です。会議録全文は公式議事録で確認できます。'):'')+'<div class="historyrecords">'+(a.length?body:notice('表示条件に該当する記録がありません。'))+'</div><p>'+link(c.source,'公式掲載ページ')+(c.original?'　'+link(c.original,'公式原本PDF'):'')+'</p></section>';
}
document.addEventListener('change',e=>{const t=e.target;if(t.dataset.historyrole){if(t.checked)hiddenRoles.delete(t.dataset.historyrole);else hiddenRoles.add(t.dataset.historyrole);render()}if(t.id==='historyFont'){caseFont=Number(t.value);try{localStorage.setItem('seiganCaseFont',String(caseFont))}catch{}render()}});
document.addEventListener('click',e=>{if(e.target.closest('[data-printcase]'))window.print()});
function stanceNorm(s){return String(s??'').normalize('NFKC').replace(/\s/g,'');}
function stanceSpeechText(sp){return speechDisplayText({label:sp.speaker,role:sp.role,text:sp.text||''}).trim();}
function stancePersonal(t){return /(?:私個人(?:として)?|個人として|私として|私自身(?:として)?)(?:は|の|[、,])/.test(t);}
function stanceDeclaredPosition(t,active){
 const p='(不採択|趣旨採択|一部採択|採択|継続(?:審査)?|賛成|反対)';
 const direct=new RegExp(p+'(?:で|を|とすることを)(?:お願い(?:いた)?します|主張(?:いた)?します|主張させていただきます|主張するものであります|求めます|求めるところであります|求めたいと思います|させていただきます)|'+p+'(?:と(?:いたします|させていただきます|します)|の立場(?:から|で)(?:討論|意見|発言)|という結論(?:です|であります)|(?:いたします|します))','g');
 const first=t.split('。',1)[0];
 const clearConclusion=new RegExp('(?:^|[。\\n])\\s*(?:以上(?:のこと)?から[、,\\s]*|よって[、,\\s]*|したがって[、,\\s]*)'+p+'(?:です|であります|とします|といたします|とさせていただきます)[。\\s]*$');
 // Explicit final outcome takes precedence over earlier discussion of other positions.
 if(active){
  const tail=t.trim().match(clearConclusion);if(tail)return tail[1];
  const statements=[...t.matchAll(direct)];
  if(statements.length){const hit=statements.at(-1);return hit.slice(1).find(Boolean);}
  const declared=t.match(/^(?:本日[、\s]*)?(?:結論を出す|決める)(?:という(?:ところ|こと)(?:と|で)|で)?[、。\s]*(不採択|趣旨採択|一部採択|採択)(?:で(?:す|お願い)|とします)/);
  if(declared)return declared[1];
  if(/(?:項目|本件|本陳情|会派)[^。]{0,45}賛意を表/.test(t.slice(0,180)))return '賛意';
 }
 const hit=[...first.matchAll(direct)][0];return hit?hit.slice(1).find(Boolean):'';
}
function stanceAnalysis(c){
 const rows=[],procedureKeys=new Set();
 for(const [si,session] of (c.sessions||[]).entries()){
  let active=false,caucusRound=false,invited='';
  const joint=(session.joint_cases?.length||0)>1||(session.joint_case_ids?.length||0)>1||session.joint;
  const seen=new Set();
  for(const [pi,sp] of (session.speeches||[]).entries()){
   if(!sp||typeof sp.text!=='string'||!sp.text.trim()||!['member','chair'].includes(sp.role))continue;
   const text=sp.text,speaker=sp.speaker||'',t=stanceSpeechText(sp),key=si+':'+pi;
   const duplicate=sp.sequence!=null?String(sp.sequence)+'|'+stanceNorm(speaker)+'|'+stanceNorm(text):null;
   if(duplicate&&seen.has(duplicate))continue;if(duplicate)seen.add(duplicate);
   const opens=/(?:取(?:り)?扱いについて[、\s]*(?:ご|御)?意見|各会派.{0,40}(?:態度表明|(?:ご|御)意見|取(?:り)?扱い).{0,24}(?:願|伺)|各会派の態度を|意見を求めます)/.test(t);
   const closes=/(?:採決を行|表決を行|起立表決|討論を終|議題に供|審査を終了|結論を出す(?:とのご意見|ことに決定)|お諮りします|挙手をお願い|賛成者(?:多数|少数).{0,100}決定)/s.test(t);
   const chairLabel=sp.role==='chair'||/委員長$/.test(speaker);
   const chair=chairLabel&&(!/副委員長/.test(speaker)||opens||closes);
   const deferred=/(?:次回|次の委員会|明日|後日)/.test(t);
   if(chair&&closes){procedureKeys.add(key);active=false;caucusRound=false;invited='';}
   if(chair&&opens&&!deferred&&!closes){active=true;caucusRound=/各会派|会派ごと|会派の/.test(t);invited='';procedureKeys.add(key);}
   if(chair){
    if(active){
     const end=t.split(/[。\n]/).map(x=>x.trim()).filter(Boolean).at(-1)||'';
     const m=end.match(/^(?:(?:それでは|まず|次に|続いて|では)[、,\s]*)?([^。、「」\n]{1,45}?)からお願い(?:いた)?します$/);
     const short=caucusRound&&end.match(/^(?:続いて|続きまして|次に|まず)[、,\s]+([^。、「」\n]{1,30}?)(?:[、,\s]*(?:お願いします|お願いいたします|願います))?$/);
     const call=caucusRound&&end.match(/^(?:(?:続いて|続きまして|次に|次|まず|では)[、,\s]+)?([^。、「」\n]{1,30}?)[、,\s]*(?:お願いいたします|お願いします|願います)$/);
     const known=m&&/(?:会|党|団|自民|公明|共産|維新|立憲|国民|無所属)/.test(m[1]);
     if((caucusRound&&m)||known||short||call){const label=(m?.[1]||short?.[1]||call?.[1]||'').trim();if(label&&!/(?:委員長|委員|議員|議長)$/.test(label)){invited=label;procedureKeys.add(key);}}
    }
    if(opens||closes||procedureKeys.has(key)||!stancePersonal(t))continue;
   }
   const personal=stancePersonal(t),first=t.split('。',1)[0];
   const named=first.match(/^([^。、\n]{1,60}?(?:党|会|連合|議団|議員団))(?:としては|といたしましては|は)[、,\s]*/)?.[1]||
    first.match(/(?:に対して|に対しまして|に対し|について)[、,\s]*([^。、\n]{1,55}?(?:党|会|連合|議団|議員団))(?:としては|といたしましては|は)[、,\s]*/)?.[1];
   const representation=/(?:我が|当|私どもの|わが)会派として|会派を代表して/.test(first);
   const party=personal?'':(named||invited||(representation?sp.party:'')||'');
   const invitedHere=invited;invited='';
   const pos=stanceDeclaredPosition(t,active);
   if(!pos)continue;
   if(!active&&!named&&!representation&&!personal&&!/^(?:本件|本陳情|本請願|この陳情|この請願)?[、,\s]*(?:不採択|趣旨採択|一部採択|採択|継続(?:審査)?|賛成|反対)(?:を|と|の立場|いたし|します)/.test(first))continue;
   const scope=personal?'personal':(party||representation||invitedHere)?'caucus':'unknown';
   rows.push({party,position:joint?'':pos,speaker,date:session.date,text,source:sp.source||session.source,joint,scope,sessionIndex:si,speechIndex:pi});
  }
 }
 return {rows,procedureKeys};
}
function collectedStances(c){return stanceAnalysis(c).rows;}
function matchedRegisteredStance(sp,session,registered){
 const body=stanceNorm(stanceSpeechText(sp));
 const candidates=registered.filter(x=>x&&x.speaker&&x.text&&(x.position||x.joint)&&x.date===session.date&&stanceNorm(x.speaker)===stanceNorm(sp.speaker)&&
  (stanceNorm(x.text)===stanceNorm(sp.text)||stanceNorm(stanceSpeechText({speaker:x.speaker,role:sp.role,text:x.text}))===body));
 if(!candidates.length)return null;
 return candidates.find(x=>stancePersonal(x.text))||candidates.find(x=>x.party)||candidates[0];
}
function stanceResultOverview(stances){
 const groups=new Map();
 for(const x of stances){
  const party=String(x.party||'').trim(),speaker=String(x.speaker||'').trim();
  const name=party||speaker||'発言者未確認';
  const scope=x.scope==='personal'?'個人の態度表明':party?'会派名あり':x.scope==='caucus'?'会派名未確認':speaker?'表明主体未確定':'発言者未確認';
  const position=x.joint?'一括審議・個別態度未確認':String(x.position||'').trim()||'態度未確認';
  const key=JSON.stringify([scope,name,position,!party&&!speaker?groups.size:null]);
  if(!groups.has(key))groups.set(key,{name,scope,position,speakers:new Set(),dates:new Set()});
  const row=groups.get(key);
  if(party&&speaker&&speaker!==party)row.speakers.add(speaker);
  if(x.date)row.dates.add(String(x.date));
 }
 const body=[...groups.values()].map(r=>'<tr><td style="vertical-align:top;overflow-wrap:anywhere"><strong>'+E(r.name)+'</strong><br><small>'+E(r.scope+(r.speakers.size?' ｜ '+[...r.speakers].join('、'):''))+'</small></td><td style="vertical-align:top;overflow-wrap:anywhere"><strong>'+E(r.position)+'</strong>'+(r.dates.size?'<br><small>'+E([...r.dates].sort().join('、'))+'</small>':'')+'</td></tr>').join('');
 return '<div class="stance-results"><h3>態度表明の結果一覧</h3><table style="table-layout:fixed;width:100%"><thead><tr><th scope="col">会派・議員等</th><th scope="col">表明した態度</th></tr></thead><tbody>'+body+'</tbody></table><p class="muted"><small>収録された態度表明の一覧です。会派名の記録は会派としての正式な決定を保証するものではなく、議決結果から各会派・議員の立場を推定しません。同じ発言者・態度はまとめ、異なる態度は別に表示しています。</small></p></div>';
}
function caseStances(c){
 const registered=Array.isArray(c.stances)?c.stances:[];
 const normalizeStance=text=>String(text||'').normalize('NFKC')
  .replace(/^[○◯◆◎]\s*[^\n　 ]+[　 ]+(?:副)?委員[　 ]*/, '').replace(/\s/g,'');
 const stances=registered.slice();
 for(const row of collectedStances(c)){
  const key=normalizeStance(row.text);
  if(stances.some(existing=>(normalizeStance(existing.text)===key ||
      (row.party && existing.party===row.party && row.date && existing.text?.startsWith(row.date) &&
       row.speaker && normalizeStance(existing.text).startsWith(normalizeStance(row.date+row.speaker.replace(/\s*(?:副委員長|委員長|委員)$/, ''))))) &&
     (!existing.date||existing.date===row.date) &&
     (!existing.party||!row.party||existing.party===row.party||
      (row.source && existing.source===row.source && existing.speaker===row.speaker))))continue;
  stances.push(row);
 }
 const endings=(c.sessions||[]).map(s=>s.speeches?.at(-1)?.text||'');
 const deferred=endings.some(text=>/(?:次回|明日|後日)[^。]{0,45}各会派[^。]{0,45}(?:ご意見|取扱い|態度)/.test(text));
 const withdrawn=endings.some(text=>/取下げを承認することに決定/.test(text));
 const emptyMessage=withdrawn?'収録した審議には、取下げを承認した記録があります。':
  deferred?'収録した審議では、会派の意見聴取を次回以降に行うとしています。後日の態度表明はこの欄で確認できていません。':
  '収録した議事録から、この欄に表示できる態度表明を確認できていません。議事録本文もご確認ください。';
 const stanceHtml=stances.length?'<div class="recordcards">'+stances.map(x=>'<article class="recordcard"><h3>'+E(x.party||x.speaker||'発言者未確認')+'　'+E(x.position||(x.joint?'一括審議の発言':'態度未確認'))+'</h3>'+('<p class="recordtext">'+E(x.text||'発言本文は未収録です。')+'</p>')+(x.date||x.speaker?'<small>'+E([x.date,x.party?x.speaker:''].filter(Boolean).join(' ｜ '))+'</small>':'')+(x.source?link(x.source,'出典'):'')+'</article>').join('')+'</div>':'<p class="muted">'+E(emptyMessage)+'</p>';
 return '<section class="stancebox"><h2>態度表明・関連発言</h2><p class="muted">会派の代表発言と個人の発言は区別して確認してください。会派名が未確認の発言から会派の立場を推定しません。</p>'+(stances.length?stanceResultOverview(stances)+'<h3 style="margin-top:20px">態度表明・関連発言の詳細</h3>':'')+stanceHtml+'</section>';
}
function caseActions(c){
 const url=sharedCaseURL(c);
 const share=[
  ['X','https://twitter.com/intent/tweet?'+new URLSearchParams({url,text:c.title})],
  ['Facebook','https://www.facebook.com/sharer/sharer.php?'+new URLSearchParams({u:url})],
  ['LINE','https://social-plugins.line.me/lineit/share?'+new URLSearchParams({url})]
 ];
 const controls='<section class="case-share-settings no-print" aria-label="共有する表示"><div class="row"><label for="shareCaseView">議事録の表示形式</label><select id="shareCaseView">'+VIEW_MODES.map(([v,t])=>'<option value="'+v+'" '+(v===caseView?'selected':'')+'>'+E(t)+'</option>').join('')+'</select></div><div class="row" role="group" aria-label="議員別発言集計"><strong>議員別発言集計</strong>'+[['show','表示'],['hide','非表示']].map(([v,t])=>'<button type="button" data-case-stats="'+v+'" aria-pressed="'+(caseStats===v)+'">'+t+'</button>').join('')+'</div><p class="muted">共有リンクにこの表示形式と集計の表示・非表示を反映します。非表示でも議事録本文は読めます。</p><div class="row"><button type="button" id="copyShareCase" class="primary">この表示でURLをコピー</button><button type="button" data-case-reset="1">URL指定を解除</button><span id="shareCopyStatus" role="status" aria-live="polite"></span></div></section>';
 return controls+'<div class="row no-print">'+share.map(([name,target])=>link(target,name+' \u3067\u5171\u6709')).join('')+
 '<button type="button" id="caseWord">Word\uff08.docx\uff09</button><button type="button" id="casePdf">PDF\u51fa\u529b</button></div>';
}
function printCase(c){
 const detail=document.querySelector('#caseExportContent');
 const page=detail.cloneNode(true);
 page.querySelectorAll('.no-print,button,select,iframe').forEach(node=>node.remove());
 page.querySelectorAll('details').forEach(node=>node.open=true);
 const frame=document.createElement('iframe');
 frame.title='PDF\u51fa\u529b';
 frame.style.cssText='position:fixed;width:1px;height:1px;left:-100px;border:0';
 const url=sharedCaseURL(c);
 frame.addEventListener('load',()=>{
  const view=frame.contentWindow;
  view.addEventListener('afterprint',()=>frame.remove(),{once:true});
  view.focus();
  view.print();
 },{once:true});
 frame.srcdoc='<!doctype html><html lang="ja"><meta charset="utf-8"><title>'+E(c.title)+'</title>'+
 '<link rel="stylesheet" href="'+E(new URL('style.css',location.href).href)+'">'+
 '<style>@page{size:A4;margin:14mm}body{display:block!important;max-width:none;margin:0;color:#17212d}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}.casehistory .casechat{background:#e8f0f7!important}.casehistory .casechat .right .bubble{background:#d9f6c8!important}.historyrecords{overflow:visible!important}h1,h2,h3{break-after:avoid}p,.bubble{overflow-wrap:anywhere}</style>'+
 '<body>'+page.innerHTML+'<p><a href="'+E(url)+'">\u6848\u4ef6\u30da\u30fc\u30b8</a></p></body></html>';
 document.body.append(frame);
}
function storedZip(files){
 const utf8=new TextEncoder();
 const chunks=[],directory=[];
 let offset=0,centralSize=0;
 const buffer=n=>{const a=new Uint8Array(n);return [a,new DataView(a.buffer)]};
 for(const [path,contents] of Object.entries(files)){
  const name=utf8.encode(path),data=utf8.encode(contents);
  let crc=-1;
  for(const byte of data){
   crc^=byte;
   for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  crc=(crc^-1)>>>0;
  const [local,l]=buffer(30),[entry,e]=buffer(46);
  l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(12,33,true);
  l.setUint32(14,crc,true);l.setUint32(18,data.length,true);l.setUint32(22,data.length,true);l.setUint16(26,name.length,true);
  e.setUint32(0,0x02014b50,true);e.setUint16(4,20,true);e.setUint16(6,20,true);e.setUint16(14,33,true);
  e.setUint32(16,crc,true);e.setUint32(20,data.length,true);e.setUint32(24,data.length,true);
  e.setUint16(28,name.length,true);e.setUint32(42,offset,true);
  directory.push(entry,name);centralSize+=entry.length+name.length;
  chunks.push(local,name,data);offset+=local.length+name.length+data.length;
 }
 const [end,v]=buffer(22),count=Object.keys(files).length;
 v.setUint32(0,0x06054b50,true);v.setUint16(8,count,true);v.setUint16(10,count,true);
 v.setUint32(12,centralSize,true);v.setUint32(16,offset,true);
 return new Blob([...chunks,...directory,end],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'});
}
function caseWord(c){
 const xml=s=>E(String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g,''));
 const size=Math.min(36,Math.max(18,Math.round((Number(caseFont)||16)*1.5)));
 const paragraph=(text,bold=false,style={})=>'<w:p><w:pPr><w:spacing w:after="'+(style.tight?30:120)+'"/>'+
 (style.indent?'<w:ind w:left="'+style.indent+'"/>':'')+
 (bold?'<w:keepNext/>':'')+'</w:pPr><w:r><w:rPr>'+
 (bold?'<w:b/>':'')+
 (style.color?'<w:color w:val="'+style.color+'"/>':'')+
 (style.serif?'<w:rFonts w:ascii="Georgia" w:eastAsia="Yu Mincho"/>':'')+
 '<w:sz w:val="'+(style.size||size)+'"/><w:szCs w:val="'+(style.size||size)+'"/></w:rPr>'+
 String(text??'').split(/\r?\n/).map(x=>'<w:t xml:space="preserve">'+xml(x)+'</w:t>').join('<w:br/>')+'</w:r></w:p>';
 const rows=[paragraph(c.title,true),paragraph([c.org,c.year,numberLabel(c)].join(' / '))];
 const docs=availableBodies(c);
 if(docs.length){
  rows.push(paragraph('\u516c\u5f0f\u672c\u6587PDF',true));
  for(const doc of docs)rows.push(paragraph(pdfAt(doc)));
 }
 rows.push(paragraph('\u5404\u4f1a\u6d3e\u306e\u614b\u5ea6\u8868\u660e\u30fb\u767a\u8a00',true));
 if(!c.stances?.length)rows.push(paragraph('\u4f1a\u6d3e\u5225\u306e\u614b\u5ea6\u8868\u660e\u306f\u672a\u53ce\u9332\u3067\u3059\u3002'));
 for(const s of c.stances||[]){
  rows.push(paragraph([s.party,s.position].filter(Boolean).join(' / '),true));
  if(s.text)rows.push(paragraph(s.text));
  if(s.source)rows.push(paragraph(s.source));
 }
 rows.push(paragraph('\u8b70\u4e8b\u9332\uff08\u53ce\u9332\u7bc4\u56f2\uff09',true));
 if(c.sessions?.some(s=>s.boundary==='partial'))rows.push(paragraph('\u5be9\u67fb\u8a18\u9332\u306e\u629c\u7c8b\u3092\u542b\u307f\u307e\u3059\u3002'));
 const records=caseHistory(c).filter(item=>!hiddenRoles.has(item.role));
 const cells=(text,fill,width)=>'<w:tc><w:tcPr><w:tcW w:w="'+width+'" w:type="dxa"/>'+
 (fill?'<w:shd w:val="clear" w:fill="'+fill+'"/>':'')+'</w:tcPr>'+text+'</w:tc>';
 const table=(body,width=9800)=>'<w:tbl><w:tblPr><w:tblW w:w="'+width+'" w:type="dxa"/>'+
 '<w:tblCellMar><w:top w:w="115" w:type="dxa"/><w:left w:w="145" w:type="dxa"/><w:bottom w:w="115" w:type="dxa"/><w:right w:w="145" w:type="dxa"/></w:tblCellMar></w:tblPr>'+body+'</w:tbl>';
 const tr=(...parts)=>'<w:tr>'+parts.join('')+'</w:tr>';
 const head=item=>paragraph([item.date,item.session,item.party,item.label].filter(Boolean).join(' / '),true);
 const content=item=>paragraph(item.text)+(item.source?paragraph(item.source):'');
 const paint=item=>item.role==='official'?'DAF3CE':item.role==='member'?'DDEDFC':'EDF0F4';
 if(caseView==='line'){
  for(const item of records){
   const message=cells(head(item)+content(item),paint(item),7000);
   const space=cells(paragraph(''),'',2800);
   const center=['chair','procedure','result'].includes(item.role);
   rows.push(table(center?tr(cells(head(item)+content(item),'EDF0F4',9800)):
    item.role==='official'?tr(space,message):tr(message,space)),paragraph(''));
  }
 }else if(caseView==='table'){
  rows.push(table(tr(cells(paragraph('\u65e5\u4ed8',true),'DDEDFC',1800),cells(paragraph('\u767a\u8a00\u8005',true),'DDEDFC',2400),cells(paragraph('\u5185\u5bb9',true),'DDEDFC',5600))+
   records.map(item=>tr(cells(paragraph(item.date),'',1800),cells(paragraph(item.label),'',2400),cells(content(item),'',5600))).join('')));
 }else for(const item of records){
  if(caseView==='cards')rows.push(table(tr(cells(head(item)+content(item),paint(item),9800))),paragraph(''));
  else if(caseView==='chat')rows.push(table(tr(cells(head(item),paint(item),2600),cells(content(item),'',7200))));
  else if(caseView==='compact')rows.push(paragraph([item.date,item.label,item.text,item.source].filter(Boolean).join(' / ')));
  else if(caseView==='timeline'){
   rows.push(paragraph(item.date||'\u65e5\u4ed8\u672a\u78ba\u8a8d',true,{color:'245D88',tight:true}),
    paragraph([item.session,item.label].filter(Boolean).join(' / '),true,{indent:340}),
    paragraph(item.text,false,{indent:340}));
   if(item.source)rows.push(paragraph(item.source,false,{indent:340,tight:true}));
  }else if(caseView==='editorial'){
   rows.push(paragraph(item.label,true,{serif:true,size:size+4,color:'223A53'}),
    paragraph([item.date,item.session,item.party].filter(Boolean).join(' / '),false,{serif:true,tight:true,color:'526477'}),
    paragraph(item.text,false,{serif:true}));
   if(item.source)rows.push(paragraph(item.source,false,{tight:true}));
  }else{
   rows.push(paragraph([item.date,item.session].filter(Boolean).join(' / '),false,{tight:true,color:'526477'}),
    paragraph(item.label,true,{tight:true}),paragraph(item.text,false,{indent:280}));
   if(item.source)rows.push(paragraph(item.source,false,{indent:280,tight:true}));
  }
 }
 rows.push(paragraph(sharedCaseURL(c)));
 const files={
  '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  '_rels/.rels':'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+rows.join('')+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="907" w:right="907" w:bottom="907" w:left="907"/></w:sectPr></w:body></w:document>'
 };
 const objectUrl=URL.createObjectURL(storedZip(files));
 const a=document.createElement('a');
 a.href=objectUrl;
 a.download=(''+c.org+'_'+c.year+'_'+numberLabel(c)+'_'+c.title).replace(/[<>:"/\\|?*\u0000-\u001f]/g,'_').slice(0,100)+'.docx';
 a.click();
 setTimeout(()=>URL.revokeObjectURL(objectUrl),1000);
}
// Count recorded speech turns, not sentences; never infer absence or political affiliation.
function speechCharacterCount(text){return Array.from(String(text??'').replace(/\s/gu,'')).length;}
function emptySpeechMetrics(){return Object.fromEntries(['question','unknown','caucus','personal','stanceUnknown'].map(k=>[k,{count:0,characters:0}]));}
function addMemberSpeechMetrics(row,kind,text){
 if(kind==='procedure')return;
 const bucket=row.metrics[kind];if(!bucket)throw Error('Unknown speech category');
 bucket.count++;bucket.characters+=speechCharacterCount(text);
}
function memberSpeechMetric(row,kinds){return kinds.reduce((a,k)=>({count:a.count+row.metrics[k].count,characters:a.characters+row.metrics[k].characters}),{count:0,characters:0});}
function memberSpeechAverage(row){return row.count?(row.characters/row.count).toLocaleString('ja-JP',{minimumFractionDigits:1,maximumFractionDigits:1}):'—';}
function mergeMemberSpeechMetrics(a,b){for(const k of Object.keys(a.metrics)){a.metrics[k].count+=b.metrics[k].count;a.metrics[k].characters+=b.metrics[k].characters;}return a;}
function memberSpeechMetricTotal(rows){return rows.reduce(mergeMemberSpeechMetrics,{metrics:emptySpeechMetrics()});}
function memberSpeechAggregate(sessions){
 const map=new Map();
 for(const session of sessions)for(const row of session.members){
  const key=String(row.name||'').normalize('NFKC').replace(/\s/g,'');
  if(!key)continue;
  if(!map.has(key))map.set(key,{name:row.name,metrics:emptySpeechMetrics()});
  mergeMemberSpeechMetrics(map.get(key),row);
 }
 const normal=r=>memberSpeechMetric(r,['question','unknown']);
 return [...map.values()].sort((a,b)=>normal(b).characters-normal(a).characters||normal(b).count-normal(a).count||a.name.localeCompare(b.name,'ja'));
}
function chairTurnInvitation(t){
 const s=String(t??'').normalize('NFKC').trim().replace(/\s+/g,'');
 return /^(?:(?:はい|ええ|では|それでは|次に|次|続いて|続きまして|どうぞ|最後|関連|関連ですね|じゃあ|で)[、。,.]+)*(?:[\p{L}\p{N}々ヶ・]{0,24}(?:委員|議員|課長|部長|局長|理事者|室長|担当者))(?:[、,]?(?:どうぞ|お願いします|願います|お願いいたします))?[。.]?$/u.test(s);
}

// Chair is a speaker role, not a speech-content category. Preserve sentence text and order.
// Split at Japanese sentence endings, retaining whitespace and stage directions.
function isChairSpeech(sp){return sp.role==='chair'||(['member','',null,undefined,'unknown'].includes(sp.role)&&/(?:副委員長|委員長|副議長|議長)$/.test(String(sp.speaker||'').normalize('NFKC').replace(/\s/g,'')));}
function chairSentenceProcedure(text){
 const s=String(text).normalize('NFKC').replace(/\s/g,'').replace(/[。.!！?？]+$/,'');
 if(!s)return true;
 if(/^(?:[（(〔【][^）)〕】]*(?:呼ぶ者|発言する者|挙手|回覧|拍手|休憩|再開|異議|なし)[^）)〕】]*[）)〕】])+$/.test(s))return true;
 if(/^(?:午後|午前)?[0-9]+時[0-9]*分?(?:休憩|再開)(?:(?:午後|午前)?[0-9]+時[0-9]*分?(?:休憩|再開))?$/.test(s))return true;
 if(chairTurnInvitation(s)||/^(?:(?:はい|ええ|うん|では|それでは)[、,])?(?:[\p{L}\p{N}々ヶ・]{0,24}(?:副委員長|副議長|委員|議員|課長|部長|局長|室長|理事者))[、,]?(?:どうぞ|よろしいですか)?$/u.test(s))return true;
 if(/^(?:はい|ええ|うん|どうぞ|関連(?:ですか|ですね|で)?|えっ|ご意見として|ご質問として|分かりました|わかりました|ありがとうございました|ありがとうございます|よろしくお願いします|よろしくお願いいたします|よろしい(?:ですか|でしょうか)|いいですか|ございますか|ありますか|ほか(?:に)?(?:よろしいですか|ありますか|ございますか|いかがですか)?|そのように(?:します|いたします|させていただきます)|(?:では|それでは)[、,]?そのように(?:します|いたします|させていただきます))$/.test(s))return true;
 if(/^(?:続いて|続きまして|次に|まず|自民|公明|共産|立憲|維新|国民|無所属|フォーラム|つばさ|フェア民)[、,]?(?:[^\p{P}]{1,22}[、,]?)?(?:から)?(?:お願い(?:いた)?します|願います)$/u.test(s) && /(?:自民|公明|共産|立憲|維新|国民|無所属|フォーラム|つばさ|フェア民|会|党)/.test(s))return true;
 if(/^(?:続いて|続きまして|次に|まず)[、,]?(?:自民(?:・無所属)?|公明|共産|立憲(?:・無所属)?|維新|国民|無所属|フォーラム|つばさ|フェア民)$/.test(s))return true;
 if(/^(?:自民(?:・無所属)?|公明|共産|立憲(?:・無所属)?|維新|国民|無所属|フォーラム|つばさ|フェア民)(?:から)?(?:お願い(?:いた)?します|願います)$/.test(s))return true;
 if(/^(?:賛成者?(?:多数|少数|同数)|全員一致)(?:であります|です|でございます)?$/.test(s))return true;
 if(/^(?:それでは[、,]?)?(?:継続|採決|結論|不採択|採択).{0,30}(?:意見が分かれましたので)?お諮りします$/.test(s))return true;
 // Restrict exclusions to direct operational phrases, not occurrences in policy discussion.
 if(/^(?:(?:はい|では|それでは|なお|次に|続いて|続きまして|まず|これより|以上で|ここで|一旦|本日)[、,]?)?(?:原本を回覧|書記の朗読は省略|陳情書の朗読は省略|朗読は省略|理事者の見解を(?:お願|求め)|委員の皆(?:様|さん)(?:から|、)?(?:ご)?質疑|質疑を(?:お願|終了|行)|ご質疑等?が(?:ござい|あり)|ほかにご質疑|質疑は以上|各会派(?:に|から|の)(?:本陳情の)?(?:取(?:り)?扱い|態度|(?:ご|御)?意見)|採決を(?:行|し)|表決を(?:行|し)|挙手を(?:お願|求め)|起立を(?:お願|求め)|お諮りします|休憩(?:し|に|を|と)|再開(?:し|いた)|開会(?:し|いた)|閉会(?:し|いた)|委員会を(?:再開|休憩|閉会|開会)|朗読が終わりました|説明が終わりました|ご説明を頂きました)/.test(s))return true;
 if(/^(?:なお[、,]?)?審査時間を考慮し[、,].{0,35}朗読は省略/.test(s))return true;
 if(/^(?:次に|続いて|続きまして|それでは|では)[、,]?.{0,450}(?:の審査に入ります|を議題と(?:いた)?します|の審査を(?:行います|始めます)|を一括して審査することでよろしい(?:ですか|でしょうか))$/.test(s))return true;
 if(/^(?:本日については[、,]?)?質疑は前回行っておりますので[、,]?本日はよろしいでしょうか$/.test(s))return true;
 if(/^(?:それでは[、,]?)?本日は継続とし[、,]?次回[、,]?各会派の取(?:り)?扱いを含めた(?:ご|御)?意見を伺います/.test(s))return true;
 if(/^(?:本件|本陳情|本請願)(?:につきまして|について)[、,]?(?:採択|不採択|継続(?:審査)?|結論を出すこと).{0,35}(?:挙手を(?:お願|求め)|起立を(?:お願|求め))/.test(s))return true;
 if(/^(?:(?:はい|それでは|では|続いて|次に|なお)[、,]?)?(?:他|ほか)(?:に|は|の)?(?:ご意見|ご質疑|質問|ご発言)?(?:は|が)?(?:いかが(?:ですか|でしょうか)|よろしい(?:ですか|でしょうか)|ございませんか|ございますか|ありますか|どうですか)$/.test(s))return true;
 if(/^(?:(?:はい|それでは|では)[、,]?)?委員の皆(?:様|さま|さん)(?:から|に|、)?(?:何か)?(?:ご|御)?(?:意見|質疑|発言)(?:が|を|は)?.{0,36}(?:お願い(?:いた)?します|いただきたいと思います|頂きたいと思います|ございますか|ありますか|願います)$/.test(s))return true;
 if(/^(?:(?:はい|それでは|では)[、,]?)?(?:本件.{0,20})?(?:陳情|請願)?の?取(?:り)?扱いについて.{0,30}(?:いかが(?:ですか|でしょうか|いたしましょうか)|(?:お)?伺い(?:ます|たいと思います)|意見を(?:願います|お願いします))$/.test(s))return true;
 if(/^(?:(?:はい|それでは|では)[、,]?)?(?:本件|本陳情|本請願|本日|.{0,6}件の陳情).{0,28}(?:継続(?:審査)?と(?:いたします|します|させていただきます)|一括で審査することで進めたいと思いますが[、,]?よろしいでしょうか)$/.test(s))return true;
 if(/^(?:次に|続いて|続きまして|それでは|では)[、,]?.{0,450}(?:を一括して審査に入ります|を一括して審査することにしたいと思いますが[、,]?よろしいでしょうか|審査を終了するということでよろしいですか|陳情審査を終了します)$/.test(s))return true;
 if(/^(?:いかがでしょうか|いかがですか|ご意見はなしでよろしいですか|特に今日の段階ではご意見はなしでよろしいですか|今継続とございましたが[、,]?よろしいですか)$/.test(s))return true;
 if(/^(?:賛成者?(?:多数|少数|同数)|全員(?:賛成|一致)|よって[、,]?.{0,100}(?:決定しました|決定いたしました)|(?:継続|継続審査)でよろしい(?:ですか|でしょうか)|(?:それでは[、,]?)?(?:本件|本陳情|本請願|以上で).{0,100}審査を終了(?:します|いたします))$/.test(s))return true;
 return false;
}
function chairSentenceKind(text){
 const s=String(text).normalize('NFKC').replace(/\s/g,'');
 if(chairSentenceProcedure(text))return 'procedure';
 // Questions to officials and policy opinions, not merely procedural prompts.
 if(/(?:お聞き|伺いた|お答え|教えて|どう考え|でしょうか|ですかね|なのですか|なんですか|何(?:か|を|が|で)|ど(?:んな|う|ちら|こ|のよう)|と思(?:い|う)|と考え|ご説明|御説明|確認したい|いかが|質問|必要|すべき|してほしい|私(?:のほう|から|は|自身)|分析)/.test(s))return 'question';
 return 'unknown';
}
function chairSpeechParts(text){
 const raw=String(text??'');
 // PDF line breaks may be wrapping, so split only on sentence punctuation or explicit stage directions.
 const chunks=(raw.match(/[^。！？!?]+[。！？!?]*|[。！？!?]+/gu)||[]).flatMap(sentence=>sentence.split(/([\s]*[（(〔【][^）)〕】]*(?:呼ぶ者|発言する者|挙手|回覧|拍手|異議)[^）)〕】]*[）)〕】])/gu).filter(Boolean));
 const parts=[];
 for(const chunk of chunks){
  const kind=chairSentenceKind(chunk);
  if(parts.length&&parts.at(-1).kind===kind)parts.at(-1).text+=chunk;
  else parts.push({kind,text:chunk});
 }
 return parts;
}
function chairSpeechClassification(text){
 const parts=chairSpeechParts(text),ordinary=parts.filter(x=>x.kind!=='procedure');
 // Keep a whole recorded turn as one counted speech; procedural fragments contribute zero characters.
 // Promote unclassified neighbouring sentences only within the same uninterrupted substantive block.
 const grouped=[];
 for(let i=0;i<parts.length;){
  if(parts[i].kind==='procedure'){grouped.push(parts[i++]);continue}
  let j=i;while(j<parts.length&&parts[j].kind!=='procedure')j++;
  const run=parts.slice(i,j);grouped.push({kind:run.some(p=>p.kind==='question')?'question':'unknown',text:run.map(p=>p.text).join('')});i=j;
 }
 const kind=grouped.some(p=>p.kind==='question')?'question':ordinary.length?'chairUnknown':'procedure';
 return {parts:grouped,kind,text:grouped.filter(p=>p.kind==='question').map(p=>p.text).join('')};
}


// Verified Toshima chair turns: source-bound determinations; no change to other councils.
const toshima28Procedure={"215":"それでは、陳情の審査に戻りたいというふうに思います。退場される職員もいますが、7陳情第28号、高際みゆき区長居住マンションの家賃を豊島区の税金で支払っている嫌疑に関する実態解明を求める陳情。陳情文を事務局に朗読していただきます。<PAGE=\"34\">","217":"朗読が終わりました。理事者から説明がございます。","219":"説明が終わりました。質疑を行います。いかがですか。","221":"本部長。","223":"ほかにございますか。","245":"ほかに御質疑ございますか。ないですか。取扱いも含めて御発言願います。","286":"先ほどの、いいですか。","288":"それでは、ほかに御質疑ございますか。","294":"ほかにございますか。","298":"ほかにございますか。","307":"ほかに取扱いも含め御発言をお願いします。","311":"はい。(「不採択ですか、採択」と呼ぶ者あり)採択ですよね。","315":"はい。御意見が出そろいましたので、採決を行います。(「委員長、・・・いいですか。ちょっと発言し忘れちゃったことがありまして、・・・いただけるのであれば」と呼ぶ者あり)","317":"はい。それでは採決に入ります。まず、継続という御主張がございましたので、継続についてお諮りいたしたいと存じます。7陳情第28号については、閉会中の継続審査とすべきものと決定することに賛成の方は挙手を願います。〔賛成者挙手〕","318":"挙手少数ですので、継続は否決されました。森委員、取扱いを改めて。","320":"はい。分かりました。それでは、採決に入りますので、よろしいですか。退席されますか。〔森委員退席〕","321":"それでは、採決に入ります。7陳情第28号について、採択することに賛成の方は挙手を願います。〔賛成者挙手〕","322":"挙手少数と認めます。よって、7陳情第28号は、不採択とすべきものと決定いたしました。"};
const toshimaProcedureFragments=new Set(["理事者から説明があります。","挙手多数と認めます。","挙手少数と認めます。","異議なしと認めます。","────────────────────────────────────────","理事者から説明がございます。","御苦労さまでした。","2件一括して理事者から説明があります。","挙手少数ですので、継続は否決されました。","続いて、理事者から説明がございます。","はい、ありがとうございます。","はい、ありがとうございました。","お疲れさまでした。","<PAGE=\"36\">","ほかに御質疑ございますか。","続いて、理事者から説明があります。","2件一括して理事者から説明がございます。","それでは、理事者から説明がございます。","それでは、このまま質疑を続けさせていただきます。","3件一括して理事者より説明がございます。","<PAGE=\"17\">"]);
function chairSpeechForCase(t,c,s,sp){
 const result=chairSpeechClassification(t);
 if(c.org!=='豊島区'&&c.id!=='pet-5fe2cfa37de7968c5b950441')return result;
 const normalize=x=>String(x).normalize('NFKC').replace(/\s/g,'');
 if(c.id==='pet-5fe2cfa37de7968c5b950441'&&s.meeting_id==='R071002B03'&&normalize(sp.speaker)==='高橋佳代子委員長'&&toshima28Procedure[sp.sequence]===normalize(t))return {parts:[{kind:'procedure',text:t}],kind:'procedure',text:''};
 const parts=result.parts.map(p=>p.kind==='unknown'&&toshimaProcedureFragments.has(normalize(p.text))?{...p,kind:'procedure'}:p);
 return {parts,kind:parts.some(p=>p.kind==='question')?'question':parts.some(p=>p.kind==='unknown')?'chairUnknown':'procedure',text:parts.filter(p=>p.kind==='question').map(p=>p.text).join('')};
}

function memberSpeechSummary(c){
 const rows=[],sessions=Array.isArray(c.sessions)?c.sessions:[];
 const council=O.find(o=>String(o.id)===councilId(c));
 const noCaucus=c.caucus_system==='none'||c.caucus_system===false||council?.caucus_system==='none'||council?.caucus_system===false;
 const analysis=stanceAnalysis(c),stanceBySpeech=new Map(analysis.rows.map(x=>[x.sessionIndex+':'+x.speechIndex,x]));
 const registered=Array.isArray(c.stances)?c.stances:[];
 const norm=v=>String(v||'').normalize('NFKC').replace(/\s/g,'');
 const identity=v=>norm(v);

 for(const [si,session] of sessions.entries()){
  if(!session||!Array.isArray(session.speeches))continue;
  const map=new Map();
  const get=(name,role='')=>{const key=identity(name);if(!key||/^(?:委員|議員|議長|委員長|副委員長|副議長|発言者未確認|不明|名無し)$/.test(norm(name)))return null;if(!map.has(key))map.set(key,{name:String(name),role,procedure:0,caucus:0,personal:0,question:0,unknown:0,stanceUnknown:0,chairUnknown:0,total:0,metrics:emptySpeechMetrics(),attendance:false});return map.get(key)};
  // Only explicitly verified meeting attendance records are accepted, not membership rosters.
  const roster=session.attendance;
  const rosterVerified=roster?.verified===true&&roster.scope==='meeting'&&Array.isArray(roster.present)&&typeof roster.source==='string'&&!!safe(roster.source);
  if(rosterVerified)for(const person of roster.present){if(person&&typeof person.name==='string'&&['member','chair','vice_chair','speaker','deputy_speaker'].includes(person.role)){const row=get(person.name,person.role);if(row)row.attendance=true}}
  const seen=new Set();let unidentified=0;
  for(const [pi,sp] of session.speeches.entries()){
   if(!sp||(!['member','chair'].includes(sp.role)&&!isChairSpeech(sp))||typeof sp.text!=='string'||!sp.text.trim())continue;
   const key=sp.sequence!=null?String(sp.sequence)+'|'+norm(sp.speaker)+'|'+norm(sp.text):null;if(key&&seen.has(key))continue;if(key)seen.add(key);
   const row=get(sp.speaker,sp.role);if(!row){unidentified++;continue}
   const t=speechDisplayText({label:sp.speaker,role:sp.role,text:sp.text}).trim();
   const chair=isChairSpeech(sp);
   const position=/(?:不採択|趣旨採択|一部採択|採択|継続審査)(?:を(?:求め|主張|お願い)|と(?:いたし|します|考え)|で(?:お願い|結構))|(?:賛成|反対)(?:いたし|します|の立場)/.test(t);
   const representation=/(?:我が|当|私どもの|わが)会派として|会派を代表して|^(?:[^。\n、]{2,42}(?:党|会|連合|議団))(?:としては|は)[、,]/.test(t);
   const personal=/(?:私個人(?:として)?|個人として|私として|私自身(?:として)?)(?:は|の|[、,])/.test(t);
   const substantive=/(?:お聞き|伺いた|質問|教えて|お答え|どう考え|でしょうか|と思います|と考えます|ご説明|御説明|確認したい|いかが)/.test(t);
   const evidence=stanceBySpeech.get(si+':'+pi)||matchedRegisteredStance(sp,session,registered);
   let kind='unknown',metricText=t;
   if(evidence){
    const individual=personal||evidence.scope==='personal'||noCaucus;
    kind=individual?'personal':evidence.scope==='caucus'||evidence.party?'caucus':'stanceUnknown';
   }else if(chair){
    const classified=chairSpeechForCase(t,c,session,sp);
    kind=classified.kind;metricText=classified.text;
   }else if(analysis.procedureKeys.has(si+':'+pi))kind='procedure';
   else if(!position&&!representation&&substantive)kind='question';
   row[kind]++;row.total++;if(kind!=='chairUnknown')addMemberSpeechMetrics(row,kind,metricText);
  }
  rows.push({date:session.date||'日付未確認',committee:session.committee||'',source:session.source||'',rosterSource:rosterVerified?roster.source:'',rosterVerified,joint:!!session.joint||(session.joint_case_ids||[]).length>1,partial:session.boundary==='partial'||session.edition==='draft'||/抜粋|未定稿/.test(session.committee||''),members:[...map.values()],unidentified});
 }
 return {rows,noCaucus};
}
function memberSpeechSummaryView(c){
 const summary=memberSpeechSummary(c),rows=summary.rows,aggregate=memberSpeechAggregate(rows);
 const ordinary=['question','unknown'],stances=['caucus','personal','stanceUnknown'];
 const cols=[['procedure','議事進行'],...(!summary.noCaucus?[['caucus','会派態度表明']]:[]),['personal','個人態度表明'],['stanceUnknown','態度表明・主体未確定'],['question','質問・意見等'],['unknown','分類未確定'],['chairUnknown','委員長等・内容未確定'],['total','全発言回数（参考）']];
 const fmt=n=>Number(n).toLocaleString('ja-JP');
 const cell=(n,cls='')=>'<td'+(cls?' class="'+cls+'"':'')+' style="text-align:center;font-variant-numeric:tabular-nums">'+E(n)+'</td>';
 const numberHead=label=>'<th scope="col" style="text-align:center">'+E(label)+'</th>';
 const metricHead=['対象発言回数','総発言文字数','平均文字数／発言'].map(numberHead).join('');
 const metricCells=(m,kinds)=>{const x=memberSpeechMetric(m,kinds);return cell(fmt(x.count),'speech-count')+cell(fmt(x.characters),'speech-characters')+cell(memberSpeechAverage(x),'speech-average')};
 const totalRow=(members,kinds)=>'<tr class="speech-grand-total"><th scope="row">全議員合計</th>'+metricCells(memberSpeechMetricTotal(members),kinds)+'</tr>';
 const ordinaryTable=members=>'<div class="tablewrap"><table><thead><tr><th scope="col">議員名・役職</th>'+metricHead+'</tr></thead><tbody>'+members.map(m=>'<tr><th scope="row">'+E(m.name)+'</th>'+metricCells(m,ordinary)+'</tr>').join('')+totalRow(members,ordinary)+'</tbody></table></div>';
 const stanceTable=members=>{const total=memberSpeechMetricTotal(members),parts=m=>(!summary.noCaucus?cell(fmt(m.metrics.caucus.count),'stance-caucus-count'):'')+cell(fmt(m.metrics.personal.count),'stance-personal-count')+cell(fmt(m.metrics.stanceUnknown.count),'stance-unknown-count');return '<div class="tablewrap"><table><thead><tr><th scope="col">議員名・役職</th>'+(!summary.noCaucus?numberHead('会派代表（回）'):'')+['個人（回）','主体未確定（回）','態度表明合計回数','態度表明総文字数','平均文字数／発言'].map(numberHead).join('')+'</tr></thead><tbody>'+members.map(m=>'<tr><th scope="row">'+E(m.name)+'</th>'+parts(m)+metricCells(m,stances)+'</tr>').join('')+'<tr class="speech-grand-total"><th scope="row">全議員合計</th>'+parts(total)+metricCells(total,stances)+'</tr></tbody></table></div>'};
 const overview=aggregate.length?'<section class="member-speech-total"><h3>通常発言・全収録会議の総合計</h3>'+ordinaryTable(aggregate)+'</section><section class="member-stance-total"><h3>態度表明・全収録会議の別枠集計</h3>'+stanceTable(aggregate)+'</section>':'';
 const sections=rows.map(s=>'<section class="member-session-summary"><h3>'+E(s.date)+'　'+E(s.committee)+'</h3>'+notice(s.rosterVerified?'公式の会議当日出席者情報を使用。個別案件の審査時点の在席は未確認です。':'出席者名簿は未収録です。発言者を確認できた議員のみ掲載し、欠席は推定しません。')+(s.joint?notice('共同審査の収録発言を含みます。個別案件だけの発言数ではありません。'):'')+(s.partial?notice('未定稿または部分収録の集計です。'):'')+(s.members.length?'<h4>会議別発言回数（分類内訳）</h4><div class="tablewrap"><table><thead><tr><th>議員名・役職</th>'+cols.map(x=>numberHead(x[1])).join('')+'</tr></thead><tbody>'+s.members.map(m=>'<tr><th scope="row">'+E(m.name)+(m.attendance?'（当日出席確認）':'')+'</th>'+cols.map(x=>cell(fmt(m[x[0]]))).join('')+'</tr>').join('')+'<tr><th>合計</th>'+cols.map(x=>cell(fmt(s.members.reduce((n,m)=>n+m[x[0]],0)))).join('')+'</tr></tbody></table></div><h4>通常発言（議事進行・態度表明を除く）</h4>'+ordinaryTable(s.members)+'<h4>態度表明（別枠）</h4>'+stanceTable(s.members):notice('氏名を確認できた議員の収録発言はありません。'))+(s.unidentified?notice('氏名未確認の議員・議事進行発言：'+s.unidentified+'回（個人集計外）'):'')+'<p>'+link(s.source,'公式議事録')+(s.rosterSource?'　'+link(s.rosterSource,'公式出席者出典'):'')+'</p></section>').join('');
 return '<section class="panel member-speech-summary"><h2>出席議員・議員別発言集計</h2>'+notice('収録された発言記録単位の自動集計です。理事者・事務局職員は対象外です。発言量は活動の一側面で、質・政策への貢献を直接評価する指標ではありません。')+(rows.length?notice('通常発言の回数・文字数・平均から、議事進行と態度表明（会派代表・個人・主体未確定）を除外します。態度表明は別枠で集計し、通常発言と重複計上しません。一般議員の分類未確定の発言は通常発言に含めます。委員長・議長等は発言内容で分類し、質問・意見を含む発言は原記録1回として議事進行部分の文字数を除外します。質問・意見と確認できない委員長等の発言は内容未確定として別枠にし、通常発言の集計に含めません。発言者見出し（判別できるもの）・空白・改行を除き、句読点は1文字と数えます。平均は小数第1位、対象0回は「—」です。自動分類には誤判定の可能性があります。総合計は表記が一致する議員ごとの収録会議合計です。共同審査・部分収録は各会議の注記をご確認ください。'):'')+overview+(sections||notice('議事録未収録のため、出席者・発言回数・文字数は未確認です。'))+'</section>';
}
function detail(){const c=C.find(x=>x.id===params().get('id'));if(!c){main.innerHTML=notice('案件が見つかりません');return}const ids=lastResults.includes(c.id)?lastResults:sortCases(C.filter(x=>x.org===c.org)).map(x=>x.id),i=ids.indexOf(c.id);const body=providedBodyImages(c)+embeddedBody(c)+caseStances(c)+historyView(c)+'<details><summary>公式PDF・関連資料</summary>'+pdfMarkup(c)+'</details>'+(caseStats==='show'?memberSpeechSummaryView(c):'');main.innerHTML='<div class="row between"><a href="#'+E(previousSearch)+'" data-back="1">‹ 元の一覧へ</a><div class="row">'+(i>0?'<a href="#case?id='+E(ids[i-1])+'">‹ 前の案件</a>':'')+'<small>'+(i+1)+' / '+ids.length+'</small>'+(i<ids.length-1?'<a href="#case?id='+E(ids[i+1])+'">次の案件 ›</a>':'')+'</div></div><section id="caseExportContent" class="panel" style="margin-top:14px"><small>'+E(c.org+'議会　｜　'+c.year+'年　｜　'+numberLabel(c))+'</small><h1 style="margin-top:8px">'+E(c.title)+'</h1><div class="row no-print"><button data-save="'+E(c.id)+'">'+(saved.includes(c.id)?'★ 保存済み':'☆ 調査リストへ')+'</button><button id="copy">引用・URLコピー</button></div>'+caseActions(c)+body+'</section>';document.querySelector('#caseWord').onclick=()=>caseWord(c);document.querySelector('#casePdf').onclick=()=>printCase(c);document.querySelector('#copyShareCase').onclick=async()=>{const url=sharedCaseURL(c);try{await navigator.clipboard.writeText(url);const status=document.querySelector('#shareCopyStatus');if(status)status.textContent='コピーしました'}catch{prompt('共有URLをコピーしてください',url)}};document.querySelector('#copy').onclick=async()=>{const t=c.org+'議会 '+c.year+'年 '+numberLabel(c)+' '+c.title+'\n'+c.source+'\n'+sharedCaseURL(c);try{await navigator.clipboard.writeText(t)}catch{prompt('コピーしてください',t)}}}
function stats(){main.innerHTML=header('統計・比較','取得済み一覧の集計。総受理件数とは異なります。')+metrics()+panel('年度別登録件数',[2022,2023,2024,2025,2026].map(y=>'<h3>'+y+'年</h3>'+unique(C.map(c=>c.org)).sort().map(o=>{const n=C.filter(c=>c.year===y&&c.org===o).length;return '<div class="row" style="margin:8px 0"><span style="width:70px">'+o+'</span><div class="bar"><i style="width:'+n/80*100+'%"></i></div><a href="#search?org='+encodeURIComponent(o)+'&year='+y+'">'+n+'件</a></div>'}).join('')).join(''))+notice('類似案件の自動判定は未整備です。')}
function coverage(){const counts=regionCounts();main.innerHTML=header('収集状況','組織登録数と案件取得済み組織数を分離して表示')+metrics()+panel('地域別登録・案件取得状況',prefs.map(p=>{const a=O.filter(o=>o.pref===p);if(!a.length)return '';const n=a.filter(o=>(counts.get(String(o.id))?.count||0)>0).length;return '<div class="entry"><a href="'+E(regionURL(p))+'">'+E(p)+'</a><p><a href="'+E(regionURL(p,'all'))+'">組織登録 '+a.length+'</a>　／　<a href="'+E(regionURL(p,'acquired'))+'">案件取得済み '+n+'</a>　／　<a href="'+E(regionURL(p,'missing'))+'">案件未取得 '+(a.length-n)+'</a></p></div>'}).join(''))+panel('取得対象年','<p>'+unique(C.map(c=>c.org)).map(o=>E(o)+'：'+unique(C.filter(c=>c.org===o).map(c=>String(c.year))).sort().join('・')+'年').join('<br>')+'</p>')+notice('全国の総受理件数・網羅率は未確定です。')}

let renderGeneration=0;
async function render(){
 const generation=++renderGeneration;
 try {
  if(route()==='case'){
   const id=params().get('id');
   main.textContent='案件データ読み込み中…';
   // A direct case link needs only its verified shard and detail, not every council.
   const c=await window.seiganLoader.detail(id);
   if(generation!==renderGeneration)return;
   if(c){await preparePDFPageIndex();if(generation!==renderGeneration)return;registerPDF(c);registerCaseCoverage(c)}
   const k=location.hash;if(detailRouteKey!==k){detailRouteKey=k;selectedBodyPDF=0;bodyPageOverride=null;if(validSetting(params(),'view',caseViewValid))detailTab='表示切替';else detailTab=c&&bodyPDF(c)?'本文・原本':c&&recordInfo(c).speeches?'表示切替':'基本情報'}const display=resolveCasePresentation();caseView=display.view;caseStats=display.stats;
  }else{
   if(!coverageReady)await prepareCoverage();if(pdfRows.size!==C.length)await preparePDFs();
  }
  if(route()!=='case')detailRouteKey='';if(generation===renderGeneration){renderNow();main.insertAdjacentHTML('afterbegin',modeBar()+minutesQuickLinks())}
 }catch(e){
  if(generation!==renderGeneration)return;
  main.replaceChildren();
  const p=document.createElement('p');p.textContent='データ読み込みに失敗しました。'+e.message;
  const b=document.createElement('button');b.textContent='再試行';b.onclick=()=>render();main.append(p,b);
 }
}

function renderNow(){const r=route();if(r==='my'||(r==='search'&&params().get('mine')==='1'))browseMode='mine';else if(r==='home'||r==='search')browseMode='all';writeLocal(MODE_KEY,browseMode);document.querySelector('#nav').innerHTML=nav.map(([k,i,t])=>'<a href="#'+k+'" class="'+(k===r?'active':'')+'"><span>'+i+'</span>'+t+'</a>').join('');document.querySelector('#nav').insertAdjacentHTML('afterbegin','<a class="minutes-nav '+(r==='search'&&params().get('record')==='minutes'?'active':'')+'" href="#search?'+(browseMode==='mine'?'mine=1&':'')+'record=minutes"><span>▤</span>議事録が読める案件</a>');document.querySelector('#bottom').innerHTML=nav.filter(x=>['my','home','search','orgs','about'].includes(x[0])).map(([k,i,t])=>'<a href="#'+k+'">'+i+'<br>'+t+'</a>').join('');if(r==='my')myHome();else if(r==='home')home();else if(r==='search')search();else if(r==='orgs')orgs();else if(r==='org')org();else if(r==='case')detail();else if(r==='stats')stats();else if(r==='coverage')coverage();else if(r==='topics')main.innerHTML=header('政策分野')+panel('件名キーワードによる分類','<div class="chips">'+Object.keys(topics).map(t=>'<button data-topic="'+E(t)+'">'+E(t)+'</button>').join('')+'</div>'+notice('暫定分類です。本文を解析した分類ではありません。'));else if(r==='updates')main.innerHTML=header('新着・更新')+panel('2026年の掲載案件',sortCases(C).filter(c=>c.year===2026).slice(0,30).map(entry).join(''))+notice('掲載日・更新履歴の検証は未実施です。');else if(r==='schedule')main.innerHTML=header('審査予定')+notice('審査予定データは未取得です。');else if(r==='saved')main.innerHTML=header('調査リスト')+panel('保存した案件　'+saved.length+'件',C.filter(c=>saved.includes(c.id)).map(c=>entry(c)+'<button data-save="'+E(c.id)+'">削除</button>').join('')||'<p>保存した案件はありません。</p>');else main.innerHTML=header('利用案内')+panel('SEIGAN DB','<p>全国請願・陳情データベース（内部検証版）</p><p>運営：羽田ゆきまさ報道局</p><p>収集情報は公式資料に基づきます。取得範囲の違いにご注意ください。</p>');}
document.addEventListener('click',e=>{const a=e.target.closest('a,button');if(!a)return;const x=a.dataset;if(x.scope!==undefined){if(['大田区','千代田区'].includes(x.scope))go('search',{org:x.scope});else if(x.scope==='全国すべて')go('search');else if(x.scope==='東京23区')go('orgs',{pref:'東京都'});else go('orgs');}if(x.topic)go('search',{topic:x.topic});if(x.pref!==undefined)go('orgs',x.pref?{pref:x.pref}:{});if(x.orgid)go('org',{id:x.orgid});if(x.save)toggleSave(x.save);if(x.caseview)setCasePresentation('view',x.caseview);if(x.caseStats)setCasePresentation('stats',x.caseStats);if(x.caseReset)setCasePresentation('reset');if(x.tab){detailTab=x.tab;render()}if(x.preview&&research){e.preventDefault();chosen=x.preview;const y=scrollY;render();scrollTo(0,y);return}if(a.getAttribute('href')?.startsWith('#case')&&route()!=='case'){previousSearch=location.hash.slice(1)||'home';listPosition=scrollY;detailTab='表示切替'}if(x.back){setTimeout(()=>scrollTo(0,listPosition||0),0)}});
document.addEventListener('change',e=>{if(e.target.id==='shareCaseView')setCasePresentation('view',e.target.value)});
document.querySelector('#menu').onclick=()=>{if(innerWidth<=700||document.body.classList.contains('mobile'))document.querySelector('#sidebar').classList.toggle('open');else document.body.classList.toggle('collapsed')};
document.querySelector('#mode').onclick=()=>{const b=document.body;if(b.classList.contains('mobile')){b.classList.remove('mobile');b.classList.add('desktop')}else{b.classList.remove('desktop');b.classList.add('mobile')}};
document.querySelector('#size').onclick=()=>document.body.classList.toggle('large');
window.addEventListener('hashchange',()=>{document.querySelector('#sidebar').classList.remove('open');render();scrollTo(0,0)});if(!location.hash&&browseMode==='mine')history.replaceState(null,'','#my');render();
(function(){const st=document.createElement('style');st.textContent='.browse-modes{display:flex;gap:8px;margin:0 0 18px;padding:5px;background:#e0e8f1;border-radius:10px}.browse-modes a{flex:1;padding:12px 8px;text-align:center;border-radius:7px;font-weight:700;color:#173553}.browse-modes a[aria-current]{background:#173553;color:white}.browse-modes a[aria-current] small{color:#e0e8f1}.my-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px}.my-council{background:white;border:1px solid #d8e0e8;border-radius:10px;padding:16px;min-width:0}.my-council h2{margin:0}.my-hero h1{margin:0}.my-picker{display:grid;grid-template-columns:1fr 1fr auto;gap:8px;align-items:end}.my-picker label{grid-row:1;font-size:13px;font-weight:600}.my-picker input,.my-picker select{grid-row:2;min-width:0;width:100%;padding:10px;border:1px solid #9cacc0;border-radius:6px;background:white}.my-picker button{grid-row:2}.my-picker button:disabled{opacity:.5;cursor:not-allowed}.my-link,.my-years a{display:inline-block;border:1px solid #d8e0e8;border-radius:6px;padding:7px 10px}.my-years{margin:12px 0}.my-years a{font-size:12px}@media(max-width:700px){.my-picker{grid-template-columns:1fr}.my-picker label,.my-picker input,.my-picker select,.my-picker button{grid-row:auto}.my-grid{grid-template-columns:1fr}.browse-modes a{font-size:14px}}';document.head.append(st)})();

(function(){const st=document.createElement('style');st.textContent='.case-list{display:grid;gap:12px}.case-list-card{border:1px solid #d8e0e8;border-radius:10px;padding:15px;background:#fff}.case-list-card.selected{background:#e8f0f8}.case-list-card .resulttitle{display:block;font-size:17px;font-weight:750;line-height:1.65;margin:10px 0;color:#173553;overflow-wrap:anywhere}.case-open{display:inline-block;font-size:13px;font-weight:650;margin-top:6px}.result-chip{display:inline-block;padding:4px 9px;border-radius:5px;font-size:12px;font-weight:700;background:#e9eef3;color:#334b63}.result-chip.positive{background:#e1f2e7;color:#146038}.result-chip.negative{background:#fbe5e5;color:#9c2424}.result-chip.pending{background:#fff0d4;color:#805000}.entry a{font-weight:750;font-size:16px}.chatlabel{font-size:14px;font-weight:800}.chatitem.role-member .bubble{border-left:4px solid #3978a6}.chatitem.role-official .bubble{border-right:4px solid #458448;background:#d5efcc}.chatitem.role-chair .bubble,.chatitem.role-procedure .bubble{background:#eef1f4;color:#354a60}.chatitem.role-result .bubble{background:#fff0d4;border:1px solid #d3af70;font-weight:700}.chatitem.role-document .bubble{background:#e6eef9;border-left:4px solid #43698e}.bubble{line-height:1.85}.recordcard h3,.dialogrecord h3,.caseminutes h3{font-weight:800}.recordmeta{font-weight:600}.casehistory .viewtools{background:#f3f6fa}@media(max-width:700px){.case-list-card{padding:12px}.case-list-card .resulttitle{font-size:16px}.chatlabel{font-size:13px}}';document.head.append(st)})();

(function(){const st=document.createElement('style');st.textContent='.list-controls{padding:12px;background:#f2f5f8;border-radius:8px;margin:12px 0;display:grid;gap:9px}.list-controls button[aria-pressed=true]{background:#173553;color:#fff;font-weight:700}.list-legend{display:flex;flex-wrap:wrap;gap:6px}.record-availability{display:inline-block;font-size:12px;font-weight:750;padding:4px 8px;border-radius:4px;background:#e7eaee;color:#435362}.record-availability.minutes{background:#d5efdf;color:#17643b}.record-availability.history{background:#dcecff;color:#1c558d}.coverage-card{--record-color:#85909b;--record-bg:#f2f4f6;overflow-wrap:anywhere}.coverage-card.level-minutes{--record-color:#25804c;--record-bg:#e9f7ee}.coverage-card.level-history{--record-color:#3479bc;--record-bg:#edf5ff}.coverage-card.mode-background{background:var(--record-bg);border-color:var(--record-color)}.coverage-card.mode-stripe,.coverage-card.mode-large,.coverage-card.mode-detail{border-left:6px solid var(--record-color)}.coverage-card.mode-large.level-minutes{padding:22px;background:var(--record-bg);border:2px solid var(--record-color)}.coverage-card.mode-large.level-minutes .resulttitle{font-size:21px}.coverage-card.mode-compact{padding:9px 12px;border-left:4px solid var(--record-color)}.coverage-card.mode-compact .resulttitle{font-size:15px;margin:4px 0}.coverage-card.mode-compact .record-description{font-size:11px}.record-description{font-size:12px;font-weight:650;color:#435362;margin:6px 0}.level-minutes .record-description{color:#17643b}.record-grid,.record-counts{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin:8px 0}.record-grid span{font-size:12px;background:#edf0f3;padding:8px 4px;border-radius:4px;text-align:center}.record-grid .yes{background:#dcefe4;color:#17643b;font-weight:700}.record-grid .no{color:#536579}.record-counts{grid-template-columns:repeat(2,1fr)}.record-counts strong{font-size:24px;color:#17643b}.coverage-group{display:grid;gap:8px;margin-bottom:16px}.coverage-group h3{margin:8px 0}.coverage-card .row{flex-wrap:wrap}.my-grid .coverage-card{margin-top:8px}@media(max-width:700px){.record-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.list-controls .chips button{flex:1 1 40%}.coverage-card.mode-large.level-minutes{padding:14px}.coverage-card.mode-large.level-minutes .resulttitle{font-size:18px}}';document.head.append(st)})();

(function(){const st=document.createElement('style');st.textContent='.minutes-quick{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:12px 15px;background:#e8f5ec;border:1px solid #a4cdb1;border-radius:9px;margin:0 0 16px}.minutes-quick-main{display:inline-flex;gap:12px;align-items:center;background:#17643b;color:white;padding:10px 15px;border-radius:6px;font-weight:750}.minutes-quick-main:hover{background:#114d2c;color:white}.minutes-quick-main strong{white-space:nowrap}.minutes-quick-back{font-weight:650;color:#17643b}.minutes-quick small{color:#365c45}.minutes-nav{font-weight:700!important;color:#17643b!important}@media(max-width:700px){.minutes-quick-main{width:100%;justify-content:space-between}.minutes-quick{padding:10px}}';document.head.append(st)})();

(function(){const st=document.createElement('style');st.textContent='.official-pdfs{display:grid;gap:8px;margin:12px 0}.pdf-item{display:grid;gap:4px}.pdf-item a{display:inline-block;border:1px solid #95b8dc;background:#eef6ff;color:#18578d;border-radius:5px;padding:7px 10px;font-weight:700;font-size:13px;overflow-wrap:anywhere}.pdf-item small{color:#536579}.compact-pdfs{display:flex;flex-wrap:wrap;gap:5px;margin:8px 0}.compact-pdfs .pdf-item a{padding:5px 8px}.pdf-unavailable{color:#8a4141;font-size:12px}.mode-compact .compact-pdfs .pdf-item a{font-size:11px;padding:3px 5px}';document.head.append(st)})();
(function(){const st=document.createElement('style');st.textContent='.pdf-embed-section{margin:12px 0 22px;border:1px solid #c6d3e0;border-radius:8px;padding:12px;background:#fff}.pdf-embed-section h3{margin:0}.pdf-embed-section .row{flex-wrap:wrap}.pdf-embed-section .row a{padding:8px 12px;border-radius:6px;background:#174e7b;color:#fff;font-weight:700}.pdf-embed-frame{display:block;width:100%;height:max(1600px, calc(100vw * 1.55 + 160px));border:1px solid #bcc9d5;background:#f0f2f5;margin-top:12px}.pdf-fallback{font-size:13px;margin:9px 0 0}@media(max-width:700px){.pdf-embed-section{padding:8px}.pdf-embed-frame{height:max(850px, calc(100vw * 1.65 + 140px));min-height:850px}}';document.head.append(st)})();
(function(){const st=document.createElement('style');st.textContent='.pdf-page-controls{margin-top:10px;flex-wrap:wrap}.pdf-page-controls button{padding:7px 10px}.pdf-page-controls small{color:#536579}';document.head.append(st)})();
(function(){const st=document.createElement('style');st.textContent='.case-share-settings{margin:14px 0;padding:12px;border:1px solid #b8c7d7;border-radius:8px;background:#f4f7fa;display:grid;gap:8px}.case-share-settings .row{flex-wrap:wrap;gap:8px}.case-share-settings p{margin:0;font-size:13px}.case-share-settings select{max-width:100%;min-height:40px;padding:6px;border:1px solid #95a7b8;border-radius:5px;background:#fff;color:#17212d}.case-share-settings button[aria-pressed=true]{background:#173553;color:#fff;font-weight:700}.case-share-settings button{min-height:40px}.case-share-settings #shareCopyStatus{font-size:13px;color:#17643b}@media(max-width:700px){.case-share-settings .row{align-items:center}.case-share-settings select{min-width:0}}';document.head.append(st)})();
