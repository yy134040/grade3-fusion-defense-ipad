'use strict';
/* 融合防线第二阶段拼装胶水：框架(window.FusionDefense) + 战斗(window.FusionBattle) 单页打通。
   数据流：答题走框架题库并记错题本；战斗融合解锁进图鉴；结算发星/券/掉卡进抽卡经济。 */
(function(){
const FD=window.FusionDefense, FB=window.FusionBattle;
if(!FD){console.error('拼装失败：框架未加载');return;}
if(!FB){/* 战斗模块异常时也注册入口，给可见提示，绝不回退旧占位弹窗 */
  const msg='战斗加载失败：'+(window.__FD_BATTLE_ERROR__||'未知错误')+'，请重新打开游戏';
  ['main','endless','classmate'].forEach(m=>FD.Battle.register(m,()=>{
    if(FD.toast)FD.toast(msg); else alert(msg);}));
  console.error('拼装失败：战斗模块未加载',window.__FD_BATTLE_ERROR__);return;}
const $=id=>document.getElementById(id);
const SUBJECT_CN={chinese:'语文',math:'数学',english:'英语',math99:'九九乘法表'};

/* 无尽 / 同学对战关卡（复用战斗 CONFIG 波次结构） */
const ALL_Z=['normal','cone','bucket','runner','tank','knight','alchemist','mech'];
FB.CONFIG.levels[2]={name:'无尽防线',waves:Array.from({length:10},(_,i)=>({
  count:7+i*2,interval:Math.max(2.6,5.2-i*.3),hpMul:1.1+i*.22,
  tier2:Math.min(.6,.15+i*.06),tier3:Math.min(.3,i*.04),pool:ALL_Z,boss:i===9}))};
FB.CONFIG.levels[3]={name:'同学对战',waves:[
  {count:6,interval:5.4,hpMul:1.05,tier2:.1,tier3:0,pool:['normal','cone','runner','bucket','alchemist']},
  {count:8,interval:4.8,hpMul:1.25,tier2:.3,tier3:0,pool:ALL_Z},
  {count:10,interval:4.2,hpMul:1.45,tier2:.45,tier3:.12,pool:ALL_Z},
  {count:12,interval:3.8,hpMul:1.65,tier2:.55,tier3:.22,pool:ALL_Z,boss:true}]};

let mode='main', rival=null, settled=false, lastQuizItem=null;

/* 答题：框架题库出题，战斗负责阳光奖励，答题结果回写框架错题本/战报 */
function questionProvider(){
  const item=FD.Quiz.draw(FD.state.subject);
  if(!item)return null;
  lastQuizItem=item;
  const opts=item.opts.map(String);
  return {subject:SUBJECT_CN[item.subject]||'三年级',question:item.q,
          options:opts,answer:Math.max(0,opts.indexOf(String(item.ans)))};
}
window.__FD_QUIZ_RESULT__=function(correct){
  const S=FD.state,item=lastQuizItem;if(!item)return;
  S.records.answered++;
  if(correct){S.records.correct++;S.wrong=S.wrong.filter(w=>w.q!==item.q);}
  else if(!S.wrong.some(w=>w.q===item.q))
    S.wrong.push({subject:item.subject,q:item.q,opts:item.opts,ans:item.ans,exp:item.exp});
  FD.save();
};
/* 战斗融合发现 -> 图鉴解锁 */
window.__FD_ON_DISCOVER__=function(id){FD.Cards.discover(id);};

function dropCardFor(res){
  if(!res.win)return null;
  const tier=res.stars>=3?3:res.stars===2?2:1;
  const pool=FD.cards.filter(c=>c.faction==='zombie'&&c.tier===tier);
  return pool.length?pool[Math.floor(Math.random()*pool.length)].id:null;
}
function onEnd(res){
  if(settled)return;settled=true;
  (res.fusions||[]).forEach(id=>FD.Cards.discover(id));
  const stars=res.win?30+res.stars*20+(mode==='classmate'?20:0):10;
  const tickets=res.win&&res.stars>=3?1:0;
  const drop=dropCardFor(res);
  const out=FD.Battle.settle({stars,tickets,dropCard:drop});
  const msg=$('endMsg');
  if(msg){
    let line='<br><b style="color:#ffd75e">结算奖励：⭐ +'+stars+(tickets?' · 🎡 转盘券 +1':'')+'</b>';
    if(out.dropped)line+='<br>🃏 掉落卡牌：<b>'+out.dropped.card.name+'</b>'+(out.dropped.isNew?'（NEW！已加入图鉴）':'');
    line+='<br><span style="opacity:.9">星星可以去抽卡，融合形态已记入图鉴</span>';
    msg.innerHTML+=line;
  }
}
function leaveBattle(screen){
  window.__FD_BATTLE_ACTIVE__=false;
  if(FB.stop)FB.stop();
  FD.go(screen||'hall');
}
function startMode(m){
  mode=m;settled=false;
  rival=m==='classmate'?(FD.Roster.randomRival()||
    ['AI 同学小明','AI 同学小红','AI 同学小刚','AI 同学小丽'][Math.floor(Math.random()*4)]):null;
  const level=m==='endless'?2:m==='classmate'?3:1;
  window.__FD_BATTLE_LEVEL__=level;
  window.__FD_BATTLE_ACTIVE__=true;
  FD.go('battle');
  if(FB.setSound)FB.setSound(FD.state.sound);
  FB.start({level,autoStart:false,questionProvider,onEnd});
  const title={main:'✦ 融合防线 · 主线闯关 ✦',endless:'♾️ 无尽防线 · 守住 10 波！',
               classmate:'⚔️ 同学对战 · vs '+rival}[m];
  const h=document.querySelector('#startM h2');if(h)h.textContent=title;
  const sb=$('startBtn');if(sb)sb.textContent=m==='classmate'?'开始对战':'开始战斗';
  requestAnimationFrame(()=>dispatchEvent(new Event('resize')));
  setTimeout(()=>dispatchEvent(new Event('resize')),350);
}
['main','endless','classmate'].forEach(m=>FD.Battle.register(m,()=>{
  try{startMode(m);}catch(e){console.error('startMode error',e);
    if(FD.toast)FD.toast('进入战斗失败：'+(e&&e.message||e));}}));

/* 战斗内导航按钮：返回大厅 / 结算去抽卡·图鉴（单页内完成，不跳独立页面） */
const hud=$('hud');
if(hud&&!$('battleHomeBtn')){
  const b=document.createElement('button');b.id='battleHomeBtn';b.textContent='🏠 大厅';
  b.title='返回模式大厅';b.onclick=()=>leaveBattle('hall');
  hud.appendChild(b);
}
const pausePanel=document.querySelector('#pauseM .panel');
if(pausePanel&&!$('pauseHomeBtn')){
  const b=document.createElement('button');b.id='pauseHomeBtn';b.textContent='🏠 返回大厅';
  b.style.cssText='font-size:17px;padding:12px 26px';
  b.onclick=()=>leaveBattle('hall');pausePanel.appendChild(b);
}
const endPanel=document.querySelector('#endM .panel');
if(endPanel&&!$('endHallBtn')){
  const wrap=document.createElement('div');wrap.style.marginTop='10px';
  const hall=document.createElement('button');hall.id='endHallBtn';hall.textContent='🏠 返回大厅';
  hall.style.cssText='font-size:17px;padding:12px 26px;margin:4px';
  hall.onclick=()=>leaveBattle('hall');
  const gacha=document.createElement('button');gacha.id='endGachaBtn';gacha.textContent='🃏 去抽卡';
  gacha.className='gold';gacha.style.cssText='font-size:17px;padding:12px 26px;margin:4px';
  gacha.onclick=()=>leaveBattle('gacha');
  const album=document.createElement('button');album.id='endAlbumBtn';album.textContent='📖 看图鉴';
  album.style.cssText='font-size:17px;padding:12px 26px;margin:4px';
  album.onclick=()=>leaveBattle('album');
  wrap.append(hall,gacha,album);endPanel.appendChild(wrap);
}
const again=$('againBtn');
if(again)again.addEventListener('click',()=>{settled=false;window.__FD_BATTLE_ACTIVE__=true;});
/* 战斗声音开关与框架设置同步 */
const bs=$('battleSoundBtn');
if(bs)bs.addEventListener('click',()=>{
  FD.state.sound=bs.textContent.includes('🔊');FD.save();
  ['#soundBtn','#soundBtn2'].forEach(id=>{const e=document.querySelector(id);
    if(e)e.textContent=FD.state.sound?'🔊':'🔇';});
});
window.__FD_ASSEMBLY__={startMode,leaveBattle,get mode(){return mode},get rival(){return rival}};
})();
