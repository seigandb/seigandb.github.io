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
 if(Object.keys(data).length===C.length&&C.every(c=>Object.hasOwn(data,c.id)&&data[c.id].revision===index.files[loader.lookup[c.id].detail||loader.lookup[c.id].shard]?.sha256&&['minutes','history','basic'].includes(data[c.id].level)&&Number.isInteger(data[c.id].speeches)&&Number.isInteger(data[c.id].sessions))){for(const c of C)coverageRows.set(c.id,data[c.id]);coverageReady=true;return}
 }
 const bounded=async(items,fn)=>{let i=0;await Promise.all(Array.from({length:Math.min(8,items.length)},async()=>{while(i<items.length)await fn(items[i++])}))};
 await bounded(index.shards,async sh=>{const data=await loader.file(sh.path);for(const c of data.cases){const events=Array.isArray(c.events)&&c.events.some(t=>typeof t==='string'&&t.trim());coverageRows.set(c.id,{level:events?'history':'basic',speeches:0,sessions:0,events})}});
 await bounded(Object.entries(loader.lookup).filter(([id,v])=>v.detail),async ([id,v])=>{const d=await loader.file(v.detail);if(d.case_id!==id)throw Error('detail identity mismatch');const sessions=(d.fields.sessions||[]).map(x=>(x.speeches||[]).filter(t=>typeof t.text==='string'&&t.text.trim())).filter(x=>x.length);const n=sessions.reduce((a,x)=>a+x.length,0);const old=recordInfo({id});coverageRows.set(id,{level:n?'minutes':old.level,speeches:n,sessions:sessions.length,events:old.events,draft:(d.fields.sessions||[]).some(x=>x.edition==='draft'),joint:(d.fields.sessions||[]).some(x=>x.joint===true)})});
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
 const counts=recordCoverageSummary(c,mode);
 return '<article class="case-list-card coverage-card mode-'+mode+' level-'+i.level+(chosen===c.id?' selected':'')+'" data-record-level="'+i.level+'" data-case-id="'+E(c.id)+'"><div class="row between">'+meta+statusBadge(c)+'</div>'+title+titleMinutesBadges(c)+counts+extra+'<div class="row between">'+resultTag(c)+'<small>'+E(c.committee||'委員会未確認')+'</small>'+save+'</div>'+pdfMarkup(c,true)+read+'</article>';
}
function renderCaseList(rows){if(listMode==='group'){return '<div class="case-list grouped">'+['minutes','history','basic','unknown'].map(l=>{const a=rows.filter(c=>recordInfo(c).level===l);return a.length?'<section class="coverage-group"><h3>'+coverageLabel[l]+' ('+a.length+'件・表示中)</h3>'+a.map(c=>coverageCard(c,'stripe')).join('')+'</section>':''}).join('')+'</div>'}return '<div class="case-list">'+rows.map(c=>coverageCard(c)).join('')+'</div>'}
document.addEventListener('click',e=>{const t=e.target.closest('[data-list-mode]');if(t&&LIST_MODES.some(x=>x[0]===t.dataset.listMode)){listMode=t.dataset.listMode;try{localStorage.setItem('seiganListModeV1',listMode)}catch{}render()}});
document.addEventListener('change',e=>{if(e.target.id==='listPriority'){listPriority=e.target.checked;try{localStorage.setItem('seiganListPriorityV1',listPriority?'1':'0')}catch{}limit=50;render()}});

const entry=c=>coverageCard(c,listMode==='group'?'stripe':listMode);
const acquisitionLabels={missing:'未取得',partial:'一部取得',complete:'全件取得'};
function acquisitionStatus(o,counts){
 const v=counts.get(String(o.id)), proof=o.acquisition_verification;
 // Only official complete annual-list verification, including independently verified zero years.
 if(proof?.scope==='petition_request_list'&&/^\d{4}-\d{2}-\d{2}$/.test(proof.as_of||'')&&[2022,2023,2024,2025,2026].every(y=>{
  const e=proof.years?.[y];return e?.verified===true&&Number.isInteger(e.official_count)&&e.official_count>=0&&safe(e.source)&&e.official_count===(v?.annual?.[y]||0);
 }))return 'complete';
 return (v?.count||0)>0?'partial':'missing';
}
function acquisitionTotals(orgs,counts){const r={missing:0,partial:0,complete:0};for(const o of orgs)r[acquisitionStatus(o,counts)]++;return r}
function metrics(){
 const counts=regionCounts(),t=acquisitionTotals(O,counts);
 const rows=[['registered','全国の登録議会',O.length,'#orgs?status=all','全議会一覧'],['missing','未取得',t.missing,'#orgs?status=missing','未取得議会一覧'],['partial','一部取得',t.partial,'#orgs?status=partial','一部取得議会一覧'],['complete','全件取得',t.complete,'#orgs?status=complete','全件取得議会一覧'],['cases','一覧登録件数',C.length,'#search?catalog=1','全案件の明細'],['period','登録年の範囲',Math.min(...C.map(c=>c.year))+'–'+Math.max(...C.map(c=>c.year)),'','']];
 return '<div class="metrics">'+rows.map(([key,title,v,href,action])=>href?'<a class="metric metric-link" data-metric="'+key+'" href="'+E(href)+'"><small>'+E(title)+'</small><strong>'+E(v)+'</strong><span class="metric-action">'+E(action)+' ›</span></a>':'<div class="metric" data-metric="'+key+'"><small>'+E(title)+'</small><strong>'+E(v)+'</strong></div>').join('')+'</div><p class="metric-explanation">全国の都道府県・市町村・特別区の議会を登録。未取得＝案件未登録（提出0件とは限らない）、一部取得＝案件登録あり・全件照合未完了、全件取得＝対象5年間の公式一覧と件数照合済み（確認時点）。<br>参照：<a href="https://tools.miya.be/municipalities/" target="_blank" rel="noopener noreferrer">自治体マップ</a>・<a href="https://www.e-stat.go.jp/index.php/municipalities/number-of-municipalities" target="_blank" rel="noopener noreferrer">政府統計の自治体数</a>。政令指定都市の行政区、北方領土の6村は実働議会の集計対象外。</p>';
}
(function(){const st=document.createElement('style');st.textContent='.metrics .metric-link{display:block;text-decoration:none;color:inherit;cursor:pointer;border:1px solid #9db7cf;transition:background .15s,border-color .15s}.metrics .metric-link:hover{background:#f0f6fc;border-color:#2c6f9e}.metrics .metric-link:focus-visible{outline:3px solid #175c9b;outline-offset:2px}.metric-link strong{color:#174a79}.metric-action{display:block;font-size:12px;font-weight:700;color:#174a79;margin-top:7px;line-height:1.4}.metric-explanation{font-size:13px;color:#465568;line-height:1.6;margin:0 0 16px}.org-pref-choice{margin:12px 0}.org-pref-choice summary{cursor:pointer;font-weight:700;padding:8px}.acq-badge{font-weight:700;border-radius:5px;padding:2px 5px}.acq-missing{background:#eef0f3;color:#455264}.acq-partial{background:#fff0cc;color:#815000}.acq-complete{background:#dff4e5;color:#176134}';document.head.append(st)})();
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

function home(){main.innerHTML='<section class="panel hero"><h1>全国の請願・陳情を調べる</h1><p class="muted">地域・組織を越えて、公的機関に提出された請願・陳情を検索</p><form id="homeSearch" class="searchline"><input name="q" aria-label="検索語" placeholder="件名・キーワード・自治体名"><button class="primary">検索</button></form><p class="muted">検索範囲：登録済み全案件　｜　<a href="#search">詳細検索条件</a></p>'+venueQuickLinks()+'</section>'+metrics()+panel('検索対象をすばやく選択','<div class="chips">'+['全国すべて','東京23区','大田区','千代田区','都道府県議会','政令指定都市','教育委員会','組合・広域連合'].map(x=>'<button data-scope="'+E(x)+'">'+E(x)+'</button>').join('')+'</div>')+'<div class="two">'+panel('2026年の掲載案件（取得済み分）',sortCases(C).filter(c=>c.year===2026).slice(0,6).map(entry).join('')+'<a href="#search?year=2026">一覧を見る ›</a>')+'<div>'+panel('政策分野から探す','<div class="chips">'+Object.keys(topics).map(t=>'<button data-topic="'+E(t)+'">'+E(t)+'</button>').join('')+'</div>')+panel('全国の収集状況','<p>'+E(O.length)+'議会を登録。現在の案件収録済み議会は'+E(unique(C.map(c=>councilId(c))).length)+'議会です。</p><a href="#coverage">取得範囲を確認 ›</a>')+'</div></div>'+notice('全国版の内部検証用。未取得は提出件数0件を意味しません。');document.querySelector('#homeSearch').onsubmit=e=>{e.preventDefault();go('search',{q:new FormData(e.target).get('q')})}}
function getFiltered(p){const q=(p.get('q')||'').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean),topic=p.get('topic');return sortCases(C.filter(c=>(p.get('mine')!=='1'||myIds.includes(councilId(c)))&&(!p.get('orgid')||councilId(c)===p.get('orgid'))&&(!p.get('org')||c.org===p.get('org'))&&(!p.get('year')||String(c.year)===p.get('year'))&&(!p.get('kind')||c.kind===p.get('kind'))&&(!p.get('result')||c.result===p.get('result'))&&(!p.get('committee')||c.committee===p.get('committee'))&&(!p.get('original')||bodyPDF(c))&&(!p.get('pdf')||pdfDocs(c).some(d=>d.status!=='unavailable'))&&(!topic||!topics[topic]||new RegExp(topics[topic]).test(c.title))&&q.every(t=>(c.title+' '+c.org+' '+c.number+' '+officialNumber(c)).normalize('NFKC').toLowerCase().includes(t))))}
function searchCouncilNames(){const names=unique(C.map(c=>c.org));const wanted=new Set(names);const ordered=unique([...O].sort(orgSort).map(o=>o.name)).filter(n=>wanted.has(n));const seen=new Set(ordered);return ordered.concat(names.filter(n=>!seen.has(n)).sort((a,b)=>a.localeCompare(b,'ja')));}

const venueSearchOptions=[['plenary','本会議議事録あり',2],['pro','賛成討論あり',4],['con','反対討論あり',8]];
const venueSearchMask=p=>venueSearchOptions.reduce((n,[k,_,v])=>n|(p.get(k)==='1'?v:0),0);
let venueIndexPromise;
function venueSearchFields(p){return '<fieldset class="venue-search-fields"><legend>本会議・討論</legend>'+venueSearchOptions.map(([k,t])=>'<label><input type="checkbox" name="'+k+'" value="1" style="width:auto" '+(p.get(k)==='1'?'checked':'')+'> '+t+'</label>').join('')+'<small>複数選択はすべての条件に一致。賛否は討論対象（委員長報告等）に対するものを含みます。</small></fieldset>';}
function venueSourceKey(c){const l=window.seiganLoader,r=l.lookup[c.id],path=r?.detail||r?.shard;const sha=path&&l.index.files[path]?.sha256;return sha?c.id+':'+sha:'';}
function venueSearchMatch(c,mask){if(!mask)return true;const key=venueSourceKey(c);if(!key||!titleBadgeCache.has(key))throw Error('討論検索索引未確認');return (titleBadgeCache.get(key)&mask)===mask;}
async function prepareVenueSearch(p){
 if(!venueSearchMask(p))return;const loader=window.seiganLoader;
 if(!venueIndexPromise){venueIndexPromise=(async()=>{if(!loader.index.files['data/title_minutes_flags.json'])return;
 const d=await loader.file('data/title_minutes_flags.json');if(d.version!==1||!d.rows)return;
 for(const c of C){const key=venueSourceKey(c),row=d.rows[c.id];if(!key||!Array.isArray(row)||key!==c.id+':'+row[0]||!Number.isInteger(row[1])||row[1]<0||row[1]>15||!row[2]||!['committee','plenary','unknown','speeches'].every(k=>Number.isInteger(row[2][k])&&row[2][k]>=0))continue;titleBadgeCache.set(key,row[1]);titleVenueCountCache.set(key,row[2]);}
 })().catch(()=>{venueIndexPromise=null});}
 await venueIndexPromise;
 const candidates=getFiltered(p).filter(c=>!p.get('record')||recordInfo(c).level===p.get('record'));
 const pending=candidates.filter(c=>!titleBadgeCache.has(venueSourceKey(c)));let next=0;
 await Promise.all(Array.from({length:Math.min(6,pending.length)},async()=>{for(;;){const c=pending[next++];if(!c)return;const key=venueSourceKey(c),ref=loader.lookup[c.id],path=ref?.detail||ref?.shard;if(!key||!path)throw Error('議事録検索対象の参照がありません');
 const d=await loader.file(path),detail=ref.detail?(d.case_id===c.id?d.fields:null):d.cases.find(x=>x.id===c.id);if(!detail)throw Error('議事録検索対象の照合に失敗しました');titleBadgeCache.set(key,titleMinutesFlags(detail.sessions));titleVenueCountCache.set(key,titleVenueCounts(detail.sessions));
 }}));
}
function venueQuickLinks(){return '<div class="chips" aria-label="本会議・討論から探す">'+venueSearchOptions.map(([k,t])=>'<a href="#search?'+k+'=1">'+t+'</a>').join('')+'</div>';}
(function(){const st=document.createElement('style');st.textContent='.venue-search-fields{border:1px solid #b8c7d5;border-radius:6px;margin:12px 0;padding:8px 10px;min-width:0}.venue-search-fields legend{font-weight:700;color:#174a79;padding:0 5px}.venue-search-fields label{display:block;line-height:1.5;margin:6px 0}.venue-search-fields small{display:block;color:#465568;line-height:1.5;font-size:12px}';document.head.append(st)})();

function filters(p){const mine=p.get('mine')==='1';return '<form id="filters" class="filters panel">'+(mine?'<input type="hidden" name="mine" value="1"><label>登録自治体</label><select name="orgid"><option value="">登録自治体すべて</option>'+myIds.map(id=>'<option value="'+E(id)+'" '+(p.get('orgid')===id?'selected':'')+'>'+E(orgById.get(id).name)+'</option>').join('')+'</select>':p.get('orgid')?'<input type="hidden" name="orgid" value="'+E(p.get('orgid'))+'"><p>対象議会：'+E(orgById.get(p.get('orgid'))?.name||'未確認')+'</p>':'')+'<h2>検索条件</h2><label for="fq">件名・キーワード</label><input id="fq" name="q" value="'+E(p.get('q'))+'">'+[...(mine||p.get('orgid')?[]:[['org','対象議会',searchCouncilNames()]]),['year','提出・掲載基準年',Array.from(new Set(C.map(c=>String(c.year)))).sort().reverse()],['kind','文書種類',unique(C.map(c=>c.kind))],['result','審査結果',unique(C.map(c=>c.result)).sort()],['committee','委員会',unique(C.map(c=>c.committee)).sort()],['topic','政策分野',Object.keys(topics)]].map(([k,t,a])=>'<label>'+t+'</label><select name="'+k+'"><option value="">すべて</option>'+opts(a,p.get(k))+'</select>').join('')+'<label>収録状況</label><select name="record"><option value="">すべて</option>'+['minutes','history','basic'].map(v=>'<option value="'+v+'" '+(p.get('record')===v?'selected':'')+'>'+coverageLabel[v]+'</option>').join('')+'</select>'+venueSearchFields(p)+'<label><input type="checkbox" name="original" value="1" style="width:auto" '+(p.get('original')?'checked':'')+'> 本文PDFリンクあり</label><label><input type="checkbox" name="pdf" value="1" style="width:auto" '+(p.get('pdf')?'checked':'')+'> 公式関連PDFリンクあり</label><div class="row" style="margin-top:12px"><button class="primary">絞り込む</button><a href="'+(mine?'#search?mine=1':'#search')+'">解除</a></div></form>'}
function preview(c){return c?panel('案件プレビュー','<small>'+E(c.org+'議会　'+c.year+'年　'+numberLabel(c))+'</small><h3 style="margin-top:12px">'+E(c.title)+'</h3>'+titleMinutesBadges(c)+'<p>'+E(c.result||'未確認')+'</p><p>'+E(c.committee||'委員会未確認')+'</p><p>'+link(c.original,'公式原本PDF')+'</p><p>'+link(c.source,'公式出典')+'</p><a href="'+caseURL(c)+'">個別詳細を開く ›</a><p><button data-save="'+E(c.id)+'">'+(saved.includes(c.id)?'調査リストから削除':'調査リストに追加')+'</button></p>'):panel('案件プレビュー','<p class="muted">一覧から案件を選択してください。</p>')}

