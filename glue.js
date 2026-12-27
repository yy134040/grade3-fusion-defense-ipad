'use strict';
/* 融合防线拼装胶水：框架(window.FusionDefense) + 战斗(window.FusionBattle) 单页打通。
   数据流：答题走框架题库并记错题本；战斗融合解锁进图鉴；结算发星/券/掉卡进抽卡经济。
   主线：星轨地图 10 关（FB.CONFIG.levels[11..20]），进度存 FD.state.campaign。 */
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
const ALL_Z=['normal','cone','bucket','runner','tank','knight','alchemist','mech'];
const Z_CN={normal:'普通',cone:'路障',bucket:'铁桶',runner:'疾跑',tank:'坦克',knight:'骑士',alchemist:'药剂师',mech:'机甲'};
const Z_ICON={normal:'🧟',cone:'🚧',bucket:'🪣',runner:'💨',tank:'🚜',knight:'⚔️',alchemist:'⚗️',mech:'🤖'};

/* ===== 主线 10 关（levels[11..20]）：波次 4→7、count/hpMul/融合概率逐关递增，
   僵尸元素逐关解锁（普通/路障→疾跑→铁桶→药剂师→坦克→骑士→机甲），每关末波僵尸王，末关最强 ===== */
const CAMPAIGN=[
 /* 关名, 波数, 首波count, 每波+count, 间隔首→末, hpMul首→末, tier2首→末, tier3首→末, pool */
 ['星穹草坪 · 启程',4,3,1,6.5,5.2,.85,1.08,0,.15,0,0,   ['normal','cone']],
 ['晨星小径',       4,4,1,6.2,4.9,.95,1.18,.05,.24,0,.03,['normal','cone','runner']],
 ['流星坡道',       5,4,1,6.0,4.6,1.02,1.32,.10,.34,0,.06,['normal','cone','runner','bucket']],
 ['月影回廊',       5,5,1,5.8,4.4,1.10,1.42,.15,.42,.02,.09,['normal','cone','runner','bucket','alchemist']],
 ['星尘花园',       5,5,1,5.6,4.2,1.18,1.52,.20,.48,.04,.12,['normal','cone','runner','bucket','alchemist','tank']],
 ['极光哨站',       6,5,1,5.4,4.0,1.26,1.62,.25,.54,.06,.15,['normal','cone','runner','bucket','alchemist','tank','knight']],
 ['彗尾峡谷',       6,6,1,5.2,3.8,1.34,1.72,.30,.58,.08,.18,ALL_Z],
 ['星环要塞',       6,6,1,5.0,3.6,1.42,1.82,.35,.62,.10,.21,ALL_Z],
 ['暗星裂隙',       7,6,1,4.8,3.4,1.50,1.95,.40,.66,.12,.24,ALL_Z],
 ['星穹王座 · 决战',7,7,1,4.6,3.4,1.55,1.95,.45,.70,.15,.28,ALL_Z]
];
const lerp=(a,b,t)=>a+(b-a)*t, r2=v=>Math.round(v*100)/100;
CAMPAIGN.forEach((c,i)=>{
  const [name,nw,c0,cs,i0,i1,h0,h1,t20,t21,t30,t31,pool]=c;
  FB.CONFIG.levels[11+i]={name,waves:Array.from({length:nw},(_,w)=>{
    const t=nw===1?1:w/(nw-1);
    return {count:c0+cs*w,interval:r2(lerp(i0,i1,t)),hpMul:r2(lerp(h0,h1,t)),
      tier2:r2(lerp(t20,t21,t)),tier3:r2(lerp(t30,t31,t)),pool:[...pool],
      boss:w===nw-1};
  })};
});

/* 无尽 / 同学对战关卡（保持原 level 2 / 3 不变） */
FB.CONFIG.levels[2]={name:'无尽防线',waves:Array.from({length:10},(_,i)=>({
  count:7+i*2,interval:Math.max(2.6,5.2-i*.3),hpMul:1.1+i*.22,
  tier2:Math.min(.6,.15+i*.06),tier3:Math.min(.3,i*.04),pool:ALL_Z,boss:i===9}))};
FB.CONFIG.levels[3]={name:'同学对战',waves:[
  {count:6,interval:5.4,hpMul:1.05,tier2:.1,tier3:0,pool:['normal','cone','runner','bucket','alchemist']},
  {count:8,interval:4.8,hpMul:1.25,tier2:.3,tier3:0,pool:ALL_Z},
  {count:10,interval:4.2,hpMul:1.45,tier2:.45,tier3:.12,pool:ALL_Z},
  {count:12,interval:3.8,hpMul:1.65,tier2:.55,tier3:.22,pool:ALL_Z,boss:true}]};

