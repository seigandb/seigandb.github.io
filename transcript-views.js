/* HDI shared transcript renderer v1.0.0 — program only, Apache-2.0 planned.
 * Inputs are records plus adapter callbacks returning escaped/trusted HTML.
 * Classification, source data, filtering, and navigation remain in each application.
 */
(function(g){
'use strict';
const views=Object.freeze([['cards','色分けカード'],['editorial','報道記事風'],['chat','対話形式'],['line','LINE風'],['compact','コンパクト'],['timeline','時系列'],['table','一覧表'],['minutes','議事録風']].map(Object.freeze));
const minutes=Object.freeze([Object.freeze(['standard','標準']),...views,Object.freeze(['raw','原文抽出'])]);
const normalize=(v,f='standard')=>{v=v==='card'?'cards':v;return minutes.some(x=>x[0]===v)?v:f;};
function render(caseView,a,{meta,src,tag,h,p,jumpAttr,content,label,date}){
let body='';
 if(caseView==='line')body='<div class="casechat">'+a.map(x=>'<div class="chatitem role-'+x.role+(x.role==='official'?' right':'')+(['chair','procedure','result'].includes(x.role)?' center':'')+'"'+jumpAttr(x)+'>'+meta(x)+'<div class="chatlabel">'+label(x)+' '+tag(x)+'</div><div class="bubble">'+content(x)+'</div>'+src(x)+'</div>').join('')+'</div>';
 else if(caseView==='cards')body='<div class="recordcards">'+a.map(x=>'<article class="recordcard role-'+x.role+'"'+jumpAttr(x)+'>'+tag(x)+meta(x)+h(x)+p(x)+src(x)+'</article>').join('')+'</div>';
 else if(caseView==='editorial')body='<div class="editorialview">'+a.map(x=>'<section'+jumpAttr(x)+'>'+meta(x)+h(x)+p(x)+src(x)+'</section>').join('')+'</div>';
 else if(caseView==='chat')body='<div class="dialogview">'+a.map(x=>'<article class="dialogrecord role-'+x.role+'"'+jumpAttr(x)+'><div>'+tag(x)+h(x)+meta(x)+'</div><div>'+p(x)+src(x)+'</div></article>').join('')+'</div>';
 else if(caseView==='compact')body='<div class="compactview">'+a.map(x=>'<article'+jumpAttr(x)+'>'+meta(x)+' <strong>'+label(x)+'</strong> '+tag(x)+' '+content(x)+' '+src(x)+'</article>').join('')+'</div>';
 else if(caseView==='timeline')body='<ol class="casetime">'+a.map(x=>'<li'+jumpAttr(x)+'>'+meta(x)+h(x)+p(x)+src(x)+'</li>').join('')+'</ol>';
 else if(caseView==='minutes')body='<div class="caseminutes">'+a.map(x=>'<article'+jumpAttr(x)+'>'+meta(x)+h(x)+p(x)+src(x)+'</article>').join('')+'</div>';
 else if(caseView==='standard')body='<div class="hdv-standard">'+a.map(x=>'<article'+jumpAttr(x)+'>'+meta(x)+h(x)+p(x)+src(x)+'</article>').join('')+'</div>';
 else body='<div class="tablewrap"><table><thead><tr><th>日付</th><th>記録種別</th><th>内容</th></tr></thead><tbody>'+a.map(x=>'<tr'+jumpAttr(x)+'><td>'+date(x)+'</td><td>'+label(x)+'</td><td>'+content(x)+' '+src(x)+'</td></tr>').join('')+'</tbody></table></div>';
 return body;
}
g.HDITranscriptViews=Object.freeze({version:'1.0.0',views,minutes,normalize,render});
})(globalThis);