function receiptTuple(c){
 const raw=String(c.number??'').normalize('NFKC').trim();
 const parts=raw.match(/\d+/g);
 if(!parts)return null;
 return parts.map(Number);
}
function sortSearch(a,p){
 const yd=p.get('yearOrder')==='asc'?1:-1,nd=p.get('numberOrder')==='asc'?1:-1;
 const parsed=new Map(a.map(c=>[c.id,receiptTuple(c)]));
 return a.sort((x,y)=>{
  const years=(Number(x.year)-Number(y.year))*yd;
  if(years)return years;
  const u=parsed.get(x.id),v=parsed.get(y.id);
  if(!u!==!v)return u?-1:1;
  if(u&&v)for(let i=0;i<Math.max(u.length,v.length);i++){
   const d=(u[i]??-1)-(v[i]??-1);if(d)return nd*d;
  }
  return x.org.localeCompare(y.org,'ja')||x.kind.localeCompare(y.kind,'ja')||x.id.localeCompare(y.id);
 });
}
function orderControls(p){
 const menu=(name,label,a,b)=>'<label>'+label+'<select name="'+name+'" form="filters" data-order><option value="desc">'+a+'</option><option value="asc" '+(p.get(name)==='asc'?'selected':'')+'>'+b+'</option></select></label>';
 return '<div class="row" style="display:flex;flex-wrap:wrap;gap:1rem;margin:.8rem 0">'+menu('yearOrder','年の順序　','新しい年から','古い年から')+menu('numberOrder','同じ年の受付番号　','新しい順（大きい番号から）','古い順（小さい番号から）')+'</div><small>番号未確認は各年の末尾です。議事録優先・グループ表示では各グループ内で並べ替えます。</small>';
}
document.addEventListener('change',e=>{
 if(!e.target.matches('select[data-order]'))return;
 const p=params();p.set(e.target.name,e.target.value);limit=50;chosen='';go('search',Object.fromEntries(p.entries()));
});