/* ===== 主线进度：FD.state.campaign={unlocked:1,stars:{}}，兼容旧存档 ===== */
function ensureCampaign(){
  const S=FD.state;
  if(!S.campaign||typeof S.campaign!=='object')S.campaign={unlocked:1,stars:{}};
  S.campaign.unlocked=Math.min(10,Math.max(1,parseInt(S.campaign.unlocked,10)||1));
  if(!S.campaign.stars||typeof S.campaign.stars!=='object')S.campaign.stars={};
  return S.campaign;
}
const campaignStars=()=>Object.values(ensureCampaign().stars)
  .reduce((a,v)=>a+(Math.min(3,Math.max(0,parseInt(v,10)||0))),0);
const clearedCount=()=>Object.keys(ensureCampaign().stars)
  .filter(k=>ensureCampaign().stars[k]>0).length;

function renderMap(){
  const track=$('mapTrack');if(!track)return;
  const cp=ensureCampaign(),cleared=clearedCount(),stars=campaignStars();
  const current=cleared>=10?10:Math.min(cp.unlocked,
    [1,2,3,4,5,6,7,8,9,10].find(n=>!(cp.stars[n]>0))||10);
  const pt=$('mapProgText'),pb=$('mapProgBar'),ps=$('mapProgSub');
  if(pt)pt.textContent='主线进度 '+cleared+' / 10 关 · ★ '+stars+' / 30';
  if(pb)pb.style.width=(cleared*10)+'%';
  if(ps)ps.textContent=cleared>=10?'🏆 全部通关啦，你是融合防线大师！可以重打任意关刷满三星。'
    :'已解锁到第 '+cp.unlocked+' 关 · 通关一关解锁下一关 · 少用星辉战车、多答对题拿三星';
  const jp=document.getElementById('journeyProg');
  if(jp)jp.textContent='星轨地图 10 关 · 已解锁第 '+cp.unlocked+' 关 · ★ '+stars+'/30，点我选关';
  track.innerHTML=CAMPAIGN.map((c,i)=>{
    const stage=i+1,lv=FB.CONFIG.levels[10+stage];
    const locked=stage>cp.unlocked,got=Math.min(3,cp.stars[stage]||0);
    const total=lv.waves.reduce((a,w)=>a+w.count+(w.boss?1:0),0);
    const poolIcons=[...new Set(lv.waves.flatMap(w=>w.pool))]
      .map(k=>Z_ICON[k]||'🧟').join('');
    const state=locked?'🔒 未解锁 · 先通关第 '+(stage-1)+' 关'
      :got>0?'✅ 已通关 · 再打一次刷三星'
      :stage===current?'▶ 就打这一关！':'▶ 可以挑战';
    return '<button class="mapNode'+(locked?' locked':'')+(got>0?' cleared':'')
      +(stage===current&&!locked?' current':'')+'" data-stage="'+stage+'"'
      +(locked?' aria-disabled="true"':'')
      +' aria-label="第'+stage+'关 '+lv.name+(locked?'，未解锁':'，'+lv.waves.length+'波')+'">'
      +'<span class="mn-top"><span class="mn-badge">第 '+stage+' 关</span>'
      +'<span class="mn-stars">'+'★'.repeat(got)
      +'<span class="off">'+'☆'.repeat(3-got)+'</span></span></span>'
      +'<span class="mn-name">'+lv.name+'</span>'
      +'<span class="mn-meta">🌊 '+lv.waves.length+' 波 · 🧟 共 '+total+' 只（含僵尸王）<br>'
      +poolIcons+' '+[...new Set(lv.waves.flatMap(w=>w.pool))].map(k=>Z_CN[k]).join('·')+'</span>'
      +'<span class="mn-state">'+state+'</span></button>';
  }).join('');
}
window.__FD_RENDER_MAP__=renderMap;
document.addEventListener('fd:screen',e=>{
  if(e.detail&&e.detail.screen==='map')renderMap();});
const mapTrack=$('mapTrack');
if(mapTrack)mapTrack.addEventListener('click',e=>{
  const b=e.target.closest('[data-stage]');if(!b)return;
  const stage=parseInt(b.dataset.stage,10),cp=ensureCampaign();
  if(stage>cp.unlocked){
    if(FD.toast)FD.toast('🔒 第 '+stage+' 关未解锁，先通关第 '+(stage-1)+' 关吧！');
    return;}
  try{startMode('main',stage);}catch(err){console.error('startMode error',err);
    if(FD.toast)FD.toast('进入战斗失败：'+(err&&err.message||err));}
});

