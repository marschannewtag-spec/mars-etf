"use strict";
const {describe,it}=require('./harness.js');
const fs=require('fs'),path=require('path'),vm=require('vm');
const html=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');
const start=html.indexOf('async function runCheck(){');
const end=html.indexOf('$("btnCheck").onclick=runCheck;',start);
if(start<0||end<0)throw Error('找不到 runCheck');
describe('月檢 · 更新失敗撤除舊訂單',()=>{
  it('等待網路時即撤下舊訂單，失敗後不推進持倉且可重試',async a=>{
    const nodes={};
    const $=id=>nodes[id]||(nodes[id]={textContent:'',innerHTML:'',disabled:false,replaceChildren(){this.innerHTML=''}});
    $('sugBox').innerHTML='<button>舊訂單套用</button>';
    let reject,rendered=false,verdict='';
    const context={$,fresh:{},Q:{sig:{risk_flag:false}},marketLoadState:'ready',readUI(){},syncTabs(){},log(){},fetchAll:()=>new Promise((_,no)=>{reject=no}),
      render(){rendered=true},setVerdict(title){verdict=title},toast(){}};
    vm.createContext(context);vm.runInContext(html.slice(start,end),context);
    const healthStart=html.indexOf('function renderHealth(){');
    const healthEnd=html.indexOf('$("btnPrivacy").onclick=',healthStart);
    a.ok(healthStart>=0&&healthEnd>healthStart);
    vm.runInContext(html.slice(healthStart,healthEnd),context);
    const pending=context.runCheck();
    a.strictEqual($('sugBox').innerHTML,'');
    a.strictEqual($('btnCheck').disabled,true);
    reject(new Error('synthetic network failure'));await pending;
    a.strictEqual($('sugBox').innerHTML,'');
    a.strictEqual(rendered,false);
    a.strictEqual(verdict,'暫停操作');
    a.strictEqual($('btnCheck').disabled,false);
    a.strictEqual($('btnRefresh').disabled,false);
    a.match($('dataHealth').textContent,/更新失敗/);
    a.strictEqual(context.Q.sig,null,'不得讓後續操作沿用舊市場訊號');
    a.strictEqual(context.marketLoadState,'error');
    // 真正執行 render(false)，防止其他重繪路徑覆寫失敗狀態。
    const EG=require('../engine/engine.js');
    const ctx={inst:[],units:{},cost:{},prem:{},prices:{},fx:null,cashTWD:0,cashUSD:0};
    Object.assign(context,{EG,P:EG.PARAMS,S:{units:{},cost:{},prem:{},peak:0,tierTc:0.2},
      engCtx:()=>ctx,totals:()=>EG.totals(ctx),LIVE:()=>[],todayTPE:()=>"2026-11-30",
      sigBad:EG.validateSignal,fin:x=>Number.isFinite(x)&&x>0,fmt:String,
      document:{querySelectorAll:()=>[]}});
    for(const id of ['tmark','ddFill','aCore','aSat','aCash','cashFill','cashTick'])$(id).style={};
    const renderStart=html.indexOf('function render(mutate){');
    const renderEnd=html.indexOf('function orderText(',renderStart);
    a.ok(renderStart>=0&&renderEnd>renderStart);
    vm.runInContext(html.slice(renderStart,renderEnd),context);
    $('vTripSub').textContent='觸發!下次月檢裁決出場';
    context.render(false);
    a.match($('dataHealth').textContent,/更新失敗/,'重繪不得清除更新失敗狀態');
    a.strictEqual($('lampPill').textContent,'本次更新失敗');
    a.strictEqual($('vVIXsub').textContent,'資料暫缺','缺資料不能顯示低於風險門檻');
    a.strictEqual($('vTripSub').textContent,'資料暫缺','失效後不得殘留上次扳機狀態');
  });
  it('資料取得後的處理例外不能誤稱網路失敗',async a=>{
    const nodes={};const $=id=>nodes[id]||(nodes[id]={replaceChildren(){},textContent:''});
    let message='';
    const context={$,fresh:{},Q:{},marketLoadState:'ready',readUI(){},syncTabs(){},renderHealth(){},log(){},toast(){},
      fetchAll:async()=>{},todayTPE:()=>'',engCtx:()=>({}),EG:{gateReasons:()=>[]},
      render:()=>({V:1}),makePlan(){throw Error('synthetic calculation failure')},
      setVerdict(title,sub){message=sub}};
    vm.createContext(context);vm.runInContext(html.slice(start,end),context);
    await context.runCheck();
    a.strictEqual(context.marketLoadState,'calculation-error');
    a.match(message,/峰值或分層可能已更新/);
    a.strictEqual($('lampPill').textContent,'月檢處理出錯');
    a.strictEqual($('btnCheck').disabled,false);
  });
});