function search(){const p=params(),a=getFiltered(p).filter(c=>(!p.get('record')||recordInfo(c).level===p.get('record'))&&venueSearchMatch(c,venueSearchMask(p)));sortSearch(a,p);if(listPriority||listMode==='group')a.sort((x,y)=>coverageRank[recordInfo(y).level]-coverageRank[recordInfo(x).level]);lastResults=a.map(c=>c.id);if(!a.some(c=>c.id===chosen))chosen='';main.innerHTML=header(p.get('record')==='minutes'?'議事録が読める案件一覧':p.get('mine')==='1'?'マイ自治体の検索':p.get('catalog')==='1'?'一覧登録案件の明細':'全国検索','取得済みの案件を対象に検索します。未取得の組織は検索結果に含まれません。')+'<div class="layout '+(research?'research':'')+'">'+filters(p)+'<section class="panel"><div class="row between"><h2>検索結果 '+a.length+'件</h2><button id="researchMode">'+(research?'標準表示':'調査モード')+'</button></div><p class="muted">検索範囲：'+E(p.get('mine')==='1'?(orgById.get(p.get('orgid'))?.name||'マイ自治体のみ'):orgById.get(p.get('orgid'))?.name||p.get('org')||'登録済み全議会')+'　'+E(p.get('year')||'全対象年')+'</p>'+(venueSearchMask(p)?'<p class="muted" id="activeVenueFilters">条件：'+venueSearchOptions.filter(([k])=>p.get(k)==='1').map(([k,t])=>E(t)).join(' ＋ ')+'</p>':'')+orderControls(p)+listControls()+renderCaseList(a.slice(0,limit))+(a.length>limit?'<p><button id="more">さらに50件表示（残り'+(a.length-limit)+'件）</button></p>':'')+(!a.length?notice('取得済み範囲に該当する案件がありません。'):'')+'</section>'+(research?preview(C.find(c=>c.id===chosen)):'')+'</div>';if(p.get('q')?.trim() && p.get('mine')!=='1'){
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
 for(const c of C){const id=councilId(c);if(!id)continue;if(!map.has(id))map.set(id,{count:0,years:new Set(),minutes:0,annual:{}});const v=map.get(id);v.count++;if(Number(c.year)>=2022&&Number(c.year)<=2026){v.years.add(Number(c.year));v.annual[c.year]=(v.annual[c.year]||0)+1;}if(recordInfo(c).level==='minutes')v.minutes++}
 return map;
}
function regionURL(pref,status='all',q=''){return '#orgs?'+new URLSearchParams({pref,status,...(q?{q}:{})})}
function orgs(){
 const p=params(),pref=p.get('pref')||'',q=p.get('q')||'',status=['acquired','missing','partial','complete'].includes(p.get('status'))?p.get('status'):'all',counts=regionCounts();
 const scoped=O.filter(o=>(!pref||o.pref===pref)&&(!q||(o.name+o.pref).normalize('NFKC').includes(q.normalize('NFKC'))));
 const t=acquisitionTotals(scoped,counts), label=status==='all'?'登録議会':status==='acquired'?'取得済み議会':acquisitionLabels[status]+'議会';
 const a=scoped.filter(o=>status==='all'||(status==='acquired'?acquisitionStatus(o,counts)!=='missing':acquisitionStatus(o,counts)===status)).sort(orgSort);
 const modes=[['all','全議会',scoped.length],['missing','未取得',t.missing],['partial','一部取得',t.partial],['complete','全件取得',t.complete]];
 main.innerHTML=header((pref||'全国')+'の'+label,'2022～2026年の請願・陳情一覧の取得状況。掲載年数だけでは全件取得とは判定しません。')+
 '<p><a href="#home">‹ 全国ホームに戻る</a>　<a href="#coverage">都道府県別収集状況</a></p>'+
 panel('都道府県で絞り込む','<div class="chips">'+prefs.map(x=>'<a href="'+E(regionURL(x,status,q))+'">'+E(x)+'</a>').join('')+'</div>')+
 panel(label+'　'+a.length+'議会','<div class="chips" role="group" aria-label="取得状況">'+modes.map(([v,t,n])=>'<a href="'+E(regionURL(pref,v,q))+'" '+(v===status?'aria-current="page" style="font-weight:bold;text-decoration:underline"':'')+'>'+t+' '+n+'</a>').join('')+'</div><form id="orgSearch" class="searchline"><input name="q" value="'+E(q)+'" placeholder="議会・自治体名を入力"><button>絞り込む</button><a href="'+E(regionURL('',status))+'">全地域</a></form><div class="orggrid" style="margin-top:16px">'+a.map(o=>{const v=counts.get(String(o.id)),n=v?.count||0,st=acquisitionStatus(o,counts);return '<button data-orgid="'+E(o.id)+'" data-acquisition="'+st+'"><strong>'+E(o.name+'議会')+'</strong><br><small>'+E(o.pref)+' ｜ <span class="acq-badge acq-'+st+'">'+acquisitionLabels[st]+'</span> ｜ '+n+'件掲載</small><br><small>掲載年 '+(v?.years.size||0)+'/5年 ｜ 議事録あり '+(v?.minutes||0)+'件</small></button>'}).join('')+'</div>'+(!a.length?notice('該当する議会はありません。'):'')); 
 document.querySelector('#orgSearch').onsubmit=e=>{e.preventDefault();go('orgs',{pref,status,q:new FormData(e.target).get('q')})}
}
function org(){const o=O.find(x=>x.id===params().get('id'));if(!o){main.innerHTML=notice('組織が見つかりません');return}const a=C.filter(c=>councilId(c)===String(o.id));main.innerHTML=header(o.name+'議会',o.pref+'　｜　現在の閲覧範囲：この組織')+panel('組織情報','<p>'+link(o.url,'公式サイト')+'</p><p>取得状況：'+E(acquisitionLabels[acquisitionStatus(o,regionCounts())])+'</p><p>自治体コード：'+E(o.municipality_code||'未確認')+'</p><p>一覧登録：'+(a.length?a.length+'件':'未取得')+'</p><p><a href="#orgs">地域・組織に戻る</a>　'+(a.length?'<a href="#search?orgid='+encodeURIComponent(o.id)+'">案件を検索</a>':'')+'</p>')+(a.length?panel('年度別一覧',Array.from(new Set(a.map(c=>c.year))).sort((x,y)=>y-x).map(y=>'<p><a href="#search?orgid='+encodeURIComponent(o.id)+'&year='+y+'">'+y+'年　'+a.filter(c=>c.year===y).length+'件</a></p>').join(''))+panel('掲載案件',sortCases(a).slice(0,8).map(entry).join('')):notice('案件一覧は未取得です。提出がないという意味ではありません。'))}


const VIEW_MODES=HDITranscriptViews.views;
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

// Title-level coverage flags. Debate direction is the speaker's stated procedural direction,
// which can refer to a committee report rather than approval of the petition itself.
function titleDebateDirection(s,sp){
 if(historyVenue(s)!=='plenary'||s.joint===true||(s.joint_case_ids?.length||0)>1||(s.joint_cases?.length||0)>1)return '';
 if(!sp||sp.role!=='member'||!sp.speaker||/委員長報告|議長$/.test(sp.speaker)||typeof sp.text!=='string')return '';
 const t=sp.text.normalize('NFKC').replace(/\s/g,'');
 // A first-person, affirmative declaration of debate; reports, votes and quoted discussion excluded.
 const found=[...t.matchAll(/(賛成|反対)(?:の立場(?:から|で)|の)?討論(?:を)?(?:させていただき(?:ます|たく)|いたします|します|行います|行ないます|申し上げます|とさせていただきます)/g)].map(m=>m[1]);
 return found.length&&new Set(found).size===1?(found[0]==='賛成'?'pro':'con'):'';
}
function titleMinutesFlags(sessions){
 let flags=0;
 for(const s of (Array.isArray(sessions)?sessions:[])){
  const speech=(s?.speeches||[]).filter(x=>typeof x?.text==='string'&&x.text.trim());
  if(!speech.length)continue;
  const venue=historyVenue(s);
  if(venue==='committee'){flags|=1;continue;}
  if(venue!=='plenary')continue;
  flags|=2;
  for(const sp of speech){const direction=titleDebateDirection(s,sp);if(direction==='pro')flags|=4;if(direction==='con')flags|=8;}
 }
 return flags;
}
const titleVenueCountCache=new Map();
function titleVenueCounts(sessions){
 const out={committee:0,plenary:0,unknown:0,speeches:0};
 for(const s of (Array.isArray(sessions)?sessions:[])){
  const n=(Array.isArray(s?.speeches)?s.speeches:[]).filter(x=>typeof x?.text==='string'&&x.text.trim()).length;
  if(!n)continue;const venue=historyVenue(s);out[venue]++;out.speeches+=n;
 }
 return out;
}
function cachedTitleVenueCounts(c){
 if(Array.isArray(c.sessions)&&c.sessions.length)return titleVenueCounts(c.sessions);
 const loader=window.seiganLoader,ref=loader.lookup[c.id],path=ref?.detail||ref?.shard,key=path&&loader.index.files[path]?.sha256;
 return key?titleVenueCountCache.get(c.id+':'+key):undefined;
}
function recordCountContent(i,counts,large){
 const parts=counts?[[counts.speeches,'発言','speech'],[counts.committee,'委員会審査','committee'],[counts.plenary,'本会議掲載','plenary'],[counts.unknown,'会議種別未確認','unknown']].filter(([n,label,key])=>key==='speech'||n>0):[[i.speeches,'発言','speech'],[i.sessions,'収録会議（区分確認中）','unknown']].filter(([n,label,key])=>key==='speech'||n>0);
 return large?parts.map(([n,label,key])=>'<strong class="venue-count venue-count-'+key+'"><span>'+n+(key==='speech'?'':'<small> 回</small>')+'</span><small>'+label+'</small></strong>').join(''):parts.map(([n,label,key])=>'<span class="venue-text-'+key+'">'+(key==='speech'?n+'発言':label+' '+n+'回')+'</span>').join('<span aria-hidden="true">・</span>');
}
function recordCoverageSummary(c,mode){
 const i=recordInfo(c);if(!i.speeches)return '<div class="record-description">'+E(statusText(c))+'</div>';
 const large=mode==='large',counts=cachedTitleVenueCounts(c);
 return '<div class="'+(large?'record-counts venue-counts':'record-description venue-description')+'" data-venue-counts="'+E(c.id)+'" data-venue-large="'+(large?'1':'0')+'" aria-live="polite">'+recordCountContent(i,counts,large)+'</div>';
}
(function(){const st=document.createElement('style');st.textContent='.record-counts.venue-counts{grid-template-columns:repeat(auto-fit,minmax(min(100%,120px),1fr));gap:7px}.venue-counts .venue-count{display:flex;flex-direction:column;gap:2px;line-height:1.3;padding:7px 9px;border-radius:6px;background:#eaf4ee;min-width:0}.venue-counts .venue-count>small{font-size:12px;font-weight:700;color:inherit;line-height:1.35;overflow-wrap:anywhere}.venue-counts .venue-count span small{font-size:13px}.venue-counts .venue-count-committee{background:#eaf2fa;color:#174a79}.venue-counts .venue-count-plenary{background:#e9edf3;color:#183a5c}.venue-counts .venue-count-unknown{background:#f1f3f5;color:#526477}.venue-description{display:flex;flex-wrap:wrap;gap:2px 4px}.venue-description .venue-text-plenary{font-weight:800;color:#183a5c}.venue-description .venue-text-unknown{color:#526477}';document.head.append(st)})();
const titleBadgeCache=new Map();
const titleBadgeJobs=new Map();
function titleBadgeContent(flags,id,detail=false){
 let html='';
 const badge=(kind,body,tip)=>{
  const p=new URLSearchParams({id,jump:kind});
  if(detail){p.set('view',caseView);p.set('stats',caseStats)}
  return '<a class="tm-badge tm-'+kind+'" data-tm-jump="'+kind+'" href="#case?'+E(p.toString())+'" title="'+E(tip)+'">'+body+' <span class="tm-jump-icon" aria-hidden="true">↓</span></a>';
 };
 if(flags&1)html+=badge('committee','委員会議事録あり','委員会議事録の先頭へ移動');
 if(flags&4)html+=badge('pro','本会議 <strong>賛成討論あり</strong>','最初の賛成討論へ移動。委員長報告等への賛成を含みます。');
 if(flags&8)html+=badge('con','本会議 <strong>反対討論あり</strong>','最初の反対討論へ移動。委員長報告等への反対を含みます。');
 if((flags&2)&&!(flags&12))html+=badge('plenary','本会議議事録あり','本会議議事録の先頭へ移動');
 return html;
}
function titleMinutesBadges(c,detail=false){
 const loader=window.seiganLoader,ref=loader.lookup[c.id],path=ref?.detail||ref?.shard;
 const key=path&&loader.index.files[path]?.sha256;
 let flags;
 if(Array.isArray(c.sessions)&&c.sessions.length)flags=titleMinutesFlags(c.sessions);
 else if(key&&titleBadgeCache.has(c.id+':'+key))flags=titleBadgeCache.get(c.id+':'+key);
 else if(recordInfo(c).speeches>0&&ref)return '<div class="tm-badges" data-tm-case="'+E(c.id)+'" aria-live="polite"></div>';
 else {
   const links=officialRecords(c);
   return !detail&&links.length?'<div class="tm-badges"><small class="record-link-count">公式会議録へのリンク '+links.length+'件</small></div>':'';
 }
 if(key){titleBadgeCache.set(c.id+':'+key,flags);if(Array.isArray(c.sessions)&&c.sessions.length)titleVenueCountCache.set(c.id+':'+key,titleVenueCounts(c.sessions));}
 const content=titleBadgeContent(flags,c.id,detail);
 return content?'<div class="tm-badges" aria-label="収録議事録・討論">'+content+'</div>'+(detail&&(flags&12)?'<p class="tm-note">※賛否は討論時の対象（委員長報告等）に対するもので、請願・陳情自体への賛否とは限りません。</p>':''):'';
}
let titleBadgeObserver;
function watchTitleMinutesBadges(){
 if(titleBadgeObserver)titleBadgeObserver.disconnect();
 const els=[...main.querySelectorAll('[data-tm-case]')];
 const hydrate=async el=>{
  const id=el.dataset.tmCase,loader=window.seiganLoader,ref=loader.lookup[id],path=ref?.detail||ref?.shard;
  if(!path)return;
  const key=id+':'+loader.index.files[path]?.sha256;
  try{
   if(!titleBadgeCache.has(key)){
    if(!titleBadgeJobs.has(key)){
     const job=(async()=>{const d=await loader.file(path);const c=ref.detail?(d.case_id===id?d.fields:null):d.cases.find(x=>x.id===id);if(!c)throw Error('case identity mismatch');const v=titleMinutesFlags(c.sessions);titleBadgeCache.set(key,v);titleVenueCountCache.set(key,titleVenueCounts(c.sessions));return v;})();
     titleBadgeJobs.set(key,job);job.finally(()=>titleBadgeJobs.delete(key)).catch(()=>{});
    }
    await titleBadgeJobs.get(key);
   }
   if(el.isConnected){el.innerHTML=titleBadgeContent(titleBadgeCache.get(key),id);el.removeAttribute('data-tm-case');const summary=el.closest('[data-case-id]')?.querySelector('[data-venue-counts]');if(summary&&summary.dataset.venueCounts===id)summary.innerHTML=recordCountContent(recordInfo({id}),titleVenueCountCache.get(key),summary.dataset.venueLarge==='1');}
  }catch(e){if(el.isConnected){el.textContent='議事録区分を確認できません';el.classList.add('tm-note');}}
 };
 if('IntersectionObserver' in window){titleBadgeObserver=new IntersectionObserver(items=>{for(const item of items)if(item.isIntersecting){titleBadgeObserver.unobserve(item.target);hydrate(item.target);}}, {rootMargin:'240px'});els.forEach(el=>titleBadgeObserver.observe(el));}
 else els.slice(0,50).forEach(hydrate);
}
(function(){const st=document.createElement('style');st.textContent='.tm-badges{display:flex;flex-wrap:wrap;gap:6px;margin:7px 0 6px;align-items:center}.tm-badges:empty{display:none}.tm-badges[data-tm-case]:empty{display:block;min-height:1px;margin:0}.tm-badge{display:inline-flex;align-items:center;gap:4px;max-width:100%;font-size:13px;font-weight:700;line-height:1.4;padding:4px 9px;border-radius:6px;border:1px solid;white-space:normal}.tm-committee{color:#174a79;background:#e9f3ff;border-color:#a1c6e9}.tm-plenary{color:#334155;background:#f1f5f9;border-color:#b8c5d1}.tm-pro{color:#145b36;background:#e0f5e8;border-color:#75b990}.tm-con{color:#9a2431;background:#ffebed;border-color:#d1959b}.tm-badge strong{font-size:14px;font-weight:800}.tm-note{font-size:12px;color:#465568;margin:2px 0 12px;line-height:1.5}@media(max-width:600px){.tm-badge{font-size:12px;padding:4px 7px}.tm-badge strong{font-size:13px}}';document.head.append(st)})();

function historyVenue(s){
 const explicit=s.meeting_type||s.venue;
 if(explicit==='plenary'||explicit==='committee')return explicit;
 const t=String(s.committee||'').normalize('NFKC').replace(/\s/g,'');
 if(t.startsWith('本会議')||(!t.includes('委員会')&&/第\d+回(?:定例会|臨時会)/.test(t)))return 'plenary';
 if(t.includes('委員会'))return 'committee';
 return 'unknown';
}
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
   a.push({label:'議事録の収録範囲・版情報',date:session.date||'',text:description,role:'document',source:session.source||'',session:session.committee||'',venue:historyVenue(session)});
  }
  for(const [pi,sp] of session.speeches.entries()){if(!sp||typeof sp.text!=='string'||!sp.text.trim())continue;
   const role=['member','official','chair','staff','witness','auditor','document','procedure','result'].includes(sp.role)?sp.role:'unknown';
   const record={label:sp.speaker||roleNames[role],date:session.date||'',text:sp.text,role,source:sp.source||session.source||'',party:sp.party||'',session:session.committee||'',venue:historyVenue(session),debate:titleDebateDirection(session,sp)};
   if(['procedure','document','result'].includes(sp.role)||!isChairSpeech(sp)){a.push(record);continue}
   const t=speechDisplayText(record),classified=chairSpeechForCase(t,c,session,sp);
   const evidence=stanceMap.get(si+':'+pi)||matchedRegisteredStance(sp,session,c.stances||[]);
   const review=reviewedChairContext(c,session,sp);
   if(evidence&&(!review||review.kind==='caucus')){a.push({...record,role:'member'});continue}
   for(const part of classified.parts)a.push({...record,text:part.text,debate:titleDebateDirection(session,{...sp,text:part.text}),role:part.kind==='procedure'?'chair':part.kind==='question'?'member':'chairUnknown'});
  }
 }
 if(c.result||c.decision)a.push({label:'審査・議決結果',date:c.decision||'日付未確認',text:c.result||'結果未確認',role:'result'});
 return a;
}
// Display only: remove a verified repeated speaker header, never a name in the spoken text.
// Presentation-only page delimiters; source and review hashes remain untouched.
function stripSpeechPageMarkers(text){return typeof text==="string"?text.replace(/<[ \t]*PAGE[ \t]*=[ \t]*(?:"[0-9０-９]+"|'[0-9０-９]+'|[0-9０-９]+)[ \t]*\/?[ \t]*>|&lt;[ \t]*PAGE[ \t]*=[ \t]*(?:&quot;[0-9０-９]+&quot;|&#39;[0-9０-９]+&#39;|[0-9０-９]+)[ \t]*\/?[ \t]*&gt;/giu,""):text;}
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
function historyGroupHeading(key,label){
 if(key==='plenary')return '<h3 class="history-venue-heading plenary-heading" style="display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;background:#183a5c;color:#fff;border-left:7px solid #e2b85d;border-radius:7px;padding:16px 14px;margin:0 0 18px;font-weight:800;line-height:1.45;break-after:avoid;-webkit-print-color-adjust:exact;print-color-adjust:exact"><span style="font-size:24px">本会議</span><span style="font-size:16px;font-weight:700">（討論・議決関係）</span></h3>';
 if(key==='committee')return '<h3 class="history-venue-heading committee-heading" style="background:#eaf2fa;color:#173a5c;border-left:5px solid #557fa7;border-radius:5px;padding:11px 13px;margin:0 0 12px;font-size:20px;font-weight:800;line-height:1.45;break-after:avoid">'+E(label)+'</h3>';
 return '<h3>'+E(label)+'</h3>';
}
function officialRecords(c){
 const item=window.seiganOfficialRecords?.[c.id];
 if(!item||c.org!=='中央区'||c.kind!=='請願'||c.source!=='https://www.kugikai.city.chuo.lg.jp/seigan/seigankenmei.html'||
    c.year!==item[0]||String(c.number)!==item[1]||c.title!==item[2]||!Array.isArray(item[3]))return [];
 return item[3].filter(v=>Array.isArray(v)&&v.length===4&&/^20\d\d-\d\d-\d\d$/.test(v[0])&&['委員会','本会議'].includes(v[1])&&
   /^https:\/\/www\.kugikai\.city\.chuo\.lg\.jp\/kaigiroku\.cgi\/r\d{2}\/[a-zA-Z0-9_-]+\.html$/.test(v[3]));
}
function officialRecordPanel(c){
 const rows=officialRecords(c);
 if(!rows.length)return '';
 const groups=['委員会','本会議'].map(kind=>{
  const part=rows.filter(r=>r[1]===kind);
  if(!part.length)return '';
  const items=part.map(([d,k,name,url])=>{
   const label=name.replace(/^令和\d+年\s*/,'').replace(/[（(].*$/,'').replace(/会議録$/,'');
   return '<li style="padding:.36em 0">'+link(url,d.replace(/-/g,'／')+'　'+label+' ↗')+'</li>';
  }).join('');
  return '<details'+(part.length<=4?' open':'')+'><summary>'+E(kind)+'　'+part.length+'件</summary><ul style="list-style:none;padding:0;margin:.25em 0 .55em">'+items+'</ul></details>';
 }).join('');
 return '<section class="official-records" aria-label="公式会議録へのリンク" style="margin:1.3rem 0;border-top:2px solid #215975;padding-top:.45rem"><h2>公式会議録へのリンク</h2><p>この請願の番号と件名が記載された会議録です。日付を選ぶと中央区議会の原文が開きます。議題や報告での言及も含みます。</p>'+groups+'</section>';
}

function historyView(c){
 const all=caseHistory(c),a=all.filter(x=>!hiddenRoles.has(x.role)).map(x=>({...x,text:stripSpeechPageMarkers(speechDisplayText({...x,text:stripSpeechPageMarkers(x.text)}))}));
 const buttons='<div class="caseviews no-print" role="group" aria-label="表示形式">'+VIEW_MODES.map(([v,t])=>'<button type="button" data-caseview="'+v+'" aria-pressed="'+(caseView===v)+'" class="'+(caseView===v?'active':'')+'">'+t+'</button>').join('')+'</div>';
 const filters='<div class="viewtools no-print"><strong>表示調整</strong> '+Object.entries(roleNames).map(([v,t])=>'<label><input type="checkbox" data-historyrole="'+v+'" '+(!hiddenRoles.has(v)?'checked':'')+'> '+E(t)+'</label>').join('')+'<label>文字サイズ <select id="historyFont">'+[12,14,16,18,20,22,24].map(n=>'<option '+(caseFont===n?'selected':'')+' value="'+n+'">'+n+'px</option>').join('')+'</select></label><button type="button" data-printcase="1">印刷・PDF保存</button></div>';
 const meta=x=>'<small class="recordmeta">'+E([x.date,x.session,x.party].filter(Boolean).join(' ｜ '))+'</small>';
 const src=x=>x.source?'<small>'+link(x.source,'公式議事録')+'</small>':'';
 const tag=x=>'<span class="recordtag">'+E(roleNames[x.role]||x.role)+'</span>';
 const h=x=>'<h3>'+E(x.label)+'</h3>';
 const p=x=>'<p class="recordtext">'+E(x.text)+'</p>';
 const jumpAttr=x=>x.debate==='pro'||x.debate==='con'?' data-debate-direction="'+x.debate+'"':'';
 const renderHistoryGroup=a=>HDITranscriptViews.render(caseView,a,{meta,src,tag,h,p,jumpAttr,content:x=>E(x.text),label:x=>E(x.label),date:x=>E(x.date||'未確認')});
 const groups=[['','掲載情報',a.filter(x=>!x.venue&&x.role!=='result')],['committee','委員会審査',a.filter(x=>x.venue==='committee')],['unknown','会議種別未確認',a.filter(x=>x.venue==='unknown')],['plenary','本会議（討論・議決関係）',a.filter(x=>x.venue==='plenary')],['result','公式一覧の審議・議決結果',a.filter(x=>!x.venue&&x.role==='result')]];
 const body=groups.filter(g=>g[2].length).map(([key,label,rows])=>'<section class="historygroup" data-venue="'+key+'"'+(key==='plenary'?' style="margin-top:40px;padding-top:16px;border-top:5px solid #183a5c"':key==='committee'?' style="margin-top:24px"':'')+'>'+historyGroupHeading(key,label)+renderHistoryGroup(rows.slice().sort((x,y)=>String(x.date||'').localeCompare(String(y.date||''))))+'</section>').join('')+(all.some(x=>x.venue==='committee')&&!all.some(x=>x.venue==='plenary')?notice('本会議の討論・議決関係の原文は未掲載です。討論がなかったことを示すものではありません。'):'');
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
   const contextReview=chairLabel?reviewedChairContext(c,session,sp):null;
   if(contextReview?.kind==='caucus'){rows.push({party:sp.party||'',position:joint?'':contextReview.position,speaker,date:session.date,text,source:sp.source||session.source,joint,scope:'caucus',sessionIndex:si,speechIndex:pi});invited='';continue;}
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
   if(contextReview){if(contextReview.kind==='procedure')procedureKeys.add(key);continue;}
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
 const stanceHtml=stances.length?'<div class="recordcards">'+stances.map(x=>'<article class="recordcard"><h3>'+E(x.party||x.speaker||'発言者未確認')+'　'+E(x.position||(x.joint?'一括審議の発言':'態度未確認'))+'</h3>'+('<p class="recordtext">'+E(stripSpeechPageMarkers(x.text)||'発言本文は未収録です。')+'</p>')+(x.date||x.speaker?'<small>'+E([x.date,x.party?x.speaker:''].filter(Boolean).join(' ｜ '))+'</small>':'')+(x.source?link(x.source,'出典'):'')+'</article>').join('')+'</div>':'<p class="muted">'+E(emptyMessage)+'</p>';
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
function speechCharacterCount(text){return Array.from(String(stripSpeechPageMarkers(text)??'').replace(/\s/gu,'')).length;}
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

// General context review: three previous/next recorded speech turns, bounded by the session.
// A candidate is not a publication decision. The approved review is bound to the exact source window.
const chairContextEntries={"pet-fae4b93b66c13e8aab4882f2|R071002B03|61":["1c9af19892eb0cc03a404c740db439776fe629ffa6fdedc52ac302510527d747","procedure"],"pet-fae4b93b66c13e8aab4882f2|R071002B03|78":["4591c24e5fb8ae77093d66f6c5aa15c8a2509b2211d103c3633bd38d4b2c1a95","procedure"],"pet-fae4b93b66c13e8aab4882f2|R071002B03|90":["35a5c6bd5b8de177e9042bf4a1fb52f15e6f37d9c7d1e8f668531c9d6af3e043","procedure"],"pet-0398da16d52dd5cbbcda1cc4|R080225B03|74":["fbc13d8037459c137920b64c930a183fb7c55b7d8eff71c754538b3581ad99e8","procedure"],"pet-0398da16d52dd5cbbcda1cc4|R080225B03|112":["3d875552e8c5cd10ea672370ad8f68270bfed1b2faddd727d27e230fe50970db","procedure"],"pet-0398da16d52dd5cbbcda1cc4|R080225B03|115":["78d6d1031adc4117e12221a6f2280512a8307cd6da0782980ef6bd831bd96932","procedure"],"pet-02e6e7654e658607c67acafa|R051127B28|263":["c3f63d6585c80c6e5898e89ac0959c8167a985db23400f2d623c16167bb5772d","procedure"],"pet-02e6e7654e658607c67acafa|R051127B28|304":["0f7257e144ec237c5bf72168b3e04f8c0f24d07d2dbc7b388567472298499e29","procedure"],"pet-74d16a588e44d53a05e030d0|R070227B03|104":["79bc1de5e476b4190e9130af6f73902ddcfebd1144b9394c25b17b2557b6d9ae","procedure"],"pet-74d16a588e44d53a05e030d0|R070227B03|106":["f0b4e2af0c4abe37d4ad74742c7dd0a7737e2b39e365701aac8d88fb1ceaeaa9","procedure"],"pet-4ce31c23ebb0eac16273dca2|R051127B28|75":["32605b20e971f326aec4879105dc0a1fd0e459c308aad8e0ef03698f4eab9627","procedure"],"pet-4ce31c23ebb0eac16273dca2|R051127B28|149":["e5351e401138bf85f42e593697d1c362f9db85b068aca65312d5ecf2e0fa942b","procedure"],"pet-4ce31c23ebb0eac16273dca2|R051127B28|158":["1f63fa197d96bf3acda1fee9e734398f1885392b416da02eb122221dcdd4c94d","procedure"],"pet-4ce31c23ebb0eac16273dca2|R051127B28|166":["c36450ba9949d015402ea36b5d2d5f9e13b108803d39739707b43be6fb2eab72","procedure"],"pet-7006d2f73741a3e4763f8068|R060930B28|211":["243460316771ac78a663302b05b776473d39f92cef169bda9ebaa49839207b4e","procedure"],"pet-7006d2f73741a3e4763f8068|R060930B28|234":["64be0b433b4991aea2533fcb11403b14171488eb46725af3ad8dd7f1fff80a2c","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|7":["8217c637264c5dd5001e339a5586d3a1be4d7251a5af1e7c8fcbb45faaa7b7bc","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|7":["8217c637264c5dd5001e339a5586d3a1be4d7251a5af1e7c8fcbb45faaa7b7bc","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|62":["ea22ceadf00635e61816158806eaaaa41921658177c2393adb074e2cdffae72d","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|62":["ea22ceadf00635e61816158806eaaaa41921658177c2393adb074e2cdffae72d","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|66":["a45bd3fa8a5ac2b9706cadd91c0efe8d05ed17399c9b5503f38262d83df726f4","question"],"pet-49e837ceb6f67e7a2057df87|R040713B07|66":["a45bd3fa8a5ac2b9706cadd91c0efe8d05ed17399c9b5503f38262d83df726f4","question"],"pet-1e563c78bf966d365bab89b0|R040713B07|68":["af7e8e366c4cf0293e6125380235c3f0fb00b8400b3f73821a978e294d6435e4","question"],"pet-49e837ceb6f67e7a2057df87|R040713B07|68":["af7e8e366c4cf0293e6125380235c3f0fb00b8400b3f73821a978e294d6435e4","question"],"pet-1e563c78bf966d365bab89b0|R040713B07|84":["a9d2fc888e9dc592fba5f3efb33f25e22761acfbd9c3d0a0f921e073314729d5","question"],"pet-49e837ceb6f67e7a2057df87|R040713B07|84":["a9d2fc888e9dc592fba5f3efb33f25e22761acfbd9c3d0a0f921e073314729d5","question"],"pet-1e563c78bf966d365bab89b0|R040713B07|91":["935b746adac7c6721ee4a1a61927d66a3187077e9f43d8918297f9070b6e4d8b","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|91":["935b746adac7c6721ee4a1a61927d66a3187077e9f43d8918297f9070b6e4d8b","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|109":["a1b5566b610f870b81c6e3c24bf6ce86dcd8a97e314d5f352158b66a2351c52c","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|109":["a1b5566b610f870b81c6e3c24bf6ce86dcd8a97e314d5f352158b66a2351c52c","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|110":["c6b2e6190ffd9378191600ee6db3d866af3f5d257edfd74120ef7f1679cfe481","question"],"pet-49e837ceb6f67e7a2057df87|R040713B07|110":["c6b2e6190ffd9378191600ee6db3d866af3f5d257edfd74120ef7f1679cfe481","question"],"pet-1e563c78bf966d365bab89b0|R040713B07|132":["931f82c56e0dbf7196d7224ca4fa21680c9ee9a3faa0e283ab1b4b14018ca313","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|132":["931f82c56e0dbf7196d7224ca4fa21680c9ee9a3faa0e283ab1b4b14018ca313","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|133":["2576ccd2aa6c389e2e1e53ab28f3d50f9a762cafbac5e96dd145ba78dff3b490","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|133":["2576ccd2aa6c389e2e1e53ab28f3d50f9a762cafbac5e96dd145ba78dff3b490","procedure"],"pet-1e563c78bf966d365bab89b0|R040713B07|135":["e6f6db8256c1352a473f55da9730c1ca5167c30c054df9eff4937b2785091012","procedure"],"pet-49e837ceb6f67e7a2057df87|R040713B07|135":["e6f6db8256c1352a473f55da9730c1ca5167c30c054df9eff4937b2785091012","procedure"],"pet-69d2a64865a9bdee5a77b9c4|R080220B03|230":["e635bad0b0489fb8b883c0a2771d8a810ebb9bed4805d40e2680835fbd20c509","procedure"],"pet-69d2a64865a9bdee5a77b9c4|R080220B03|234":["da23609cc81fe5caa644360f96c10f83f05d74febf818526a39e537488980334","procedure"],"pet-98043691fb9f4ca7f80a8d6c|R080629B29|90":["7bd341e339b8edf58c024823ffcab10458c2069196780a279ab2c81c076095a9","procedure"],"pet-98043691fb9f4ca7f80a8d6c|R080629B29|111":["2ba44531c577cb1e1dd1faf6d09f9539cf3732903f9a4cda4a7fc7c47add0f45","procedure"],"pet-98043691fb9f4ca7f80a8d6c|R080629B29|122":["4f62666f09cf6c195c5a11b3d307c2c78a11234ad2f97b199174f33457cb629a","question"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|181":["55cc9c7cfd62dd23ecee02700500bddefed7f65db9c1c16cff2b0f3212e88a4c","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|187":["32fc29dfd7349563d6c2e588709c5fe68e3f227c95370895b4a5ff1bebd1720b","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|191":["67c2e1df3e422272edc0f4480f7810891cdd9158fff0e79ae51ed3474fa3aa18","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|197":["293f6667ea250aaba0a73c7ab168efaead60b1d9e01fe86975792ec53d587ccb","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|200":["4c4b5be889b692f4f05b301fb19a757d0254d2bad415a628987fa5df1e801cfb","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|202":["fae12d73d73f925fab51281d090cd00353d40f168c8afb2e4c067d8c3f4c16e6","procedure"],"pet-7f6fc64e2a6699d6e8d270ca|R060930B03|210":["4a54c4c7e43da054b84958077667210c53a9de4521beff6202e209da01a169cf","procedure"],"pet-a2861d7507dff60c228a36a1|R040224B03|130":["6d0afe0eff3f148b7952ec2f0be0abaf57faca565f72f93f6d14b235cf71b1a5","procedure"],"pet-a30628500add8908a8d05531|R040224B03|130":["6d0afe0eff3f148b7952ec2f0be0abaf57faca565f72f93f6d14b235cf71b1a5","procedure"],"pet-a2861d7507dff60c228a36a1|R040224B03|142":["507ff0eab66072d4548a117870fc3dbccd1d6ad1c3f4c56224d427d261157401","procedure"],"pet-a30628500add8908a8d05531|R040224B03|142":["507ff0eab66072d4548a117870fc3dbccd1d6ad1c3f4c56224d427d261157401","procedure"],"pet-a2861d7507dff60c228a36a1|R040224B03|144":["d34fb59ac3dd16f854f84e87d30c84f556c9576e5bbbf4ac38fb7f099bbc5908","procedure"],"pet-a30628500add8908a8d05531|R040224B03|144":["d34fb59ac3dd16f854f84e87d30c84f556c9576e5bbbf4ac38fb7f099bbc5908","procedure"],"pet-a2861d7507dff60c228a36a1|R040224B03|149":["c2c0e21b4162886739290d9bcadd7414ba94cffb03f501f97622ac01c16d1977","procedure"],"pet-a30628500add8908a8d05531|R040224B03|149":["c2c0e21b4162886739290d9bcadd7414ba94cffb03f501f97622ac01c16d1977","procedure"],"pet-a2861d7507dff60c228a36a1|R040224B03|151":["3af9673a9631b07d8719be61c9eb54ca72c294f642b86866324308a3b0fa82ad","procedure"],"pet-a30628500add8908a8d05531|R040224B03|151":["3af9673a9631b07d8719be61c9eb54ca72c294f642b86866324308a3b0fa82ad","procedure"],"pet-55cf8d617d64dc2e45e1df63|R080626B28|77":["08b62e325cd1a4431d40f296342ddc6d4d14176322dd5fb3005b953104022aec","procedure"],"pet-55cf8d617d64dc2e45e1df63|R080626B28|79":["c870f6e6a30c17c2ccfc775cca3ee237649fa79058c9e65cb8e24832818b9c6f","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|7":["e832af2d9696f164266835dec619a631eca7a06faad635ce22a2af54bbcc6aa7","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|7":["e832af2d9696f164266835dec619a631eca7a06faad635ce22a2af54bbcc6aa7","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|23":["aae4852ae7f5b0173317074c2df5a1927fd43fc3799763873aa5fa462e4bcff4","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|23":["aae4852ae7f5b0173317074c2df5a1927fd43fc3799763873aa5fa462e4bcff4","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|42":["58b28311e73d760ac12d2c636c662153a254c4393d0fa6e5950b5f38eb789191","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|42":["58b28311e73d760ac12d2c636c662153a254c4393d0fa6e5950b5f38eb789191","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|67":["eb4058f3e15f930716954aeb805897af269c4a5e7b3ecf839ac4fc76ef245c0a","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|67":["eb4058f3e15f930716954aeb805897af269c4a5e7b3ecf839ac4fc76ef245c0a","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|76":["c35045255739d77e4aa8d2e62c1ca0742a3938dc52ebf88991ff6a88be87d26e","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|76":["c35045255739d77e4aa8d2e62c1ca0742a3938dc52ebf88991ff6a88be87d26e","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|78":["976741fac7420fc98fc9ae82ce0dc95d8127f932f1c8efe75c4bb354fb6c30e7","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|78":["976741fac7420fc98fc9ae82ce0dc95d8127f932f1c8efe75c4bb354fb6c30e7","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|87":["bf41c52922a99388d8f6d3fa9c2e3281514a5f0b58a8d04d1ac1df35b653a1aa","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|87":["bf41c52922a99388d8f6d3fa9c2e3281514a5f0b58a8d04d1ac1df35b653a1aa","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|96":["0fa8abd0e1739861ca0e439cec33f258bc06f679d0e507ba8a546bcc3840b5d6","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|96":["0fa8abd0e1739861ca0e439cec33f258bc06f679d0e507ba8a546bcc3840b5d6","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|113":["e8293792d5e6d91d36c47e87e41acdec3cec662dbcdb72f454a057957f71b1f9","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|113":["e8293792d5e6d91d36c47e87e41acdec3cec662dbcdb72f454a057957f71b1f9","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|116":["1648bbc7894fd5b3c75568a7059c207f4476da7aadcfd64d0e7a909023a2391d","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|116":["1648bbc7894fd5b3c75568a7059c207f4476da7aadcfd64d0e7a909023a2391d","procedure"],"pet-f20b67225079c826fdaa7f0c|R050704B07|119":["32ee5d30e7a7341aafeab395f8a9fca926c0b4d78d75a267fe2c9a4f9192c796","procedure"],"pet-612526719b5aa39c0bfd5b7c|R050704B07|119":["32ee5d30e7a7341aafeab395f8a9fca926c0b4d78d75a267fe2c9a4f9192c796","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|157":["2da84c7dd1593e88d4fbd1a750fc3b35c66e4ce21fcca153f27a3b059f98da1e","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|159":["174ca80e5499248f9bb02747c013772f683356f71580ed8026e7dfa5c9c84fc5","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|160":["a15f31302804af6fce0f21e74cfc8b983a88344d9c6e3cb69c11bdff5136a7fa","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|163":["fc97694aeab87518a122275124d6191f650d59e0a75ce3d0f7e0e8e4fd408dc7","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|184":["4a084d806ef64b6c1b302b7d76a8fee96ff6ff6d71aa94072afce84b6c06dcb7","procedure"],"pet-a2e06549fc73fd92e53aba2c|R051127B03|185":["ef596e84de6fb97cb0175f05cd04f2c815d562b100e2f1d349de3d62ff2e655f","procedure"],"pet-f0281544afb550414b9f410e|R050703B29|6":["32e5a97003c2d0938801d7984490979a991b5b08c903f4fe6009ffc5316ebf3c","procedure"],"pet-f0281544afb550414b9f410e|R050703B29|9":["10b9821fd083c3357755fa7140e286ddd9474c0df460b9c0a47066a96d459f30","procedure"],"pet-f0281544afb550414b9f410e|R050703B29|11":["c8df21248cb310723bde88edd7c6956bf5eb67aa3d0858e5dc130abdffebf2ce","procedure"],"pet-f0281544afb550414b9f410e|R050703B29|96":["f09518886ae04ad7e41147a9e098af0c996618701c4ae150a57b5cd789643f8e","question"],"pet-f0281544afb550414b9f410e|R050703B29|101":["045072057ee9e858a170a554c86b96679ed6d86fbd32f12b18593c5a547fab39","procedure"],"pet-8654e5d19f2f016d8786829d|R051127B03|311":["0e3ceda7f228cc460af895dd0930e91e8622e6b5d23ec3b38c8423ae4dc69f1a","procedure"],"pet-d33a96733a223521ba6cc0fa|R051127B03|311":["0e3ceda7f228cc460af895dd0930e91e8622e6b5d23ec3b38c8423ae4dc69f1a","procedure"],"pet-8654e5d19f2f016d8786829d|R051127B03|369":["ece2cd554e27ae5886a64fcc2f30f0ceaf24a6c943673f0150f879e28a7acb62","procedure"],"pet-d33a96733a223521ba6cc0fa|R051127B03|369":["ece2cd554e27ae5886a64fcc2f30f0ceaf24a6c943673f0150f879e28a7acb62","procedure"],"pet-8654e5d19f2f016d8786829d|R051127B03|387":["5a4c743df2999b2b763dee8864fcbf548d91a362cd870f7961f9033c258888ce","procedure"],"pet-d33a96733a223521ba6cc0fa|R051127B03|387":["5a4c743df2999b2b763dee8864fcbf548d91a362cd870f7961f9033c258888ce","procedure"],"pet-c160dae7c52cfedba93e2719|R050221B07|5":["0317cf70e9199af3fac4b0df479b6c9bbf38627508f6851258a1bc0b155ae594","procedure"],"pet-c160dae7c52cfedba93e2719|R050221B07|26":["3a38d922fc37dafa51e7fa3af869650e451cbe098469c6475479996e0a83e05c","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|110":["196b19a5017046c1d9d592e827232d08f29904c87ed3df3623e8730e0a025a25","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|110":["196b19a5017046c1d9d592e827232d08f29904c87ed3df3623e8730e0a025a25","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|190":["0da245799eed02af4adc0af51cbf36b7587b003ec59ab7a0b7dab14d1cbadfb7","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|190":["0da245799eed02af4adc0af51cbf36b7587b003ec59ab7a0b7dab14d1cbadfb7","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|191":["67c7a59b950e20d0ca5b5832a75525500f73f8bf4aa7554fc6628f25f8dc0000","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|191":["67c7a59b950e20d0ca5b5832a75525500f73f8bf4aa7554fc6628f25f8dc0000","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|209":["0ff9826ae7b2c1e826fc5ff47dc2ec2466195d3c985075bcbfe9ab46a60a59be","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|209":["0ff9826ae7b2c1e826fc5ff47dc2ec2466195d3c985075bcbfe9ab46a60a59be","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|221":["c2c0e15fb78581be15a3079c75c16fba2312ddfc4f82cae7af212f00112a6820","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|221":["c2c0e15fb78581be15a3079c75c16fba2312ddfc4f82cae7af212f00112a6820","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|224":["633530aa15630a71a94816a85eee6c0f8655039e27b19462b0d5d1fd2c8998ba","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|224":["633530aa15630a71a94816a85eee6c0f8655039e27b19462b0d5d1fd2c8998ba","procedure"],"pet-5c4a0f6f1fde237b835d6f00|R060226B28|114":["036e1abc6d64bf564eda3349075d945df36711d5925f7038b880bf4b0d87d363","procedure"],"pet-5c4a0f6f1fde237b835d6f00|R060226B28|190":["513d7e95737fe4e12102f9b1f7e809fa5a22f51554b3ed5d3e36dae27ce1316b","procedure"],"pet-5c4a0f6f1fde237b835d6f00|R060226B28|196":["a04650b0fdd33aeeae8a45df6de4823aa54a1b71a25d557280810c6cf0fd24cb","procedure"],"pet-5c4a0f6f1fde237b835d6f00|R060226B28|198":["b14aae42a1fd78abbd990db1db4bdb89746085c6fee0d392f2b589fa7894a968","procedure"],"pet-6a9bcc88b1f8becfa15dd179|R071002B28|5":["bf5c259d2baa7bd634a6d452e6bc23877e8ba9716ac4cb003daa5d5888d9cbd9","procedure"],"pet-6a9bcc88b1f8becfa15dd179|R071002B28|72":["b24691865e0db0df2a5ef95f755d7c12b252157cc00260e460688b672f9aba7e","procedure"],"pet-6a9bcc88b1f8becfa15dd179|R071002B28|77":["c3bc1fde949f69a4a756b68be8f314d71cd03e89bb2b945ab9d4d95eae0e545c","procedure"],"pet-6a9bcc88b1f8becfa15dd179|R071002B28|79":["839dc7adb9ea26dfc84c60f256161c6533b8be5226bb9842750b88c51a378b45","procedure"],"pet-e51e06e15e1fe124319119d8|R040927B03|220":["89d698e864c4abe9cd32440faec501464a895261add1933d4d72ca5c642e3b13","procedure"],"pet-e51e06e15e1fe124319119d8|R040927B03|248":["f517e34780caf01a50c49510c9d4d972d5a690dcf5c9e93966794bbf7c79f095","procedure"],"pet-e51e06e15e1fe124319119d8|R040927B03|257":["cf6c67da50251379b7c7514aed37b0d870d70da853df29fd152a6a0524bf5c50","procedure"],"pet-634ce0d83cf131eb20be6795|R040713B07|144":["af4a46cd18a18a4771140b41fbf96f5f979a60df87f7b288b6cb19e1e3888676","procedure"],"pet-d6c356f8b699b91bb7e37b1b|R040713B07|144":["af4a46cd18a18a4771140b41fbf96f5f979a60df87f7b288b6cb19e1e3888676","procedure"],"pet-9186b0ec643fdac3d529a17d|R040713B07|144":["af4a46cd18a18a4771140b41fbf96f5f979a60df87f7b288b6cb19e1e3888676","procedure"],"pet-634ce0d83cf131eb20be6795|R040713B07|148":["6a6a4e924cdcc008e8735275ec8691407873c50929660cf3baed65d719d5bd79","procedure"],"pet-d6c356f8b699b91bb7e37b1b|R040713B07|148":["6a6a4e924cdcc008e8735275ec8691407873c50929660cf3baed65d719d5bd79","procedure"],"pet-9186b0ec643fdac3d529a17d|R040713B07|148":["6a6a4e924cdcc008e8735275ec8691407873c50929660cf3baed65d719d5bd79","procedure"],"pet-634ce0d83cf131eb20be6795|R040713B07|150":["e160fea1015839996f51258884a5400e967559323681fa195230b91c99ab4609","procedure"],"pet-d6c356f8b699b91bb7e37b1b|R040713B07|150":["e160fea1015839996f51258884a5400e967559323681fa195230b91c99ab4609","procedure"],"pet-9186b0ec643fdac3d529a17d|R040713B07|150":["e160fea1015839996f51258884a5400e967559323681fa195230b91c99ab4609","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|138":["42d27f0f370db9d65fbe12b2076de099946383deb968c1e09995159023f4184a","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|138":["42d27f0f370db9d65fbe12b2076de099946383deb968c1e09995159023f4184a","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|150":["856b9240709a45f21c9adc4a1fd5cdd4453d57f94fcfcd827f9fefa48f391d16","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|150":["856b9240709a45f21c9adc4a1fd5cdd4453d57f94fcfcd827f9fefa48f391d16","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|153":["7e4c10648f101123ce9cd35acfa0bfac8a2eae3508896a91a038aeca7d1745b5","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|153":["7e4c10648f101123ce9cd35acfa0bfac8a2eae3508896a91a038aeca7d1745b5","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|222":["a3a137e3e4b6f926a4ba1ce0820684d5da13191a435e03ff7910d9c894a66659","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|222":["a3a137e3e4b6f926a4ba1ce0820684d5da13191a435e03ff7910d9c894a66659","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|228":["9db4db9014f7f76941501bd36c3b6f27d9039395652e6de6b5944c9a8a47c928","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|228":["9db4db9014f7f76941501bd36c3b6f27d9039395652e6de6b5944c9a8a47c928","procedure"],"pet-bc2602bfcb634f5d168a7d46|R070722B28|262":["8ac3e7b8ee0783bb2b2d884cc12f308c1c32aa3a1dde3ab30612d29d5686c004","procedure"],"pet-bc2602bfcb634f5d168a7d46|R070722B28|264":["472971c2e1b6b9afab9a06584decfd2ad8ca4fea1a6a41938c3c423d1ebd4373","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|325":["9bc578ab7f6be0bd767cdd0d2141f6fbc0bad76214ff48218514fb90bdb38a9a","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|329":["8b8dc2cc8a354405409a8fd3a56c05e71fec1ae805796fdac9fb9a683c3bd7ff","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|331":["a457e5a7d36e673590e5c8a308301ef0c15d6b873aef09b80717b57b83bb2645","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|350":["9c395c651202c07fdd2b615d09464f68899c11d3966dda2e9efd05144c1f0e71","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|364":["5cc0c9dba41252b358ef58ca4224c811fc4601d4abb488b5f7c30ce2afb9a25a","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|426":["20843f524fbd855d9fc950100000596b032efdecb89a0225937f9832a01d779b","procedure"],"pet-83a63ed50b45d9bf894c65db|R071002B03|427":["1f7a664c22fe5567231a48d92ef17e4ca4f8c7108386b9a9c3de451353f77949","procedure"],"pet-77cbafde484da87db238ab75|R061125B28|31":["8b2c003254085f38feca88b4c26e0310a267b363b764c1ea3ed642fdc4c1b567","procedure"],"pet-77cbafde484da87db238ab75|R061125B28|33":["abc9ee33f98e38fc6a495ee8d29e36e04bf7d02b4f3fd0fda20c7fcad4b59a40","procedure"],"pet-77cbafde484da87db238ab75|R061125B28|49":["bdae7c871679067b0af07e5e575e32f52772682d9178bcc27e03900d43545453","procedure"],"pet-77cbafde484da87db238ab75|R061125B28|51":["d077484154496263f091807dab63aa79ff050b3572d88935eb0b0a968e014771","procedure"],"pet-23a816795d5e6d7a17a5621e|R040927B28|339":["ae24504872ce2d98b69149b0af5afdc72e45c0c0064a1fa7a17169c0e1b828d1","procedure"],"pet-23a816795d5e6d7a17a5621e|R040927B28|345":["c1504340c6b43647496acf7ec00511af1da0df7100b6f837c94162a63def8149","procedure"],"pet-23a816795d5e6d7a17a5621e|R040927B28|349":["e376e0fd5c4e58b8117dc5e481dde95a5b3d531bf9154ac07108c97fab71a171","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|335":["a5e8f323e377914cd7e08c08f0c6fd569c99c348059296522552b3f893ee2afa","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|341":["bf4285e20b54ae81441b7d0143068055c5e43975378f8d25976edc5cce04410b","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|373":["5a908439b6a6b270a89f0e64cba5bbeee935a52b19e4c19e98a918f31292aabf","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|375":["f99909c06af3ad972f8c229df8be5e1fdbd5a9d734cfa3e3fa31053484aea561","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|380":["b21f52a23a64a939ddc1563cc057b9503bc229fbd98101e6705828b0e59a0a2f","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|381":["b203e6cf1bdf9b7c26f5a7d93000f313545f7d44adc49a205887c2372e1c4f8b","procedure"],"pet-7f531635744a820e17c68e09|R051128B29|143":["e0c4603443bd817fb0ce128461956bf65c9839424d48a5e893388fdb03933236","procedure"],"pet-7f531635744a820e17c68e09|R051128B29|159":["d6bd50f9902bcaa654208a10c9994dbe14f26dde4d16f9c3f6a6527840870e21","procedure"],"pet-7f531635744a820e17c68e09|R051128B29|209":["7707c5ef72ddb37cf8ff6e7fcd4450651d8d99f6a37c9a9bcd2aa82c0710a638","procedure"],"pet-7f531635744a820e17c68e09|R051128B29|210":["7ae3cd88af15c1a125eb742f62619cf33d9f752122b89aa607a278b5c742c128","procedure"],"pet-2d20e690160ef16e5dc5a106|R040617B03|249":["41c62f1921b769ef1447794725289eba5e177e56864dfed2d63f3aa783c175af","procedure"],"pet-b5e48b10d104738899de56be|R071121B28|373":["967b14ff8e4beaa5c84dea74b6c50b40ac13df8bb0520c3cd0332e8bc8f2c375","procedure"],"pet-b5e48b10d104738899de56be|R071121B28|424":["6946c1a9c4813216f7b43f15bd7a62f268efa551614700bf761a8a82111bab4b","procedure"],"pet-03acf85d872e2cdbdb35fd89|R060709B28|181":["d923d4441a0a69a27e4eb1c07428c2428202e51f0e2d72b7bbc75fa5254b6983","procedure"],"pet-03acf85d872e2cdbdb35fd89|R060709B28|244":["7e48e1cdcfb8300234f46914fb8d4793625d7094e0621536e3e0ee16623b1997","procedure"],"pet-0d91a6672809a4a9ea068f00|R071121B28|427":["7fad5255858d44d7177245feb90eb82a85189fdeae0f35c1c314e6cce204bab2","procedure"],"pet-f531f57e7fa30a77f0a36c15|R071121B28|427":["7fad5255858d44d7177245feb90eb82a85189fdeae0f35c1c314e6cce204bab2","procedure"],"pet-cd2bdcf3538894bdd558d42d|R061125B28|54":["6f9079d3235e60186226e57e8505ac5e32d17f93538ddd11d9d0876ab4c07759","procedure"],"pet-9a5dcd686b0cfde7600b5155|R061125B03|311":["0ddbce123ab3fad02289387257c9880e4e5e29e5733b6a88e4f2dbc381e92d0a","procedure"],"pet-9a5dcd686b0cfde7600b5155|R061125B03|339":["3b46268e3eab73b8638c79d43b8059114d24c0c486c2484994249e9320d180a7","procedure"],"pet-09dfe7462a1d75681f3e57d9|R060930B28|64":["8e53d71f58b34c3f466f1b636d91349a7fac20e4dc0a964504335de16b2bf139","procedure"],"pet-8af079e8e5d8f03f2ab308ff|R040927B28|317":["8c1bd60547144e408fcd9830f6df6b1cd52963085f88754da1b928bd797a1ab4","procedure"],"pet-8af079e8e5d8f03f2ab308ff|R040927B28|332":["a8045d9426d9744fad4a7d31b541d5abc670e5de68516be75bc5544c1299cba1","procedure"],"pet-8af079e8e5d8f03f2ab308ff|R040927B28|334":["1073620738304976596d7c2488f27d9694acd098d11d38991bbc332a72d1b57c","procedure"],"pet-8af079e8e5d8f03f2ab308ff|R040927B28|335":["49f46a687aa2b7899ea0d35ef856f672990137a5da8ef3ea2cec1c1d0dbcf201","procedure"],"pet-4dd23ad4b128f05321dbf2f2|R050220B18|221":["eb9c1ce7d9a66110658be0e7b48b238e2dadbe705097af33f9d5a0e6fe37094a","procedure"],"pet-4dd23ad4b128f05321dbf2f2|R050220B18|223":["91c664e9a6995142e740e65feb115f1d9af7b68752a24f774d32e8fc3b77a69e","procedure"],"pet-4dd23ad4b128f05321dbf2f2|R050220B18|237":["ec9c30a96d0b3dacb30261f630cee42393a9a5f1ab1a82dbbebbe1b7d7130630","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|150":["813eb1583e60a739b2b045d6d5856ccbdd5b89215fe700837330eb22de518e7b","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|162":["e5d06b87a4aaf6fcea4a386ea9886d4e67b914a300805b7282df37de5b86adba","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|166":["bdd5fc46c0304702d1590e28d89da9f66b76039999cbc0bccd65d18c5ca33c0a","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|174":["be42d9d97d21523413253d334bf89df966241cf47364963c3e4f9d662df9d7f6","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|176":["67eae7a85e22db2bb0277641bd7eb2e74c3e3bf7589b517d16a5c3502f230b34","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|178":["8ceb251a606c241f8a9bb705aca53dcd00372b25485e734e1988c49e6261125b","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|186":["dfeaaf769a7cf643b1b10740ee2bb18e665620b14dc12749266b2e8b66abed5d","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|191":["d9b043b9401b0dd28bf808bb52e54adde9c70b2798a8744cc1e462dedc6bfe0a","procedure"],"pet-fe0e9cc2d8a73ddfc01c8505|R041128B28|193":["ab380f1a0f042263e614c40e8011c0f907fd9e893a14b0ccc2635897bd5f4303","procedure"],"pet-8aea64afa617367ab93812d6|R061002B18|40":["5f4e2da55b07eb3e1f3d8c663e0939ef3825b48a97205f7fb0f09af90cb58bfb","procedure"],"pet-8aea64afa617367ab93812d6|R061002B18|62":["5816915ae12c9b2589274d8f0bb909df28faf177719355c2a23a2a5c796e36ec","procedure"],"pet-8aea64afa617367ab93812d6|R061002B18|80":["303bb510bbcf56057d6eb50540d7bb3f55a02cbac07db479e87db4f9e952a79d","procedure"],"pet-fc454331709f46b1c84f2473|R070226B07|5":["d227b5f249e40474da426a7fdfbe45ce17502a9651fbcd5c63d555182cc06e5f","procedure"],"pet-4fcc3b27128febd00b2d19bf|R080626B28|136":["80f0d93effafb5721c463bdbbbd2575773d916616e4ec8a3349aa70df3634dcb","procedure"],"pet-dbc8419b96e6ea9487735ec6|R080626B28|136":["80f0d93effafb5721c463bdbbbd2575773d916616e4ec8a3349aa70df3634dcb","procedure"],"pet-86f1203234066fbf93c877cb|R080626B28|136":["80f0d93effafb5721c463bdbbbd2575773d916616e4ec8a3349aa70df3634dcb","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|5":["f1eead8bdccb8fd6b656f73c2e7082c579b6e1a60f913ea5e2e99a4195c1da45","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|5":["f1eead8bdccb8fd6b656f73c2e7082c579b6e1a60f913ea5e2e99a4195c1da45","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|15":["be75c97dcbcc8d132092b1ed71eb18769a62edaef24da59786e66c57d12e40ab","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|15":["be75c97dcbcc8d132092b1ed71eb18769a62edaef24da59786e66c57d12e40ab","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|56":["9f00a3622ee3a1b8848cd67d3bd19cc30e6d4c8568422b9e171ffb03ed8da211","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|56":["9f00a3622ee3a1b8848cd67d3bd19cc30e6d4c8568422b9e171ffb03ed8da211","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|58":["f61d056be088bcb2ab7903e55c626983f4a4d1a6aa5084f3624fee6b990a2690","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|58":["f61d056be088bcb2ab7903e55c626983f4a4d1a6aa5084f3624fee6b990a2690","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|60":["5064137c4a12f3ca8520e3264bf67d1c6d5c3ffc3d96911b7d35a09edc4349f6","question"],"pet-637535b74f83f5874ac0ccd0|R041130B07|60":["5064137c4a12f3ca8520e3264bf67d1c6d5c3ffc3d96911b7d35a09edc4349f6","question"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|61":["bb7a326345f08dfa9830bec7bca1eb889e53305570a034ccc15713a4c1c65d99","question"],"pet-637535b74f83f5874ac0ccd0|R041130B07|61":["bb7a326345f08dfa9830bec7bca1eb889e53305570a034ccc15713a4c1c65d99","question"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|65":["aae172211f707b019223bf66c94e665cad297e22675130d37278fa198840edf3","question"],"pet-637535b74f83f5874ac0ccd0|R041130B07|65":["aae172211f707b019223bf66c94e665cad297e22675130d37278fa198840edf3","question"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|74":["9773c91fff27aa21ffbf5fa9fa24c645903413f4660234d51d2bce7dcd816ea0","question"],"pet-637535b74f83f5874ac0ccd0|R041130B07|74":["9773c91fff27aa21ffbf5fa9fa24c645903413f4660234d51d2bce7dcd816ea0","question"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|77":["4a14088385d22f2a2c05337f8c59fc85cb1979ba6fbe496d6ab3fda48a17af54","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|77":["4a14088385d22f2a2c05337f8c59fc85cb1979ba6fbe496d6ab3fda48a17af54","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|86":["5770043ddb45c2d1bcd3d0f9cc3603ae261fcb4b2d67c7248b4cf0a0874b38ab","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|86":["5770043ddb45c2d1bcd3d0f9cc3603ae261fcb4b2d67c7248b4cf0a0874b38ab","procedure"],"pet-fb5f79d65dd6d710afd7b798|R041130B07|88":["fc2a69796abaebc42f658aba4c5198741a481bb4df5b6c761181c0048d53d6b0","procedure"],"pet-637535b74f83f5874ac0ccd0|R041130B07|88":["fc2a69796abaebc42f658aba4c5198741a481bb4df5b6c761181c0048d53d6b0","procedure"],"pet-ccfd870a85883cef121a11f3|R041129B29|245":["f1b9275e8ba0a859c62370b329bc3ff8aecf575bbe5f03569f2c693b3b99ebc4","procedure"],"pet-7d7030cc69b095b1c7ceab7d|R041129B29|245":["f1b9275e8ba0a859c62370b329bc3ff8aecf575bbe5f03569f2c693b3b99ebc4","procedure"],"pet-ccfd870a85883cef121a11f3|R041129B29|285":["9269b4a411d6916a2c3b01fe30a83fbc7b779d6c420e4d04e7ffa764a5392eb2","procedure"],"pet-7d7030cc69b095b1c7ceab7d|R041129B29|285":["9269b4a411d6916a2c3b01fe30a83fbc7b779d6c420e4d04e7ffa764a5392eb2","procedure"],"pet-ccfd870a85883cef121a11f3|R041129B29|287":["fb9dc0d550121bcc859f86367890dd6480cc247fdd33fa2a7b6ac7f5dba18a75","procedure"],"pet-7d7030cc69b095b1c7ceab7d|R041129B29|287":["fb9dc0d550121bcc859f86367890dd6480cc247fdd33fa2a7b6ac7f5dba18a75","procedure"],"pet-ccfd870a85883cef121a11f3|R041129B29|290":["4b31aa9afbb8dfc91e165c3205788fbcc6e951e8c5896b81e64332d277cf1e5e","procedure"],"pet-7d7030cc69b095b1c7ceab7d|R041129B29|290":["4b31aa9afbb8dfc91e165c3205788fbcc6e951e8c5896b81e64332d277cf1e5e","procedure"],"pet-7e679af28992c3e6403c033a|R060228B28|23":["b0c7e75ca99ed468a9c0522683dd602441bbaef803cddf5027dd6c5c405eaae5","procedure"],"pet-7e679af28992c3e6403c033a|R060228B28|27":["6ff51705344e0d45ecd8f92bd8770247118a1e431fe93a7ec422e868c256259d","procedure"],"pet-bbbe42b4a54e50952d215189|R070723B29|126":["75e1ad2129570a3bc35a5e18c93fa5a40fa510b14e57aafc6d7e56339f635c0b","procedure"],"pet-e51049e222d2f86ca49c3240|R050630B28|5":["dfcb13d186df16f1cac5799b994bde755fe5a5c69120af234e5c81459fd325a6","procedure"],"pet-e51049e222d2f86ca49c3240|R050630B28|54":["e7ae23e8e738a30cc5fdfe22f2703f853388072346a88a842e973230d4348e0d","procedure"],"pet-6e107c4221d093dbdb961634|R040224B03|153":["6107ef3fd8c8f365898bffd68444e1ea836da75ec25b2d0c899247835c006016","procedure"],"pet-6e107c4221d093dbdb961634|R040224B03|169":["b8ffc0f1f7ed0e484bba33094c96962dfd448e282d9e2606e3e40e51e6172667","procedure"],"pet-38a3dac1b57c09bb14e3a9b7|R050630B03|361":["0fcb01b392455a590e4ef15d0303322926270d086fd5238ad1758cca80ca2a00","procedure"],"pet-38a3dac1b57c09bb14e3a9b7|R050630B03|408":["fd5f21d0716373f00d3798dc99390116d249f035720fbbc0399282cc3c540a10","procedure"],"pet-38a3dac1b57c09bb14e3a9b7|R050630B03|410":["365ccce3c5fe8df2210a2410be6107793226ac43f7373a211f1cb98ae2d09503","procedure"],"pet-8eb2b883b0e38effcfd463d6|R060709B28|62":["6f5704517ce16f53f48fc182534f58e728476974221ecf50bbe4b67aadd2511f","procedure"],"pet-8eb2b883b0e38effcfd463d6|R060709B28|172":["3bfb188123dcb0b5913f57ce6e690a0c34182c06100b91ea231e74c8c03aa599","procedure"],"pet-e0f52b5d737c508380ef0d15|R060711B07|5":["8d1b305059329435929a10adf3214b50595fdf5e1c3b073f69c57f027b1f317d","procedure"],"pet-571728abdb1f6eafe07b3ab6|R080224B18|231":["67f07809c5629eb59668bec0d5f1a606b8a9201bf3703c653be60a8c1e29799c","procedure"],"pet-571728abdb1f6eafe07b3ab6|R080224B18|295":["da81c2f85c8bb84977d61bcd47551a6c94cffc3524e11a0af0d32146a2645f7d","procedure"],"pet-bdcf919d1e025b465bbeffb4|R040928B29|49":["b3ae3629209b5c0a0725467dbe7ce1899dd3a6865058c0d37ef08b596ecd70aa","procedure"],"pet-4a0c0a2654f9c44a348fb2c2|R060227B29|226":["ca94620dcaa943cd8f94c18691a6b6054557ef59f69962254c30fde5fc5958da","procedure"],"pet-4a0c0a2654f9c44a348fb2c2|R060227B29|323":["1ca2804ddca13fd625a72b088a632fde9163d2331e1e1cae2dcd503209f5101f","procedure"],"pet-4a0c0a2654f9c44a348fb2c2|R060227B29|324":["1d43381f082d8fb30634d9a0cedcf5577d9b17f89e3568542d3c7c90f79645be","procedure"],"pet-557a3bbe5a6ffb6fc034bf9d|R050222B03|129":["d1bbb5e6d19acbefe78709f9087193da2dbdc4f0c768597a6fad2a5b58bf65cb","procedure"],"pet-557a3bbe5a6ffb6fc034bf9d|R050222B03|151":["dff1a09f1661a476147741dd28ecef525bb716811c155cfcafcff321d78f47be","procedure"],"pet-557a3bbe5a6ffb6fc034bf9d|R050222B03|155":["f107464ebac5f67bea4b5f9c3d86ddc1a9c87714280ccce661ad636bf7bbf0e9","procedure"],"pet-557a3bbe5a6ffb6fc034bf9d|R050222B03|163":["02488d38cc9bbe2ec57e2bfda0dfa92c9777756cabcae7dd02bfbe36cd5d1e08","procedure"],"pet-74e284097c803d0f152c34f2|R080225B03|5":["65693e65b2c52b02134e40d0532a6d5b90c89fb883379659a035690956c67078","procedure"],"pet-d900744d37728358f65bfce6|R041006B18|5":["9549b136ea9a6a198f19197e31059c56941bc2ff82c729bd158fb04e7fb4a0bd","procedure"],"pet-d900744d37728358f65bfce6|R041006B18|20":["2e5f1b934394bcc1fcc43722610dd94758b04d562803516395e359d44bf31545","procedure"],"pet-d900744d37728358f65bfce6|R041006B18|50":["709f438d07b7d4afe50e66017b8bae3832e0debc495f81531a89447fd8c5abbe","procedure"],"pet-d900744d37728358f65bfce6|R041006B18|80":["0616f785ab521d602d7bca401de4ee78f74542aee6d088cd0b020b33a1d3c0d2","procedure"],"pet-3cc236f785c07b985caef53c|R071121B28|336":["6cf23f274f85f483ccc626f21ac4b1dcafabc3d831d26b2837054f49abdd96c6","procedure"],"pet-02393ee05a1da85c481a5dbd|R080220B03|310":["084beab4031f7bc9791511e265619d28c9f837768c01f91a0514b5567d86d029","procedure"],"pet-02393ee05a1da85c481a5dbd|R080220B03|314":["377011f0635438a8be04e46b7c4aedd8199848cefcdc7ef135279a3d7b03a67e","procedure"],"pet-87739610395899bd5906cf11|R080224B29|202":["9cdd4943c5dd3bc3446cdb43d672902fc49d163466709d6497a56c62a047c3c2","procedure"],"pet-87739610395899bd5906cf11|R080224B29|204":["b828fcd10e47ef97ce7b16822fdb9ad3b4e54970d16aacd21328c6890edb0e7a","procedure"],"pet-87739610395899bd5906cf11|R080224B29|315":["a82e5b2a28b68df60af91ee193fe8c6eed3b1ebcc18632eae6710f2007bc38c4","procedure"],"pet-87739610395899bd5906cf11|R080224B29|320":["5fccbebad766fd793d38e330679cefb887f79f4af2ddce4cb0850a07c4a446e4","procedure"],"pet-87739610395899bd5906cf11|R080224B29|322":["10dbf4513672089dea756855d21d00928ecc127083b052d09326611d75b1bc9d","procedure"],"pet-87739610395899bd5906cf11|R080224B29|328":["a20e84cb65f2a6b80b239c337b660ea6992509e67885a83ed9c4e76ac34674dd","procedure"],"pet-87739610395899bd5906cf11|R080224B29|332":["759b3fb3948351b79814f8769b5b2fb4b65f7e3dc23d9edd7de730591500d813","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|43":["efb6ba96be5482caeb605ff72d51343c51fda6b761d150f94842efb582f9fc4c","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|47":["ffe3b1de3126ca1d6b58017e774690a4d972e9678e549eebf81247c36fac7651","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|56":["63323fde3d7f8242fdcc52b5ad4efcb0a44728c7e989188b2d536f90c599e5db","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|57":["da499d92ef9c49076c3efec864c7e278afd7466708686d532bbb992a284e70e4","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|58":["42129a3e6fca711e66d474a227873fdf1b0c878d550730c1b285e5d0c0d766e8","question"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|59":["c25ac4d9b82009e12c478038d3c1efe6046264797b4a4ca2a3845a337ba4891e","procedure"],"pet-c6ccd3041af1bb59c0b55dfe|R050221B07|63":["83af313165cf26d0d89f85a641bff56100139a5ca3e39e2f3e80ec9ef7304b8c","procedure"],"pet-811ac22fe270486cf7bcacac|R050929B28|328":["212e7c57a078bda9994cc249f288e74560cf3bdbe749535c08164441e6bec7aa","procedure"],"pet-811ac22fe270486cf7bcacac|R050929B28|403":["4531e9f29ca2c5c2e17a929b60363a981ec60a5b246c6aa8a8a44a120bd2935d","procedure"],"pet-811ac22fe270486cf7bcacac|R050929B28|407":["6c218f6aa327199d45095efd8ad5a3ca1faefa7caf7ff7cc5ea0ca6164ec8eaf","procedure"],"pet-b284231376da447adf1b7f83|R071121B28|311":["b4103de58a5129f2e428d21c0cc538c4a6b7b0e9d792144640edbfd22ef09191","procedure"],"pet-c7a739cd9cbb17b243064198|R060710B29|98":["4c82006f43d6a2b6eba2dbcb63bb342796cfd1db4c010f20ec9d12b8e5128863","procedure"],"pet-c7a739cd9cbb17b243064198|R060710B29|147":["dd224b6dc27b5d180eadaa4bf6c98c8a45a79031c5e8c95841a701cf10978c64","procedure"],"pet-c7a739cd9cbb17b243064198|R060710B29|148":["1bab6d30c4e6123c63ab16c6ab02d33750404593653bdf72f1066d8f8c478605","procedure"],"pet-c7a739cd9cbb17b243064198|R060710B29|168":["fce3fb335652a3485b703f108aada4f31331b394f9abd054465abdd1420e09bf","procedure"],"pet-8d38d24d7b1582b68b2fc6c2|R041006B18|82":["eee54f6646efbfae522539d6c4460612cb0d0e881e78c0c9220927fc39155917","procedure"],"pet-8d38d24d7b1582b68b2fc6c2|R041006B18|121":["c53c6f349792605f24932e1d24111fcaa82af2450ce212da3ac31213eac7f203","procedure"],"pet-8d38d24d7b1582b68b2fc6c2|R041006B18|147":["b4a9fd2823eec13b66d99526ad6825c7f327be62c291394ed0d00045a56d0276","procedure"],"pet-8d38d24d7b1582b68b2fc6c2|R041006B18|150":["28907d789493c46afafda85332ec4b28bd7b6ca9ef39cc44d61f98405bd04759","procedure"],"pet-1f6dd97167e7e7148ac54811|R050630B03|302":["21883f367205d7b6ac14f832e08484750909f37278053792750632036533991b","procedure"],"pet-1f6dd97167e7e7148ac54811|R050630B03|306":["7c0608bb1aae61aece3d5a0bbc2bb0774b79062fa508d8a8d415196db216f4c8","procedure"],"pet-1f6dd97167e7e7148ac54811|R050630B03|331":["f61f723124bc58b83f7819b43c910a34da1b89c524f045e1ddba497464dd10aa","procedure"],"pet-1f6dd97167e7e7148ac54811|R050630B03|334":["e008f08eeed5575b10930161b899d332daa87f957fbe03daeb102ff465bf00ab","procedure"],"pet-0a25047204a4b4a8bfa54b43|R070722B28|307":["9fd670e8edca95da2367141b6dcea7cef49304fb09d73352c62f1bf700bca749","procedure"],"pet-0a25047204a4b4a8bfa54b43|R070722B28|309":["dba767b6e9a39d5d6924a3cdfcb18b69bb32722aa410a89c188ffa9e028f2ea7","procedure"],"pet-7ca0b0bfab67295417658976|R050929B28|263":["224f7d101908eccf73c02ee7ea6b17345e4f18c7fd890d908331db8aa043738b","procedure"],"pet-7ca0b0bfab67295417658976|R050929B28|307":["40309056ab68e0b2268e35ca0a3c65c370b4433e7e7d16ede3638244836e534b","procedure"],"pet-e436b442ceee53b4608dbf07|R080220B03|265":["bec37a8f388919848aa2ffa059b227004f25c93a0869dcf69dba70852eb2bb03","procedure"],"pet-e436b442ceee53b4608dbf07|R080220B03|269":["fbab659bd5fb41c52d05f94706ec47c206883253a06f45e9bc7519ecfe5ddba0","procedure"],"pet-04f8acf5aac99409aec292c7|R040617B03|323":["f06a28775406d5931602c0f96c496d848851b2e747bc3adcd13d2720a77ca8df","procedure"],"pet-bb92de6b90e5e5f5c0553572|R071125B18|243":["c23a855d05699e1aba9ace60da69c51c921c68edb3ce31fce7613fc5d616fa88","procedure"],"pet-bb92de6b90e5e5f5c0553572|R071125B18|304":["18aea37c85ef26b2c5efe392aa59b6c610d478e7381b96762cc87b107d85db94","procedure"],"pet-fdab2c19c9a88637acb03710|R051127B28|169":["b5b79bd41195a3ac82fe8498eb65b318ca29b0b7d730049c5cf2ddc47a83142b","procedure"],"pet-fdab2c19c9a88637acb03710|R051127B28|187":["ebecbd684dac1d75ae676cd6029de928a2fc894f1e147ab53a3ea46f5c1b35ef","procedure"],"pet-f596264bf86c2dd12db5124e|R080629B29|125":["58bb735b163e87c64b6ad410dde77e0bfddba41ed75eb1ab425a6c5216e78c5b","procedure"],"pet-f596264bf86c2dd12db5124e|R080629B29|127":["37d7971ad6d849e3626b5b81dcb8a57ac4fbcfc54c17996b5d1a38b2cf20be4b","procedure"],"pet-de56b354ec2c3264fe4b24b7|R040617B03|265":["c314e810ac9c50da30fa820bd412a45b70452352b76e11c93f15411be1ad2b7d","procedure"],"pet-de56b354ec2c3264fe4b24b7|R040617B03|267":["f176991933c4973449f95f08c26426474c26422da1fe150871b14a5efabec342","procedure"],"pet-de56b354ec2c3264fe4b24b7|R040617B03|280":["f4f6f130b66f924eb4d4890982eae581fde33410211771c3888492ee15875ef1","caucus","\u4e0d\u63a1\u629e"],"pet-15e8eb24af2dd1a92370164a|R070929B28|353":["ca47fa0bbc6b777a9128d22e31ab90949ad494ec80f077261fc6af40be5bc068","procedure"],"pet-0eebe4d8df243dbeb330df0f|R070929B28|353":["ca47fa0bbc6b777a9128d22e31ab90949ad494ec80f077261fc6af40be5bc068","procedure"],"pet-15e8eb24af2dd1a92370164a|R070929B28|376":["d67eb597741f8b8a7bce74eed0f065bbdc16fd9621cfaaf9cdbe5fd8f059174a","procedure"],"pet-0eebe4d8df243dbeb330df0f|R070929B28|376":["d67eb597741f8b8a7bce74eed0f065bbdc16fd9621cfaaf9cdbe5fd8f059174a","procedure"],"pet-210b7d75e80e4c374f2a5910|R080220B03|286":["36bdeb876eec6f8eb6aa87d52e33372e8c96943eeba4076c1cfde42f20b6146f","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|55":["6a4c771b1db47d8fa805f8efce08b03d4dddf5036b03e075291672975e7c869f","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|57":["c2c66b2e0bac38228553338644e76500884cb30a157632f5667627db31e5d485","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|67":["5d916814ec6d00a5f36601aab29a7ac4c9a5dbb98dccd132f90991a61b7f2858","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|88":["a66edc01b25bfba89acf4f3b431dcd39e27d38ac6a66ead9ebb182b7529203d8","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|90":["94072314501e68e9fc112b25ce3763f8cb308bdcf19aebffb66e7b0a9ae932f0","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|112":["222cdd7737c682c7cb1e1b84161d8174f747f9cae167789a201cb69619262623","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|116":["a93606b9986a8f9969342308693757dcf4000400855a79a7d8346d4db811e074","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|118":["c140757b7c04dc620c628dbdd62de80e15533811b151691a917376992f5bda4b","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|122":["c00e0b629b0571340684d84c76d1dcd286de3c753b719b9cbc900296fc3dc6ec","procedure"],"pet-29e410d58dbef8f9be812097|R041128B28|127":["36071aeaa7ac45497ff72620183bbecb0833884e0e4ae03da8455fdc400084b1","procedure"],"pet-eca93bbe3de8476df37f3836|R080224B18|298":["75e696d9a830db91a59b6979290e18ad943c8007095472d5558b28f797db1530","procedure"],"pet-5d6e2aabc9e760211740ec11|R051128B29|212":["ddf7ddca4fa76c8c1975a189480a7819958fb7a8dea55d626fdc6188f98aaf8c","procedure"],"pet-5d6e2aabc9e760211740ec11|R051128B29|216":["33f8c202266b21ef9cd5909c814761c22fd191062eda1604dcd9b873eff772c4","procedure"],"pet-5d6e2aabc9e760211740ec11|R051128B29|248":["38b0adf24f52fff21aede01bb7c7bca46a1c6e5afa90c204af58341c2ee4e659","procedure"],"pet-5d6e2aabc9e760211740ec11|R051128B29|255":["3f023c458fc2e94f9c556e4fbebce7fe5a5639e13fc929d6b63022bcaa650b50","procedure"],"pet-4c2fb833a9875274950d2ccb|R070929B28|173":["6871fa236012fa6cea9e3951c912cc4d603b6f92105317ed931616e71e0806bf","procedure"],"pet-4c2fb833a9875274950d2ccb|R070929B28|239":["e251685eaef754f16ed421a6e55569fa56b654273b83d1122b329847c8f81d0f","procedure"],"pet-cf1b9e9ca22b660264bf421c|R061125B03|345":["f5d3f74f36bd864446f9d4b6243e5ff94408489799018851d9282c997c7f5536","procedure"],"pet-cf1b9e9ca22b660264bf421c|R061125B03|347":["a75f0894c885cac3dd4b8c8fce8e88091a7a9884efcf8c581d28bcd9207e72e8","procedure"],"pet-cf1b9e9ca22b660264bf421c|R061125B03|351":["e0642abc703b8be70471ddfdd696d2fc997bd2b73737e32df8c32bfe14fb42ab","procedure"],"pet-ddf452646a36d3dda649010d|R070929B28|242":["ec1146474c7dd2f6033706e73c3f29df787d14e43a0ca0c4c461b95d72d8f750","procedure"],"pet-735eee64b5f63a1b5faac445|R040620B29|140":["94113f85c507ac23423cc33a18916eaebb940e1cdd5b507ccf82203c87fa7182","procedure"],"pet-735eee64b5f63a1b5faac445|R040620B29|163":["a530a0fe7a3fb86b8d8b18ae914f82e4893a09eb839bfb344c756e517805da2c","procedure"],"pet-735eee64b5f63a1b5faac445|R040620B29|164":["d928aa20c21bce4c0ded9472c611483a768a2306006c29f211f5dface8bf9176","caucus","\u7d99\u7d9a\u5be9\u67fb"],"pet-db65cdb73991e889aec58c48|R050703B18|127":["943cb649168bce52676edca0426d950eb58f99d0aa3aab0a4f100b74c3d2b4cd","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|129":["2a2158b46b3ef0d1abe13d53522ad5a394b02a410248795b4664aefc5db73a4f","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|130":["762e9da2cb4011793eea4bd567a3c66813c0ad6c2bbbc0bd05f32c8f69e09af8","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|144":["c1480ac206aefe48214959ee3d25d2ee23a007f8ce1e9e1993753cd205ef3859","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|150":["aa6c1843da88032d15a09413974ce516ce356f22afe9408869259fac21cf2076","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|191":["5f8ab09658a0d6b67193881ee0b4a6db1665e2312b514d2404c862650a5bfe18","procedure"],"pet-87bca3d38da96a2b43e20133|R060710B18|163":["06ad1c2764fb80dae456110890d4d4dc044b740a96e56130d595575036d9f917","procedure"],"pet-87bca3d38da96a2b43e20133|R060710B18|196":["405a64bde8951b9adfa2cc50289bb02ff80d76bae93f9bd5be79a11b4f36baa7","procedure"],"pet-87bca3d38da96a2b43e20133|R060710B18|197":["da04f402f58b84c2b26a06f94b5290112f388ca847025f2c22b0dca0f373e281","procedure"],"pet-f846c2c0c7f4f92ee195a88f|R071002B03|10":["bca4b858bea861498498bc7ede2f0c2672ae636ef7fef94b4a3349d38596f046","procedure"],"pet-f846c2c0c7f4f92ee195a88f|R071002B03|44":["f74ab05e2c64cbf4715bc014a84c5929e7c19a23e43e113fad8f250d92d7a9c7","procedure"],"pet-f83e25b33c3aa8721699cadc|R070722B03|371":["88368b9a63bff016e4e855b86fbaaa287a62150fa67d5fa9e8da10ee4dc2edb1","procedure"],"pet-f83e25b33c3aa8721699cadc|R070722B03|373":["76254157a7e30f650560c5b529a452e272d74011fc93b8e6b36fba44ab79452d","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|6":["923fe82e33be4547239e2fec11161cff9b1b23c7c82c305ce955772ad12d72dd","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|40":["629bf924cffd5cbb6658c2839acedbc9ce64b34c589c9a9699439e7eb8ba047f","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|68":["45ebd9c790143c6159e1f4d747e8c6469dd7b17ae78867d761b50ecdbde80e1f","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|92":["cbbd9cb3e4ff5768089fed9c794d4810b49aa8a32af272ec998c84c46acfc8c8","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|103":["a39914b1d68018e626f559d72eb7a442e2d0435803d47a252bbb6151ddd55036","procedure"],"pet-9ac4c88d8dd33a8586032950|R070723B29|105":["360200e01bd3f8b07a1938fc7f3aa43e37b9127967aee2f3a85d71550c377eee","procedure"],"pet-94ba42132b20a1448f6951e6|R051002B29|5":["14475e9ffdfefe4751fabdcf7e8f245cec538026242853d912db8845ea704ae9","procedure"],"pet-94ba42132b20a1448f6951e6|R051002B29|78":["436277e2a0ec7add1b4db812234794130f40ff49b418e428c045379ee29b6e90","procedure"],"pet-94ba42132b20a1448f6951e6|R051002B29|80":["941d9231abc968d0974e88b9c9da6e54a3617c631e1c9b9ebd892f97920caf35","procedure"],"pet-94ba42132b20a1448f6951e6|R051002B29|83":["8ca1d0eb3824168434cdd512dd7d424ac13fbc1fa046a4e92221602c5c5652b7","procedure"],"pet-dcadff47c292d3b2fdbc4374|R060228B03|207":["93ed9ca7d4f18bb68580ffa043ab9a3187124cd5a7caeb9570e0679870b8cf9e","procedure"],"pet-6bff04d782a02d5b90a8c9b1|R070930B29|22":["2d11c6cceedcdc3350bbcf8f0e3e99b8a0372f8e718d75c8a2687402c51cff4a","procedure"],"pet-6bff04d782a02d5b90a8c9b1|R070930B29|78":["3f9987870a1f08caddd383a912729c3bb8f0d18a5583f955b09d3c782a687df7","procedure"],"pet-781842e4d02b4cfda9d95a70|R040617B03|386":["70a760d6312e83b54b0b8f659f7f561750c34ac0558df0b520c913bc8bd4c748","procedure"],"pet-781842e4d02b4cfda9d95a70|R040617B03|399":["8999baa40ae3c0b7971b1abe9a1cb182d6653f5998537658607c380d86dffc78","procedure"],"pet-781842e4d02b4cfda9d95a70|R040617B03|402":["7e831b354a00afbabb5067571c08d6a51009a2b3903ed692a5d7d03cce9e4ccb","procedure"],"pet-781842e4d02b4cfda9d95a70|R040617B03|404":["23c9f2567956f4c6a668eb1dae545fc63f1667702239f5a3b2d4e1ec1d878ac8","procedure"],"pet-5eade82831f0fdfa4b412363|R040222B29|150":["870594e7afec80d54105f1ca71c724fc600b9eeb1feaf86b736f7390d125cee0","procedure"],"pet-5eade82831f0fdfa4b412363|R040222B29|155":["0200850fee559987de0d4b67cec41a33ea96176306c6f930b860b94fab61639c","procedure"],"pet-fbd2d91d8e316202612ec42a|R070930B18|103":["ba00ab1609b697e93641d33bac442a478b6863e44ec9cdeb4504f973175156cc","procedure"],"pet-9553a38818a836e29b0b5c5b|R080220B03|337":["fd467d88f708010ca87ca04bd5e684e61d73134b0d54af9a27e45fcff84efab5","procedure"],"pet-9553a38818a836e29b0b5c5b|R080220B03|347":["eae21e9dc8bae4f4f6961b5df9a3fe8337d7e71dbe6c8040de6b8d0e88702048","procedure"],"pet-859f3ad92dea3cbf7cac70f4|R040617B03|283":["e1128eae586f3361ded7bf1bead90eef2b9756b8fa7d46f3a4e74465ce6596be","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|141":["7eae4a5a05d37abfed4b04c88697fed4ed1deb9c77bd5ff3341edaa433a55834","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|143":["df64ece13f4babf472b5a810787ea10bee683916d7dc4b104324aa474eb1c87f","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|144":["2cb45d70a4f1aaadb6449253c2cf77c1ada818ca20e7f2bbc2665967e60b6b15","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|146":["e990eaff56751bc8fbabed5c45d07111e0baa67518defd6e93848a3c515b6acb","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|166":["4ebe3ca854195549cf895c9e35f36a276189455173efb836656a35b36a346cbf","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|167":["d253b7ab9c71e58fed64c396e5992c3801685607527bc91b6b96ec03551fc35b","procedure"],"pet-3ae7c27a0da407284620556e|R050220B18|219":["bcf355dbdaa02f080e8e0174f65fe0d2ddf5f52ec1c3ce8c69eb359fa6b47e56","procedure"],"pet-ecc374cac2ff2bddc3114211|R041129B29|78":["bb66b2370fbb23ffa959db5812c031ef6ecc43ae76c77f0fbc7485c68e740601","procedure"],"pet-ecc374cac2ff2bddc3114211|R041129B29|106":["478def0305fd0d6b9faac27bf127b4e84330445e62033466e70166e6f06b8f89","procedure"],"pet-ecc374cac2ff2bddc3114211|R041129B29|140":["1a7a8e70f2a1d6f4d66e09e65d56f86d99b99452542ebea350882aa41a122969","procedure"],"pet-0d9977ce3bf4b291c397a1e9|R040620B18|156":["a96c4e4e22e330cf000f1cbd6bb8ecf1e3bed6f1db0a6e5b1fd2e6270c4eb223","procedure"],"pet-0d9977ce3bf4b291c397a1e9|R040620B18|206":["ab76c99b9963ca8a1cc6eea17b8131ee45d61487da26b366e93e742a04e75a66","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|5":["8752bb91dc1bcf121da566ed1a9d795bac5cfc5e1775e142fc5e7654c4fbc5ea","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|73":["27566838953d31e7e96571542bc098e1498c727b512713238b65f8ad874d4840","question"],"pet-71987ca10a1af2e452c550af|R040929B07|85":["0ee6e87e1899ec04390c63e9e85a3e371daf30ee78b0a990665710366b2a2b16","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|92":["1ee5305dad9a29a4b6747f31472500a09946bfc38779310c8a64c103df0a122c","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|93":["736619f36a74a27f06ee664c9ad9005383d9b0c6ca1d5014551f4d59d22cb2a2","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|94":["5b8564cc5b7b2302e05336de38151fc30cf8338d36f2e691096f4e5bb02b5b11","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|101":["f9aa0d3fb48a6ed54fcd0f24e1b7792c5b2bb8a6a4cfd5fe06f8f8997b899357","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|102":["f595b357ec6c6fceb340b0088e9eccf02f8e8b4f7016a07f8c5e93e220f36717","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|105":["0eb7ff2c1454ce7571db2a5b2cebeda5f245c46c1e543eedcfe5a7b93e753915","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|107":["8c294749477f2cdec7ba60d94ec448ea1eb99032be575b2fb80057abbea078c4","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|109":["6b281c1965b3fba313ee053fc43f7cfde6ba4bc43af9511beffe3540f826d003","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|117":["29e4923848a28f50d5297c5016c2e0f0c5a568e649944876d5acc112feccc648","question"],"pet-71987ca10a1af2e452c550af|R040929B07|120":["dd2344d1724ab6c2473f7be40f2c00614b1f73396ff0bfc1be6a5ad2ce29d8fe","question"],"pet-71987ca10a1af2e452c550af|R040929B07|122":["4a62ce4dc8cb263d02468e60bd6679da2b219a4d753ae58ec3ab4152ceb5cc86","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|140":["a36086e208aa7273f9ade04fa8faa023dbc91c633599028deaee136544514c3f","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|141":["d58bf1e3b6697273f4b1af700141b4930dc2e6b2fc37921e4297e15cd6573cb9","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|5":["de41ac89c2078f1c0beca35c56c711f97d20bf3374b96636b2f5eb3346bc5157","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|7":["b9e4a23a75e37c0ffd3fed5eae69a9ece2a84d13c047b2504a314aa6b23f07e0","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|9":["0a9d048c3fdc7fcaf0c20c4db6cd410979efb8b4a82474b77be3ffbf31f7e4a7","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|11":["d87c9b43940a95d2a9c710f4b5e30bf82bfc990da39568952a78ffe5e8814e4f","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|27":["135d44f6a5f82930821e829db6a0d570dd91b1087584ab7bfd48052de01006b4","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|45":["417ff59bfaafe05a2aeb8f2e82797dd094c4e245e7d3163aa5d9e462f22c85e9","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|47":["62b0750ed54a5fb4aafc0069da067c408d6c4c208a1881a852a98b170e757d91","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|49":["6d0ba3489945d43e2ca17d1f13b8e8b84a1e3b709483c3b8b988fc99e27fd872","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|53":["dcb1b9f598bbdff4d78dfe89c4faed78fc8997f04987879ddfb918cb66e777e0","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|73":["1f3fec5c7979358d72c22724fa3bead24b03772a2a1703866cba581091509deb","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|75":["51b6586a525be117b91c5416695caa5ad8d92cd48f245f8160533e2c222cec28","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|77":["2e66a2067774b2c1d8e3cb87fec8dd0443683e20973e5772678350eaed227df4","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|79":["4c02511c0be1b9f69e4f6f068a7a1ff710eaf3b8cc448dc8618931e0158b6080","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|81":["6f93614d793f30bab12f73d37c7500fd33a7901433703263c3b2b6cd71a3314b","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|84":["81e69a8b811d42f4ed49c7d89ae9f40677f2d116225a2cd57e0695e4c14bdedf","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|86":["55fdcc2f41eadfdad5ada17d1586ea03f88c5d2d52536b584f457c5636b60b9b","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|88":["aa3078e84dd733fac9af2422bbc1c9cfa05339d50660866d226e5a489beee4e6","procedure"],"pet-fef699ea2a393b9b2b1de99d|R050224B28|90":["121958fbf8bc339ae8dc0dc8c55cb913c62beb3a23775626c7f1dced25e41387","procedure"],"pet-ce00c6d2b353f6ce36f8abb9|R070221B28|308":["5770691ef496dad219faa1008f39e491867fab3cc6cbfd06de9d45851f2d325b","procedure"],"pet-ce00c6d2b353f6ce36f8abb9|R070221B28|332":["6c16cc5b494b52e034987eeb6d037db1655d0edb2b26d9ccc41352108ac8c66c","procedure"],"pet-ce00c6d2b353f6ce36f8abb9|R070221B28|336":["99350c882a457d713c46cb58f71d13e4ce05afc4c26ffa5c223f3f1d148379bc","procedure"],"pet-ce00c6d2b353f6ce36f8abb9|R070221B28|348":["97088a890c82db8a73195fe346bcebe23cf1e3884162de642713cce64bf87179","procedure"],"pet-f0281544afb550414b9f410e|R050703B29|8":["54a06336fa0b181342c291c596ac3252aeef216e380dc352e193e22467449e59","procedure"],"pet-94b4d64f84940f10d23080bd|R050929B28|222":["79875affda8e6ec91c0dc3e49131ebf9649b764885982f9bdd3276791fa7f55c","procedure"],"pet-d2a7730a7246c78441882475|R050929B28|222":["79875affda8e6ec91c0dc3e49131ebf9649b764885982f9bdd3276791fa7f55c","procedure"],"pet-a7712f9212dd2a87ba67b30a|R041129B18|218":["7a8993c5f2ddd547df3cee0bda148810b1cf343ca3f7982bae83a30783119e4d","procedure"],"pet-a0b2c379fc098d6ff4628221|R041129B18|218":["7a8993c5f2ddd547df3cee0bda148810b1cf343ca3f7982bae83a30783119e4d","procedure"],"pet-e6e3f5a9dc5c37a02774d899|R040617B03|370":["692cad1a7ea11a90fd0f70344aef8396ed4b77d6e1dcf45be2ef5a26b1af189d","procedure"],"pet-8af079e8e5d8f03f2ab308ff|R040927B28|319":["9a6b7a2d12753bde32b97fb7bac441177353af00deb52829e23504b54e3d2ec0","procedure"],"pet-4fcc3b27128febd00b2d19bf|R080626B28|141":["899b7c11fe7d5e5917f8252cf7b54af9a8d1fa30cf6a45363562c15ae4bab366","procedure"],"pet-dbc8419b96e6ea9487735ec6|R080626B28|141":["899b7c11fe7d5e5917f8252cf7b54af9a8d1fa30cf6a45363562c15ae4bab366","procedure"],"pet-86f1203234066fbf93c877cb|R080626B28|141":["899b7c11fe7d5e5917f8252cf7b54af9a8d1fa30cf6a45363562c15ae4bab366","procedure"],"pet-bbbe42b4a54e50952d215189|R070723B29|142":["cf606fffc792b81d27f95838d031af373aa1adf3d93f8772a271dcc97fe25571","procedure"],"pet-bbbe42b4a54e50952d215189|R070723B29|184":["7894c649b158c53b3ec54a0cbd8ae49e82d3024e0f26f589d47634e9e628cb0c","procedure"],"pet-bdcf919d1e025b465bbeffb4|R040928B29|101":["f89cde74a1f31023c81997a7327dfae175e53bb74ab41154be642cce392e96c0","procedure"],"pet-d900744d37728358f65bfce6|R041006B18|77":["7a0f353ef2e4964cd3e85d8a7596f82548edd1a68fe43bec4778a2ba89708d52","procedure"],"pet-87739610395899bd5906cf11|R080224B29|314":["1f3979a99b23c75280686b28b9d15a067644c52e0db91e3ba82e2c87bc54c646","procedure"],"pet-87739610395899bd5906cf11|R080224B29|325":["553488b13365bec5a25362080e7ceedf9f8aa68f2816c603ddf3e94a85213744","procedure"],"pet-811ac22fe270486cf7bcacac|R050929B28|402":["ce1787b5afb6f6202869c0815be0777729ffe734be802be7b9acee78957c8554","procedure"],"pet-8d38d24d7b1582b68b2fc6c2|R041006B18|146":["916277b6078e2c8d7cdede519845402ae171aed124cd4160f821e8260ed3ff67","procedure"],"pet-0a25047204a4b4a8bfa54b43|R070722B28|389":["6ae32dc7823c0aa2273d1aed98bd8f676ee958208d1ff9d8bcc24ce3f3213d67","procedure"],"pet-bb92de6b90e5e5f5c0553572|R071125B18|303":["d1179e14dc856d1aeded2a374560d4f376eeec1c3cd8779927c918d22a6fd619","procedure"],"pet-5d6e2aabc9e760211740ec11|R051128B29|265":["82ddc5e7825e608d37b9f61813620d4d0e042b80c4da122793fdd11ab6c6cde1","procedure"],"pet-db65cdb73991e889aec58c48|R050703B18|147":["d02273fe00cf66f139674c16ef94db171e2f86ceecd1bdb08c54f6402543896a","question"],"pet-9ac4c88d8dd33a8586032950|R070723B29|102":["dc73eb51c4f76b7efd2043e7882c7bcb8f104071d41a73afedda9199c319c572","procedure"],"pet-fbd2d91d8e316202612ec42a|R070930B18|166":["92a46aabf23bae30563030732b852e1545e55ffcbfc4789a4ecd6596da7c3c9b","procedure"],"pet-71987ca10a1af2e452c550af|R040929B07|108":["95626ab44386fc787293504706a1442eea066bf64d58e01acdbf3809fe479f00","procedure"]};
function chairContextWindow(s,sp){
 const a=Array.isArray(s?.speeches)?s.speeches:[],i=a.indexOf(sp);
 if(i<0)return null;
 return {before:a.slice(Math.max(0,i-3),i),after:a.slice(i+1,i+4),all:a.slice(Math.max(0,i-3),i+4)};
}
function chairContextCandidate(s,sp){
 const w=chairContextWindow(s,sp);
 if(!w||!isChairSpeech(sp))return {kind:'unknown',reason:'no_context'};
 const clean=v=>String(v||'').normalize('NFKC').replace(/\s/g,'');
 const text=clean(speechDisplayText({label:sp.speaker,role:sp.role,text:sp.text}));
 const adjacent=[...w.before,...w.after].map(x=>clean(speechDisplayText({label:x.speaker,role:x.role,text:x.text}))).join('。');
 const preceding=w.before.at(-1),following=w.after[0];
 const position=/(?:不採択|趣旨採択|一部採択|採択|継続(?:審査)?)(?:でお願いします|でお願いいたします|ということで)/.exec(text);
 if(/(?:我が|わが|私たちの|私どもの)会派/.test(text)&&position&&!/(?:賛成の方|挙手|お諮り)/.test(text))return {kind:'caucus',reason:'explicit_caucus_position'};
 if(/^(?:反対ということですか|不採択ですか|採択ですね|継続ですね|不採択ですよね)[。？?]?$/.test(text)&&preceding?.role==='member'&&/(?:採択|継続|賛成|反対)/.test(adjacent))return {kind:'procedure',reason:'confirm_other_member_position'};
 if(/^(?:どのぐらいかかりますか|どのくらいかかりますか|何分ぐらい)(?:、目安として)?[。？?]?$/.test(text)&&/(?:休憩|再開|時間を取|時間は|何分)/.test(adjacent))return {kind:'procedure',reason:'meeting_duration'};
 if(/(?:陳情文|事務局).{0,20}朗読(?:を)?(?:していただ|させ)/.test(text)&&following?.role==='staff')return {kind:'procedure',reason:'reading_handoff'};
 if(/(?:事務局|理事者)(?:から|より)(?:の)?説明(?:があります|がございます|を受けます)/.test(text)&&following?.role==='official')return {kind:'procedure',reason:'official_handoff'};
 if(/^(?:はい[、。]?)?(?:ほかに|ほか|他に)(?:御|ご)?(?:質疑|意見|発言)?(?:は|が)?(?:ございませんか|ございますか|ありますか|いかがでしょうか)?[。？?]?$/.test(text)&&w.before.length+w.after.length>0)return {kind:'procedure',reason:'invite_speakers'};
 if(/(?:分かりませんか|何人ぐらい|データは|どのぐらい|手続上問題ないか)/.test(text)&&!/(?:休憩|再開|採決|発言時間)/.test(text)&&['member','official','staff'].includes(following?.role))return {kind:'question',reason:'substantive_question_with_reply'};
 return {kind:'unknown',reason:'needs_review'};
}
function reviewedChairContext(c,s,sp){
 if(!c?.id||!s?.meeting_id||sp?.role!=='chair'||sp.sequence==null)return null;
 const key=[c.id,s.meeting_id,sp.sequence].join('|');
 const row=chairContextEntries[key];if(!row)return null;
 const w=chairContextWindow(s,sp);if(!w||typeof globalThis.petSha256!=='function')return null;
 const payload=JSON.stringify(w.all.map(v=>[v.sequence,v.speaker,v.role,v.text]));
 if(globalThis.petSha256(new TextEncoder().encode(payload))!==row[0])return null;
 return {kind:row[1],position:row[2]||''};
}

function chairSpeechForCase(t,c,s,sp){
 const reviewed=reviewedChairContext(c,s,sp);if(reviewed){const kind=reviewed.kind==="procedure"?"procedure":"question";return {parts:[{kind,text:t}],kind,text:kind==="question"?t:""}}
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
   const review=chair?reviewedChairContext(c,session,sp):null;
   if(evidence&&(!review||review.kind==='caucus')){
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
function detail(){const c=C.find(x=>x.id===params().get('id'));if(!c){main.innerHTML=notice('案件が見つかりません');return}const ids=lastResults.includes(c.id)?lastResults:sortCases(C.filter(x=>x.org===c.org)).map(x=>x.id),i=ids.indexOf(c.id);const body=providedBodyImages(c)+embeddedBody(c)+caseStances(c)+officialRecordPanel(c)+historyView(c)+'<details><summary>公式PDF・関連資料</summary>'+pdfMarkup(c)+'</details>'+(caseStats==='show'?memberSpeechSummaryView(c):'');main.innerHTML='<div class="row between"><a href="#'+E(previousSearch)+'" data-back="1">‹ 元の一覧へ</a><div class="row">'+(i>0?'<a href="#case?id='+E(ids[i-1])+'">‹ 前の案件</a>':'')+'<small>'+(i+1)+' / '+ids.length+'</small>'+(i<ids.length-1?'<a href="#case?id='+E(ids[i+1])+'">次の案件 ›</a>':'')+'</div></div><section id="caseExportContent" class="panel" style="margin-top:14px"><small>'+E(c.org+'議会　｜　'+c.year+'年　｜　'+numberLabel(c))+'</small><h1 style="margin-top:8px">'+E(c.title)+'</h1>'+titleMinutesBadges(c,true)+'<div class="row no-print"><button data-save="'+E(c.id)+'">'+(saved.includes(c.id)?'★ 保存済み':'☆ 調査リストへ')+'</button><button id="copy">引用・URLコピー</button></div>'+caseActions(c)+body+'</section>';document.querySelector('#caseWord').onclick=()=>caseWord(c);document.querySelector('#casePdf').onclick=()=>printCase(c);document.querySelector('#copyShareCase').onclick=async()=>{const url=sharedCaseURL(c);try{await navigator.clipboard.writeText(url);const status=document.querySelector('#shareCopyStatus');if(status)status.textContent='コピーしました'}catch{prompt('共有URLをコピーしてください',url)}};document.querySelector('#copy').onclick=async()=>{const t=c.org+'議会 '+c.year+'年 '+numberLabel(c)+' '+c.title+'\n'+c.source+'\n'+sharedCaseURL(c);try{await navigator.clipboard.writeText(t)}catch{prompt('コピーしてください',t)}}}
function stats(){main.innerHTML=header('統計・比較','取得済み一覧の集計。総受理件数とは異なります。')+metrics()+panel('年度別登録件数',Array.from(new Set(C.map(c=>c.year))).sort((x,y)=>x-y).map(y=>'<h3>'+y+'年</h3>'+unique(C.map(c=>c.org)).sort().map(o=>{const n=C.filter(c=>c.year===y&&c.org===o).length;return '<div class="row" style="margin:8px 0"><span style="width:70px">'+o+'</span><div class="bar"><i style="width:'+n/80*100+'%"></i></div><a href="#search?org='+encodeURIComponent(o)+'&year='+y+'">'+n+'件</a></div>'}).join('')).join(''))+notice('類似案件の自動判定は未整備です。')}
function coverage(){const counts=regionCounts();main.innerHTML=header('収集状況','全国・都道府県別の請願・陳情一覧取得状況')+metrics()+panel('都道府県別取得状況',prefs.map(p=>{const a=O.filter(o=>o.pref===p),t=acquisitionTotals(a,counts);return '<div class="entry"><a href="'+E(regionURL(p))+'">'+E(p)+'</a><p><a href="'+E(regionURL(p,'all'))+'">全 '+a.length+'</a>　／　<a href="'+E(regionURL(p,'missing'))+'">未取得 '+t.missing+'</a>　／　<a href="'+E(regionURL(p,'partial'))+'">一部取得 '+t.partial+'</a>　／　<a href="'+E(regionURL(p,'complete'))+'">全件取得 '+t.complete+'</a></p></div>'}).join(''))+notice('全国の総受理件数・案件網羅率は未確定です。全件取得は確認時点での公式一覧照合済みを示します。')}


let lastTitleJumpHash='';
const titleJumpKind=()=>route()==='case'&&['committee','plenary','pro','con'].includes(params().get('jump'))?params().get('jump'):'';
function revealTitleJump(c,kind){
 const rows=caseHistory(c).filter(x=>kind==='pro'||kind==='con'?x.debate===kind:x.venue===kind);
 if(!rows.length)return;
 if(kind==='pro'||kind==='con'){for(const x of rows)hiddenRoles.delete(x.role)}
 else if(rows.every(x=>hiddenRoles.has(x.role)))hiddenRoles.delete(rows[0].role);
}
function scrollTitleJump(kind,generation){
 const target=main.querySelector(kind==='pro'||kind==='con'?'.historygroup[data-venue="plenary"] [data-debate-direction="'+kind+'"]':'.historygroup[data-venue="'+kind+'"] .history-venue-heading');
 if(!target)return false;
 main.querySelectorAll('.tm-jump-target').forEach(el=>el.classList.remove('tm-jump-target'));
 target.classList.add('tm-jump-target');target.setAttribute('tabindex','-1');
 const hash=location.hash;
 requestAnimationFrame(()=>{if(generation!==renderGeneration||hash!==location.hash||!target.isConnected)return;target.focus({preventScroll:true});target.scrollIntoView({block:'start',behavior:'instant'})});
 return true;
}
(function(){const st=document.createElement('style');st.textContent='.tm-badges a.tm-badge{text-decoration:none;cursor:pointer}.tm-badges a.tm-badge:hover{text-decoration:underline;filter:brightness(.96)}.tm-badges a.tm-badge:focus-visible{outline:3px solid #175c9b;outline-offset:2px}.tm-jump-icon{font-size:15px;font-weight:800;margin-left:2px}.historygroup .tm-jump-target{scroll-margin-top:100px;outline:3px solid #c18b23;outline-offset:3px;box-shadow:0 0 0 5px #f8e9bc}.historygroup tr.tm-jump-target{outline-offset:-3px}@media(max-width:700px){.historygroup .tm-jump-target{scroll-margin-top:85px}}@media print{.historygroup .tm-jump-target{outline:none;box-shadow:none}.tm-jump-icon{display:none}}';document.head.append(st)})();

let renderGeneration=0;
async function render(){
 const generation=++renderGeneration;
 try {
  const jump=titleJumpKind(),jumpPending=!!jump&&lastTitleJumpHash!==location.hash;
  if(!jump)lastTitleJumpHash='';
  if(route()==='case'){
   const id=params().get('id');
   main.textContent='案件データ読み込み中…';
   // A direct case link needs only its verified shard and detail, not every council.
   const c=await window.seiganLoader.detail(id);
   if(generation!==renderGeneration)return;
   if(c){await preparePDFPageIndex();if(generation!==renderGeneration)return;registerPDF(c);registerCaseCoverage(c);if(jumpPending)revealTitleJump(c,jump)}
   const k=location.hash;if(detailRouteKey!==k){detailRouteKey=k;selectedBodyPDF=0;bodyPageOverride=null;if(validSetting(params(),'view',caseViewValid))detailTab='表示切替';else detailTab=c&&bodyPDF(c)?'本文・原本':c&&recordInfo(c).speeches?'表示切替':'基本情報'}const display=resolveCasePresentation();caseView=display.view;caseStats=display.stats;
  }else{
   if(!coverageReady)await prepareCoverage();if(pdfRows.size!==C.length)await preparePDFs();if(route()==='search'&&venueSearchMask(params())){const p=params();main.textContent='本会議・討論検索を確認中…';await prepareVenueSearch(p);}
  }
  if(route()!=='case')detailRouteKey='';if(generation===renderGeneration){renderNow();main.insertAdjacentHTML('afterbegin',modeBar()+minutesQuickLinks());watchTitleMinutesBadges();if(jumpPending&&scrollTitleJump(jump,generation))lastTitleJumpHash=location.hash}
 }catch(e){
  if(generation!==renderGeneration)return;
  main.replaceChildren();
  const p=document.createElement('p');p.textContent='データ読み込みに失敗しました。'+e.message;
  const b=document.createElement('button');b.textContent='再試行';b.onclick=()=>render();main.append(p,b);
 }
}

function renderNow(){const r=route();if(r==='my'||(r==='search'&&params().get('mine')==='1'))browseMode='mine';else if(r==='home'||r==='search')browseMode='all';writeLocal(MODE_KEY,browseMode);document.querySelector('#nav').innerHTML=nav.map(([k,i,t])=>'<a href="#'+k+'" class="'+(k===r?'active':'')+'"><span>'+i+'</span>'+t+'</a>').join('');document.querySelector('#nav').insertAdjacentHTML('afterbegin','<a class="minutes-nav '+(r==='search'&&params().get('record')==='minutes'?'active':'')+'" href="#search?'+(browseMode==='mine'?'mine=1&':'')+'record=minutes"><span>▤</span>議事録が読める案件</a>');document.querySelector('#bottom').innerHTML=nav.filter(x=>['my','home','search','orgs','about'].includes(x[0])).map(([k,i,t])=>'<a href="#'+k+'">'+i+'<br>'+t+'</a>').join('');if(r==='my')myHome();else if(r==='home')home();else if(r==='search')search();else if(r==='orgs')orgs();else if(r==='org')org();else if(r==='case')detail();else if(r==='stats')stats();else if(r==='coverage')coverage();else if(r==='topics')main.innerHTML=header('政策分野')+panel('件名キーワードによる分類','<div class="chips">'+Object.keys(topics).map(t=>'<button data-topic="'+E(t)+'">'+E(t)+'</button>').join('')+'</div>'+notice('暫定分類です。本文を解析した分類ではありません。'));else if(r==='updates')main.innerHTML=header('新着・更新')+panel('2026年の掲載案件',sortCases(C).filter(c=>c.year===2026).slice(0,30).map(entry).join(''))+notice('掲載日・更新履歴の検証は未実施です。');else if(r==='schedule')main.innerHTML=header('審査予定')+notice('審査予定データは未取得です。');else if(r==='saved')main.innerHTML=header('調査リスト')+panel('保存した案件　'+saved.length+'件',C.filter(c=>saved.includes(c.id)).map(c=>entry(c)+'<button data-save="'+E(c.id)+'">削除</button>').join('')||'<p>保存した案件はありません。</p>');else main.innerHTML=header('利用案内')+panel('SEIGAN DB','<p>全国請願・陳情データベース（内部検証版）</p><p>運営：羽田ゆきまさ報道局</p><p>収集情報は公式資料に基づきます。取得範囲の違いにご注意ください。</p>');}
document.addEventListener('click',e=>{const a=e.target.closest('a,button');if(!a)return;const x=a.dataset;if(x.tmJump&&a.getAttribute('href')===location.hash){e.preventDefault();lastTitleJumpHash='';render();return}if(x.scope!==undefined){if(['大田区','千代田区'].includes(x.scope))go('search',{org:x.scope});else if(x.scope==='全国すべて')go('search');else if(x.scope==='東京23区')go('orgs',{pref:'東京都'});else go('orgs');}if(x.topic)go('search',{topic:x.topic});if(x.pref!==undefined)go('orgs',x.pref?{pref:x.pref}:{});if(x.orgid)go('org',{id:x.orgid});if(x.save)toggleSave(x.save);if(x.caseview)setCasePresentation('view',x.caseview);if(x.caseStats)setCasePresentation('stats',x.caseStats);if(x.caseReset)setCasePresentation('reset');if(x.tab){detailTab=x.tab;render()}if(x.preview&&research){e.preventDefault();chosen=x.preview;const y=scrollY;render();scrollTo(0,y);return}if(a.getAttribute('href')?.startsWith('#case')&&route()!=='case'){previousSearch=location.hash.slice(1)||'home';listPosition=scrollY;detailTab='表示切替'}if(x.back){setTimeout(()=>scrollTo(0,listPosition||0),0)}});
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