let mode='main', stage=1, rival=null, settled=false, lastQuizItem=null;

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
  /* 主线胜利：记星级（只升不降）+ 解锁下一关，存 localStorage（经 FD.save） */
  let campaignLine='';
  if(mode==='main'&&res.win){
    const cp=ensureCampaign();
    cp.stars[stage]=Math.max(cp.stars[stage]||0,Math.min(3,res.stars||1));
    const before=cp.unlocked;
    cp.unlocked=Math.max(cp.unlocked,Math.min(10,stage+1));
    FD.save();renderMap();
    campaignLine=stage>=10
      ?'<br><b style="color:#ffd75e">🏆 主线全部通关！星穹王座守住啦！</b>'
      :cp.unlocked>before
        ?'<br><b style="color:#7dffb0">🗺️ 已解锁第 '+(stage+1)+' 关「'
          +FB.CONFIG.levels[11+stage].name+'」！</b>'
        :'<br><span style="opacity:.9">第 '+stage+' 关星级 ★'+cp.stars[stage]+' 已记录</span>';
  }
  const msg=$('endMsg');
  if(msg){
    let line='<br><b style="color:#ffd75e">结算奖励：⭐ +'+stars+(tickets?' · 🎡 转盘券 +1':'')+'</b>';
    if(out.dropped)line+='<br>🃏 掉落卡牌：<b>'+out.dropped.card.name+'</b>'+(out.dropped.isNew?'（NEW！已加入图鉴）':'');
    line+=campaignLine;
    line+='<br><span style="opacity:.9">星星可以去抽卡，融合形态已记入图鉴</span>';
    msg.innerHTML+=line;
  }
  const next=$('endNextBtn'),map=$('endMapBtn');
  if(next)next.style.display=(mode==='main'&&res.win&&stage<10)?'':'none';
  if(map)map.style.display=(mode==='main')?'':'none';
}
function leaveBattle(screen){
  window.__FD_BATTLE_ACTIVE__=false;
  if(FB.stop)FB.stop();
  FD.go(screen||'hall');
}
function startMode(m,stageArg){
  mode=m;settled=false;
  if(m==='main'){
    stage=Math.min(10,Math.max(1,parseInt(stageArg,10)||ensureCampaign().unlocked));
    if(stage>ensureCampaign().unlocked){
      if(FD.toast)FD.toast('🔒 第 '+stage+' 关未解锁，先通关上一关吧！');
      FD.go('map');return;}
  }
  rival=m==='classmate'?(FD.Roster.randomRival()||
    ['AI 同学小明','AI 同学小红','AI 同学小刚','AI 同学小丽'][Math.floor(Math.random()*4)]):null;
  const level=m==='endless'?2:m==='classmate'?3:10+stage;
  window.__FD_BATTLE_LEVEL__=level;
  window.__FD_BATTLE_ACTIVE__=true;
  FD.go('battle');
  if(FB.setSound)FB.setSound(FD.state.sound);
  FB.start({level,autoStart:false,questionProvider,onEnd});
  const title=m==='main'
    ?'✦ 第 '+stage+' 关 · '+FB.CONFIG.levels[level].name+' ✦'
    :{endless:'♾️ 无尽防线 · 守住 10 波！',
      classmate:'⚔️ 同学对战 · vs '+rival}[m];
  const h=document.querySelector('#startM h2');if(h)h.textContent=title;
  const sb=$('startBtn');if(sb)sb.textContent=m==='classmate'?'开始对战':'开始战斗';
  requestAnimationFrame(()=>dispatchEvent(new Event('resize')));
  setTimeout(()=>dispatchEvent(new Event('resize')),350);
}
/* 大厅主线卡先进星轨地图选关；无尽/同学保持原入口直达战斗 */
FD.Battle.register('main',()=>{renderMap();FD.go('map');});
['endless','classmate'].forEach(m=>FD.Battle.register(m,()=>{
  try{startMode(m);}catch(e){console.error('startMode error',e);
    if(FD.toast)FD.toast('进入战斗失败：'+(e&&e.message||e));}}));

/* 战斗内导航按钮：返回大厅 / 结算下一关·地图·去抽卡·图鉴（单页内完成，不跳独立页面） */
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
  const wrap=document.createElement('div');
  wrap.style.cssText='margin-top:10px;display:flex;flex-wrap:wrap;justify-content:center';
  const mk=(id,text,gold,fn)=>{
    const b=document.createElement('button');b.id=id;b.textContent=text;
    if(gold)b.className='gold';
    b.style.cssText='font-size:17px;padding:12px 26px;margin:4px';
    b.onclick=fn;return b;};
  const next=mk('endNextBtn','▶ 下一关',true,()=>{
    try{startMode('main',Math.min(10,stage+1));}catch(e){
      console.error('next stage error',e);
      if(FD.toast)FD.toast('进入下一关失败：'+(e&&e.message||e));}});
  next.style.display='none';
  const map=mk('endMapBtn','🗺️ 关卡地图',false,()=>leaveBattle('map'));
  map.style.display='none';
  wrap.append(next,map,
    mk('endHallBtn','🏠 返回大厅',false,()=>leaveBattle('hall')),
    mk('endGachaBtn','🃏 去抽卡',true,()=>leaveBattle('gacha')),
    mk('endAlbumBtn','📖 看图鉴',false,()=>leaveBattle('album')));
  endPanel.appendChild(wrap);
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
ensureCampaign();renderMap();
window.__FD_ASSEMBLY__={startMode,leaveBattle,renderMap,
  get mode(){return mode},get stage(){return stage},get rival(){return rival},
  get campaign(){return ensureCampaign()}};
})();