describe('共用抓價 · 所有入口失敗撤除舊資料',()=>{
  it('真實抓價成功後呈現例外，月檢須分類為處理錯誤',async a=>{
    const nodes={};const $=id=>nodes[id]||(nodes[id]={textContent:'',replaceChildren(){}});
    const context={$,fresh:{},Q:{},marketLoadState:'idle',LIVE:()=>[],sanad:x=>x,
      j:async p=>p==='/signal'?{fresh:true}:{last:['2026-12-01',33]},fetchHb:async()=>null,
      render(){throw Error('synthetic presentation failure')},renderHealth(){},setVerdict(){},
      readUI(){},syncTabs(){},log(){},toast(){}};
    vm.createContext(context);
    const from=html.indexOf('async function fetchAll(){');
    const to=html.indexOf('/* 以下皆為共用引擎',from);
    vm.runInContext(html.slice(from,to)+html.slice(start,end),context);
    await context.runCheck();
    a.strictEqual(context.marketLoadState,'calculation-error');
    a.strictEqual($('lampPill').textContent,'月檢處理出錯');
    a.strictEqual(context.Q.sig,null);
    a.strictEqual($('btnCheck').disabled,false);
  });
  it('訊號失敗清除舊價格與訂單，重試成功才恢復可用資料',async a=>{
    const from=html.indexOf('async function fetchAll(){');
    const to=html.indexOf('/* 以下皆為共用引擎',from);
    a.ok(from>=0&&to>from);
    const nodes={};const $=id=>nodes[id]||(nodes[id]={innerHTML:'old order',textContent:'',replaceChildren(){this.innerHTML=''}});
    let fail=true;
    const context={$,fresh:{},Q:{sig:{old:true},px:{TEST:50},fx:32,hb:{}},marketLoadState:'ready',
      EG:require('../engine/engine.js'),todayTPE:()=>'2026-12-02',LIVE:()=>[{id:'TEST'}],sanad:x=>x,fetchHb:async()=>null,fetchPx:async()=>60,
      j:async p=>{if(p==='/signal'){if(fail)throw Error('synthetic offline');return {fresh:true}}return {last:['2026-12-01',33]}},
      render(){},renderHealth(){},setVerdict(){}};
    vm.createContext(context);vm.runInContext(html.slice(from,to),context);
    const pending=context.fetchAll();
    a.strictEqual($('sugBox').innerHTML,'','其他入口更新時也撤除舊月檢訂單');
    a.strictEqual($('addOut').innerHTML,'','舊加碼試算同步撤除');
    await a.rejects(pending,/synthetic offline/);
    a.strictEqual(context.Q.sig,null);
    a.strictEqual(Object.keys(context.Q.px).length,0,'解析庫存不得用失敗前的舊價核對');
    a.strictEqual(context.Q.fx,null);
    a.strictEqual(context.marketLoadState,'error');
    fail=false;await context.fetchAll();
    a.strictEqual(context.Q.px.TEST,60);
    a.strictEqual(context.Q.fx,33);
    a.strictEqual(context.Q.sig.fresh,true);
    a.strictEqual(context.marketLoadState,'ready');
  });
});
