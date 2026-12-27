try{
/* 融合防线战斗核心 battle.js —— 可独立拼装：宿主页先提供
   window.__FD_RECIPES__（recipes.json 内容）与 window.__FD_SPRITES__（id->图片URL/dataURI），
   再引入本文件，调用 FusionBattle.start({level,questionProvider,onEnd})。 */
(function(){
'use strict';
const RECIPES=(typeof window!=='undefined'&&window.__FD_RECIPES__)||[];
const SPRITES=(typeof window!=='undefined'&&window.__FD_SPRITES__)||{};

/* ================= 数值框架（可调参数集中在此） ================= */
const CONFIG={
  rows:5, cols:8,
  startSun:250,
  skySun:{value:25,interval:11,autoCollectAfter:6},
  quiz:{reward:50,streakBonus:25,streakAt:3,cooldown:6,wrongCooldown:3},
  bulletSpeed:3.4,              // 格/秒
  mowerSpeed:3.6,               // 格/秒
  waveRestSec:4,                // 波间休息
  waveClearSun:25,              // 每波守住奖励阳光
  /* 基础植物属性：融合形态的全部属性由这些基础值按 derive 规则叠加推导 */
  plantBase:{
    sun:   {cost:50, hp:340, sunValue:25, sunInterval:11,            cooldown:3, desc:'生产阳光'},
    pea:   {cost:100,hp:360, dmg:27, rate:1.35,                    cooldown:3, desc:'发射豌豆'},
    ice:   {cost:125,hp:340, dmg:15, rate:1.5, slowFactor:.45,slowDur:3, cooldown:4, desc:'冰弹减速僵尸'},
    nut:   {cost:75, hp:1450,regen:6, thorns:10,                   cooldown:5, desc:'盾墙承伤+反伤'},
    fire:  {cost:150,hp:340, novaDmg:85,novaRadius:1.35,novaInterval:4.5,burnDps:9,burnDur:3, cooldown:6, desc:'火焰新星+点燃'},
    mine:  {cost:50, hp:300, blastDmg:560,blastRadius:.95,armTime:3,regrowTime:11, cooldown:5, desc:'埋伏爆炸（会再生）'},
    magnet:{cost:100,hp:340, zapDmg:22,zapInterval:3.4,zapRange:3.2,armorStrip:150,stunDur:.45, cooldown:4, desc:'磁电控场+吸铁甲'},
    corn:  {cost:200,hp:420, dmg:72, rate:2.6, splashRadius:.62,splashRatio:.45,knockback:.09, cooldown:6, desc:'玉米重炮溅射击退'}
  },
  /* 基础僵尸属性：speed 单位 格/秒，armor 为先吸收伤害的护甲池 */
  zombieBase:{
    normal:   {hp:215, armor:0,   speed:.082, dmg:30},
    cone:     {hp:215, armor:190, speed:.082, dmg:30},
    bucket:   {hp:230, armor:430, speed:.078, dmg:34, metal:true},
    runner:   {hp:175, armor:0,   speed:.158, dmg:26},
    tank:     {hp:720, armor:0,   speed:.048, dmg:58, knockResist:.8},
    knight:   {hp:330, armor:330, speed:.07,  dmg:40, dmgReduce:.22, shieldRegen:9},
    alchemist:{hp:260, armor:0,   speed:.08,  dmg:26, healAura:14, healRadius:1.6},
    mech:     {hp:380, armor:380, speed:.066, dmg:46, metal:true, slowResist:.55, surgeEvery:6, surgeMul:2.1, surgeDur:1.4}
  },
  /* 融合推导规则：下标 0/1/2 = 一/二/三阶。
     植物：血量=基础血量和×hpMul；射击伤害=射手组件伤害和×dmgMul；
           射速=最快组件×rateMul；阳光产量×sunMul；新星/爆炸/磁电同理放大；
           减速/点燃/溅射/击退/反伤/再生等特性取并集（数值取最强或叠加，见 derivePlant）。
     僵尸：血量/护甲=和×hpMul；啃食伤害=和×dmgMul；速度=最快×.55+平均×.45（疾跑融合仍快）；
           减伤/治疗光环/抗性等特性取并集。 */
  derive:{
    plant:{hpMul:[1,.94,.9], dmgMul:[1,1.18,1.4], rateMul:[1,.94,.88],
           sunMul:[1,1.25,1.55], novaMul:[1,1.2,1.45], blastMul:[1,1.15,1.35], zapMul:[1,1.25,1.55]},
    zombie:{hpMul:[1,.92,.88], dmgMul:[1,1.14,1.3], speedFastWeight:.55}
  },
  /* 关卡/波次：pool=可出现的僵尸基础元素，tier2/tier3=融合形态概率，boss=波末三阶僵尸王 */
  levels:{
    1:{name:'星穹草坪 · 第一关',waves:[
      {count:5, interval:6,   hpMul:1,    tier2:0,   tier3:0,   pool:['normal','normal','cone','runner']},
      {count:7, interval:5.2, hpMul:1.12, tier2:.18, tier3:0,   pool:['normal','cone','runner','bucket','alchemist']},
      {count:9, interval:4.6, hpMul:1.28, tier2:.32, tier3:0,   pool:['normal','cone','bucket','runner','tank','knight','alchemist','mech']},
      {count:11,interval:4.1, hpMul:1.4, tier2:.45, tier3:.1,  pool:['cone','bucket','runner','tank','knight','alchemist','mech']},
      {count:12,interval:3.7, hpMul:1.58, tier2:.5,  tier3:.2,  pool:['cone','bucket','runner','tank','knight','alchemist','mech'],boss:true}
    ]}
  },
  bossHpMul:2.3, bossScale:1.32
};
const PLANT_KEYS=Object.keys(CONFIG.plantBase);
const ZOMBIE_KEYS=Object.keys(CONFIG.zombieBase);

/* ================= 配方索引（数据驱动，184 种） ================= */
const BY_ID={}, BY_RECIPE={};
for(const r of RECIPES){BY_ID[r.id]=r;BY_RECIPE[r.faction+':'+[...r.recipe].sort().join('+')]=r;}
function lookup(faction,recipe){return BY_RECIPE[faction+':'+[...recipe].sort().join('+')]||null;}
function baseId(faction,key){const r=lookup(faction,[key]);return r?r.id:null;}

/* ================= 属性推导 ================= */
function derivePlant(recipe){
  const tier=recipe.length, D=CONFIG.derive.plant, i=tier-1;
  const B=recipe.map(k=>CONFIG.plantBase[k]);
  const sum=f=>B.reduce((a,b)=>a+(b[f]||0),0), max=f=>Math.max(0,...B.map(b=>b[f]||0));
  const shooters=B.filter(b=>b.dmg);
  const st={faction:'plant',recipe:[...recipe],tier,
    cost:sum('cost'), hp:Math.round(sum('hp')*D.hpMul[i]),
    dmg:shooters.length?Math.round(sum('dmg')*D.dmgMul[i]):0,
    rate:shooters.length?Math.min(...shooters.map(b=>b.rate))*D.rateMul[i]:0,
    slowFactor:max('slowFactor'), slowDur:max('slowDur'),
    sunValue:Math.round(max('sunValue')*D.sunMul[i]), sunInterval:max('sunInterval')?Math.max(5.5,max('sunInterval')-i*1.2):0,
    regen:sum('regen'), thorns:sum('thorns'),
    novaDmg:Math.round(max('novaDmg')*D.novaMul[i]), novaRadius:max('novaRadius'), novaInterval:max('novaInterval'),
    burnDps:max('burnDps')?Math.round(max('burnDps')*D.novaMul[i]):0, burnDur:max('burnDur'),
    blastDmg:Math.round(max('blastDmg')*D.blastMul[i]), blastRadius:max('blastRadius'),
    armTime:max('armTime'), regrowTime:max('regrowTime'),
    zapDmg:Math.round(max('zapDmg')*D.zapMul[i]), zapInterval:max('zapInterval'), zapRange:max('zapRange'),
    armorStrip:Math.round(max('armorStrip')*D.zapMul[i]), stunDur:max('stunDur'),
    splashRadius:max('splashRadius')||(recipe.includes('fire')&&shooters.length?.55:0),
    splashRatio:max('splashRatio')||(recipe.includes('fire')?.4:0),
    knockback:Math.min(.16,sum('knockback'))};
  const rec=lookup('plant',recipe);
  st.id=rec?rec.id:null; st.name=rec?rec.name:recipe.join('+'); st.func=rec?rec.function:'';
  return st;
}
function deriveZombie(recipe){
  const tier=recipe.length, D=CONFIG.derive.zombie, i=tier-1;
  const B=recipe.map(k=>CONFIG.zombieBase[k]);
  const sum=f=>B.reduce((a,b)=>a+(b[f]||0),0), max=f=>Math.max(0,...B.map(b=>b[f]||0));
  const speeds=B.map(b=>b.speed);
  const st={faction:'zombie',recipe:[...recipe],tier,
    hp:Math.round(sum('hp')*D.hpMul[i]), armor:Math.round(sum('armor')*D.hpMul[i]),
    dmg:Math.round(sum('dmg')*D.dmgMul[i]),
    speed:Math.max(...speeds)*D.speedFastWeight+(speeds.reduce((a,b)=>a+b,0)/speeds.length)*(1-D.speedFastWeight),
    metal:B.some(b=>b.metal), dmgReduce:max('dmgReduce'), shieldRegen:max('shieldRegen'),
    healAura:max('healAura')?Math.round(max('healAura')*(1+i*.5)):0, healRadius:max('healRadius'),
    slowResist:max('slowResist'), knockResist:max('knockResist'),
    surgeEvery:max('surgeEvery'), surgeMul:max('surgeMul'), surgeDur:max('surgeDur')};
  const rec=lookup('zombie',recipe);
  st.id=rec?rec.id:null; st.name=rec?rec.name:recipe.join('+'); st.func=rec?rec.function:'';
  return st;
}

/* ================= 工具：防御式存储 / 可种子随机 ================= */
const store=(()=>{try{localStorage.setItem('__fd_t','1');localStorage.removeItem('__fd_t');return localStorage;}
  catch(e){const m={};return{getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];}};}})();
let rngState=123456789;
function setSeed(s){rngState=(s>>>0)||1;}
function rng(){rngState|=0;rngState=rngState+0x6D2B79F5|0;let t=Math.imul(rngState^rngState>>>15,1|rngState);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const $=id=>document.getElementById(id);

/* ================= 音频：合成 BGM + 音效（沿用小样方案并加强） ================= */
let AC=null,master,musicBus,sfxBus,soundOn=true,bgmTimer=null,noteI=0;
function audio(){if(AC){if(AC.state==='suspended')AC.resume();return;}
  try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){return;}
  master=AC.createGain();master.gain.value=.9;master.connect(AC.destination);
  musicBus=AC.createGain();musicBus.gain.value=.13;musicBus.connect(master);
  sfxBus=AC.createGain();sfxBus.gain.value=.5;sfxBus.connect(master);
  const mel=[523,659,784,659,587,784,880,784,523,659,784,1047,880,784,659,587];
  const bass=[262,196,220,196];
  bgmTimer=setInterval(()=>{if(!soundOn||document.hidden||!window.__FD_BATTLE_ACTIVE__)return;
    tone(mel[noteI%mel.length],.42,'sine',.42,musicBus);
    if(noteI%4===0)tone(bass[(noteI/4|0)%bass.length],1.7,'triangle',.5,musicBus);
    if(noteI%8===4)tone(1319,.3,'sine',.12,musicBus);
    noteI++;},430);}
function tone(f,d,type,v,bus,slideTo){if(!AC||!soundOn)return;
  const o=AC.createOscillator(),g=AC.createGain();o.type=type||'sine';o.frequency.value=f;
  if(slideTo)o.frequency.exponentialRampToValueAtTime(Math.max(30,slideTo),AC.currentTime+d);
  g.gain.setValueAtTime(v==null?.4:v,AC.currentTime);g.gain.exponentialRampToValueAtTime(.001,AC.currentTime+d);
  o.connect(g);g.connect(bus||sfxBus);o.start();o.stop(AC.currentTime+d+.02);}
function noiseBurst(d,v,fc){if(!AC||!soundOn)return;
  const n=Math.floor(AC.sampleRate*d),buf=AC.createBuffer(1,n,AC.sampleRate),ch=buf.getChannelData(0);
  for(let i=0;i<n;i++)ch[i]=(Math.random()*2-1)*(1-i/n);
  const src=AC.createBufferSource();src.buffer=buf;
  const f=AC.createBiquadFilter();f.type='lowpass';f.frequency.value=fc||900;
  const g=AC.createGain();g.gain.value=v;src.connect(f);f.connect(g);g.connect(sfxBus);src.start();}
function duck(){if(!AC)return;musicBus.gain.cancelScheduledValues(AC.currentTime);
  musicBus.gain.setValueAtTime(.035,AC.currentTime);musicBus.gain.linearRampToValueAtTime(.13,AC.currentTime+1);}
let lastSfx={};
function sfx(kind){if(!AC||!soundOn)return;
  const now=performance.now();if(lastSfx[kind]&&now-lastSfx[kind]<45)return;lastSfx[kind]=now;
  const p=1+(Math.random()-.5)*.14;
  switch(kind){
    case 'shoot':tone(730*p,.09,'square',.1);break;
    case 'corn':tone(240*p,.16,'square',.2,undefined,120);noiseBurst(.08,.12,1400);break;
    case 'hit':tone(185*p,.07,'triangle',.3);tone(1350*p,.04,'sine',.1);break;
    case 'splat':noiseBurst(.1,.2,700);tone(160*p,.1,'sine',.25,undefined,80);break;
    case 'plant':tone(392,.14,'sine',.38);setTimeout(()=>tone(587,.2,'sine',.38),70);break;
    case 'sun':tone(988,.14,'sine',.32);setTimeout(()=>tone(1319,.24,'sine',.32),75);break;
    case 'fusion':[523,659,784,1047,1319,1568].forEach((f,i)=>setTimeout(()=>tone(f,.42,'triangle',.42),i*75));duck();break;
    case 'explode':noiseBurst(.5,.65,520);tone(120,.5,'sine',.6,undefined,38);duck();break;
    case 'nova':noiseBurst(.3,.35,1100);tone(340,.32,'sawtooth',.16,undefined,90);break;
    case 'zap':tone(1500*p,.13,'sawtooth',.16,undefined,300);noiseBurst(.06,.1,4200);break;
    case 'chomp':noiseBurst(.06,.14,500);tone(110*p,.07,'square',.12,undefined,70);break;
    case 'die':tone(330*p,.32,'sawtooth',.13,undefined,90);break;
    case 'warn':tone(196,.42,'sawtooth',.36);setTimeout(()=>tone(196,.42,'sawtooth',.36),460);break;
    case 'mower':tone(90,.9,'sawtooth',.3,undefined,220);noiseBurst(.8,.2,800);break;
    case 'right':[784,988,1319].forEach((f,i)=>setTimeout(()=>tone(f,.3,'sine',.4),i*85));break;
    case 'wrong':tone(300,.3,'triangle',.35,undefined,190);break;
    case 'win':[523,659,784,1047,1319].forEach((f,i)=>setTimeout(()=>tone(f,.55,'triangle',.45),i*145));duck();break;
    case 'lose':[392,330,262,196].forEach((f,i)=>setTimeout(()=>tone(f,.6,'triangle',.42),i*210));duck();break;
    case 'shovel':noiseBurst(.14,.25,900);tone(220,.12,'triangle',.2,undefined,140);break;
    case 'deny':tone(210,.18,'square',.16);break;
  }}

/* ================= 示例题库（接口占位，后续换三年级全题库） =================
   宿主注入：FusionBattle.setQuestionProvider(fn) 或 start({questionProvider:fn})
   fn({level,wave,streak}) => {subject,question,options:[4个],answer:正确下标}（可为 Promise） */
const SAMPLE_QUESTIONS=[
 ['数学','7 × 8 = ?',['54','56','63','48'],1],['数学','36 ÷ 4 = ?',['8','9','7','6'],1],
 ['数学','125 + 375 = ?',['490','500','510','450'],1],['数学','9 × 6 = ?',['52','56','54','48'],2],
 ['数学','48 ÷ 6 = ?',['6','7','8','9'],2],['数学','15 × 4 = ?',['50','60','70','45'],1],
 ['数学','一小时有多少分钟？',['100','60','90','30'],1],['数学','3 米 = 多少厘米？',['30','300','3','1000'],1],
 ['语文','“春眠不觉晓”的下一句是？',['处处闻啼鸟','夜来风雨声','花落知多少','春风吹又生'],0],
 ['语文','下面哪个是比喻句？',['他跑得很快','月亮像小船','我喜欢读书','今天真热'],1],
 ['语文','“高兴”的近义词是？',['难过','开心','生气','害怕'],1],
 ['语文','“认真”的反义词是？',['仔细','马虎','努力','安静'],1],
 ['语文','下面哪个字的读音是 “shān”？',['水','山','田','火'],1],
 ['英语','apple 是什么意思？',['香蕉','苹果','橙子','葡萄'],1],
 ['英语','cat 是什么意思？',['狗','鸟','猫','鱼'],2],
 ['英语','“红色”用英语怎么说？',['blue','green','red','yellow'],2],
 ['英语','数字 five 是几？',['3','4','5','6'],2],
 ['英语','“早上好”用英语怎么说？',['Good night','Good morning','Thank you','Goodbye'],1]
];
let sampleQi=0;
function sampleQuestionProvider(){
  const q=SAMPLE_QUESTIONS[sampleQi++%SAMPLE_QUESTIONS.length];
  return {subject:q[0],question:q[1],options:[...q[2]],answer:q[3]};
}
let questionProvider=sampleQuestionProvider;

/* ================= 游戏状态 ================= */
const cv=$('cv'),ctx=cv.getContext('2d');
let W=960,H=540,DPR=1;
function resize(){try{const r=cv.parentElement.getBoundingClientRect();
  DPR=Math.min(window.devicePixelRatio||1,2);
  W=Math.max(300,r.width||innerWidth||360);H=Math.max(200,r.height||(innerHeight||640)*.55);
  cv.width=Math.round(W*DPR);cv.height=Math.round(H*DPR);}catch(e){W=innerWidth||360;H=(innerHeight||640)*.55;cv.width=W;cv.height=H;}}
addEventListener('resize',resize);addEventListener('orientationchange',()=>setTimeout(resize,120));
if(window.visualViewport)visualViewport.addEventListener('resize',resize);
resize();requestAnimationFrame(resize);setTimeout(resize,300);

let S=null;                 // 当前战斗状态
let onEndCb=null, speedMul=1, paused=false, quizOpen=false, quizToken=0;
let discovered=new Set();
try{discovered=new Set(JSON.parse(store.getItem('fusionBattleDiscovered')||'[]'));}catch(e){}
function saveDiscovered(){try{store.setItem('fusionBattleDiscovered',JSON.stringify([...discovered]));}catch(e){}}

function newState(level){
  const lv=CONFIG.levels[level]||CONFIG.levels[1];
  return {level,lv,sun:CONFIG.startSun,plants:{},zombies:[],bullets:[],parts:[],floats:[],suns:[],rings:[],bolts:[],
    wave:0,spawnQueue:[],spawnT:0,restT:1.2,playing:false,over:false,win:false,
    sel:'pea',tool:null,cooldowns:{},trauma:0,hitstop:0,zoomPunch:0,skyT:5,quizCD:0,streak:0,
    kills:0,totalZombies:lv.waves.reduce((a,w)=>a+w.count+(w.boss?1:0),0),time:0,sunEarned:0,
    quiz:{correct:0,total:0},fusions:[],newDisc:[],hover:null,
    mowers:Array.from({length:CONFIG.rows},()=>({x:-.5,state:'ready'}))};
}
function grid(){const gx=W*.09,gy=H*.145,gw=W*.83,gh=H*.8;return{gx,gy,cw:gw/CONFIG.cols,ch:gh/CONFIG.rows,gw,gh};}
function cellXY(c,r){const g=grid();return{x:g.gx+(c+.5)*g.cw,y:g.gy+(r+.78)*g.ch};}
function plantKey(c,r){return c+','+r;}

/* 精灵懒加载：用到哪张才解码哪张（184 张全在 SPRITES 里） */
const imgCache={};
function sprite(id){if(!id)return null;
  if(!imgCache[id]){const i=new Image();i.src=SPRITES[id]||'';imgCache[id]=i;}
  const im=imgCache[id];return (im.complete&&im.naturalWidth)?im:null;}

/* ================= HUD / 种子卡 ================= */
function hint(html){$('hint').innerHTML=html;}
function updHUD(){if(!S)return;
  $('sun').textContent=Math.floor(S.sun);
  $('wave').textContent=Math.max(1,S.wave);$('waveTotal').textContent=S.lv.waves.length;
  $('prog').style.width=(S.totalZombies?Math.min(100,S.kills/S.totalZombies*100):0)+'%';
  const qb=$('quizBtn');
  qb.textContent=S.quizCD>0?('📚 答题冷却 '+Math.ceil(S.quizCD)+'秒'):'📚 答题得阳光';
  qb.disabled=S.quizCD>0||!S.playing||S.over;
  ensureToolDock();
  buildSeeds();}
/* ===== 战斗界面美工：功能键右上角停靠 + 种子栏木质/金属质感（样式由 battle.js 注入，不改宿主页） ===== */
function injectBattleChromeCSS(){
  if(document.getElementById('fd-battle-art-css'))return;
  const st=document.createElement('style');st.id='fd-battle-art-css';
  st.textContent=`
#scr-battle #hud{position:relative;padding-top:calc(7px + env(safe-area-inset-top));padding-right:calc(10px + env(safe-area-inset-right));padding-left:calc(10px + env(safe-area-inset-left))}
#scr-battle #fdToolDock{margin-left:auto;display:flex;align-items:center;gap:7px;flex-wrap:nowrap;z-index:6}
#scr-battle #fdToolDock button,#scr-battle #fdToolDock #shovelBtn{
  background:linear-gradient(180deg,#232c5e 0%,#0a0f33 55%,#04061c 100%)!important;
  border:2px solid #7df3ff!important;color:#fff!important;border-radius:13px!important;
  box-shadow:0 0 0 1px rgba(0,0,0,.9),0 0 14px rgba(125,243,255,.8),0 4px 10px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.45),inset 0 -6px 10px rgba(0,0,0,.55)!important;
  font-weight:900;text-shadow:0 1px 3px #000;min-height:44px;min-width:44px;padding:7px 12px;cursor:pointer;transition:transform .07s,box-shadow .12s}
  display:inline-flex;align-items:center;justify-content:center;gap:5px;white-space:nowrap;touch-action:manipulation}
#scr-battle #fdToolDock #quizBtn,#scr-battle #fdToolDock #shovelBtn{
  border-color:#ffd75e!important;box-shadow:0 0 0 1px rgba(0,0,0,.9),0 0 16px rgba(255,190,40,.95),0 4px 10px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -6px 10px rgba(0,0,0,.55)!important}
#scr-battle #fdToolDock #shovelBtn{font-size:21px;line-height:1}
#scr-battle #fdToolDock #shovelBtn .nm{font-size:14px}
#scr-battle #fdToolDock #shovelBtn.sel{
  background:linear-gradient(180deg,#8f1d16,#4d0d08)!important;border-color:#ff9d5c!important;
  box-shadow:0 0 0 1px #000,0 0 20px rgba(255,90,40,1),inset 0 1px 0 rgba(255,255,255,.5)!important;transform:translateY(1px) scale(1.05)}
#scr-battle #fdToolDock button.on{outline:2px solid #ffd75e;outline-offset:1px}
#scr-battle #fdToolDock button:active,#scr-battle #fdToolDock #shovelBtn:active{transform:scale(.93)}
#scr-battle #fdToolDock button:focus-visible,#scr-battle #fdToolDock #shovelBtn:focus-visible{outline:3px solid #fff;outline-offset:2px}
@media (prefers-reduced-motion:reduce){#scr-battle #fdToolDock button,#scr-battle #fdToolDock #shovelBtn{transition:none}}
#scr-battle #fdToolDock button:disabled{filter:grayscale(.65) brightness(.6)}
#scr-battle .pill{background:linear-gradient(180deg,#1c2658,#070b28)!important;border:2px solid rgba(125,243,255,.85)!important;
  box-shadow:0 0 12px rgba(125,243,255,.45),inset 0 1px 0 rgba(255,255,255,.35)!important;color:#fff}
#scr-battle #hint{background:linear-gradient(180deg,rgba(74,45,20,.96),rgba(38,22,10,.98));
  border-top:2px solid #c9973f;box-shadow:inset 0 1px 0 rgba(255,220,150,.55),inset 0 -8px 14px rgba(0,0,0,.5);
  color:#ffe9c4;padding-top:3px;padding-bottom:3px}
#scr-battle #seedbar{
  background:
    radial-gradient(circle at 14px 12px,#ffe1a0 0 2.5px,#8a6420 3px 4.5px,rgba(0,0,0,.55) 5px,transparent 6px),
    radial-gradient(circle at calc(100% - 14px) 12px,#ffe1a0 0 2.5px,#8a6420 3px 4.5px,rgba(0,0,0,.55) 5px,transparent 6px),
    repeating-linear-gradient(90deg,rgba(0,0,0,.34) 0 2px,transparent 2px 118px),
    repeating-linear-gradient(93deg,rgba(255,214,150,.07) 0 3px,transparent 3px 11px,rgba(0,0,0,.13) 11px 13px,transparent 13px 27px),
    linear-gradient(180deg,#8a5a2e 0%,#6b4423 34%,#4a2c14 72%,#2e1a0a 100%);
  border-top:3px solid #e8b45a;
  box-shadow:inset 0 2px 0 rgba(255,235,180,.75),inset 0 10px 18px rgba(255,190,90,.14),inset 0 -14px 22px rgba(0,0,0,.62),0 -8px 22px rgba(0,0,0,.55)}
@media (orientation:portrait){
  #scr-battle #fdToolDock{gap:5px}
  #scr-battle #fdToolDock button,#scr-battle #fdToolDock #shovelBtn{min-height:44px;min-width:44px;padding:5px 8px;font-size:12.5px}
  #scr-battle #fdToolDock #shovelBtn{font-size:18px}
  #scr-battle #fdToolDock #shovelBtn .nm{font-size:12.5px}
}`;
  document.head.appendChild(st);}
function ensureShovelBtn(){
  let sh=$('shovelBtn');
  if(!sh){sh=document.createElement('div');sh.id='shovelBtn';sh.title='铲子：铲掉一棵植物';
    sh.setAttribute('role','button');sh.setAttribute('aria-label','铲子');sh.setAttribute('aria-pressed','false');sh.tabIndex=0;
    sh.innerHTML='🪏<span class="nm">铲子</span>';
    sh.onclick=()=>{audio();if(!S)return;S.tool=S.tool==='shovel'?null:'shovel';
      hint(S.tool?'铲子模式：点一棵植物把它铲掉':'点下方植物卡，再点草坪格子种下');updHUD();};}
  return sh;}
function ensureToolDock(){
  injectBattleChromeCSS();
  const hud=$('hud');if(!hud)return;
  let dock=$('fdToolDock');
  if(!dock){dock=document.createElement('div');dock.id='fdToolDock';hud.appendChild(dock);}
  /* 功能键统一停靠右上角：答题 / 铲子 / 加速 / 暂停 / 声音 / 大厅（大厅键由 glue 后注入，这里顺带收编） */
  const order=[$('quizBtn'),ensureShovelBtn(),$('speedBtn'),$('pauseBtn'),$('battleSoundBtn'),$('battleHomeBtn')]
    .filter(Boolean);
  const aria={quizBtn:'答题得阳光',speedBtn:'加速',pauseBtn:'暂停',battleSoundBtn:'声音开关',battleHomeBtn:'返回大厅'};
  for(const el of order)if(el.id&&aria[el.id])el.setAttribute('aria-label',aria[el.id]);
  const cur=[...dock.children];
  if(cur.length!==order.length||cur.some((el,i)=>el!==order[i]))
    for(const el of order)dock.appendChild(el);}
function buildSeeds(){const bar=$('seedbar');if(!S)return;
  if(bar.childElementCount!==PLANT_KEYS.length){
    bar.innerHTML='';
    for(const k of PLANT_KEYS){const id=baseId('plant',k),rec=BY_ID[id];
      const d=document.createElement('div');d.className='seed';d.dataset.key=k;
      d.innerHTML='<img alt=""><div class="nm">'+(rec?rec.name:k)+'</div><div class="cost">☀️'+CONFIG.plantBase[k].cost+'</div><div class="cd"></div>';
      d.querySelector('img').src=SPRITES[id]||'';
      d.onclick=()=>{audio();S.sel=k;S.tool=null;
        hint('已选 <b>'+(rec?rec.name:k)+'</b>（'+CONFIG.plantBase[k].desc+'）· 点空格种下，点已有植物融合进化');
        updHUD();};
      bar.appendChild(d);}}
  const shBtn=$('shovelBtn');if(shBtn){shBtn.classList.toggle('sel',S.tool==='shovel');shBtn.setAttribute('aria-pressed',S.tool==='shovel'?'true':'false');}
  [...bar.children].forEach(d=>{
    const k=d.dataset.key,cd=S.cooldowns[k]||0;
    d.classList.toggle('sel',S.sel===k&&!S.tool);
    d.classList.toggle('poor',S.sun<CONFIG.plantBase[k].cost);
    d.querySelector('.cd').style.height=cd>0?Math.min(100,cd/CONFIG.plantBase[k].cooldown*100)+'%':'0%';});}
let bannerTimer=null;
function banner(t,ms){const b=$('banner');b.textContent=t;b.classList.add('on');
  clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>b.classList.remove('on'),ms||1600);}

/* ================= 特效小工具 ================= */
function burst(x,y,n,colors,spd,life,size,opts){if(!S)return;spd=spd||160;life=life||.6;size=size||4;opts=opts||{};
  for(let i=0;i<n&&S.parts.length<680;i++){const a=opts.dir!=null?opts.dir+(Math.random()-.5)*(opts.spread||1.2):Math.random()*6.283,
      v=spd*(.25+Math.random());
    S.parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-(opts.lift==null?40:opts.lift),t:0,life:life*(.5+Math.random()*.8),
      c:colors[(Math.random()*colors.length)|0],s:size*(.5+Math.random()),
      shape:opts.shape||'circle',grav:opts.grav==null?250:opts.grav,
      rot:Math.random()*6.28,vr:(Math.random()-.5)*10});}}
/* ===== 炮弹分阶：阶位由配方 id（plant1/2/3-…）判定，样式由配方元素决定 =====
   一阶小豆 → 二阶元素弹（火球/冰晶/磁力波/玉米簇/太阳弹/坚果弹/爆裂种/霜火弹）
   → 三阶大招弹（星玉大炮弹/星辉光束/陨石大火球/连锁闪电球/霜火彗星） */
function plantTierOf(p){const m=p&&p.id&&/^plant([123])-/.exec(p.id);return m?+m[1]:((p&&p.stats&&p.stats.tier)||1);}
const BULLET_ART={
  pea:      {c:'#9dff8a',c2:'#3f9e2e',trail:['#9dff8a','#d8ffb0'],shape:'circle'},
  iceshard: {c:'#7df3ff',c2:'#2b7fd4',trail:['#bffcff','#7df3ff'],shape:'shard'},
  kernel:   {c:'#ffd75e',c2:'#e08a00',trail:['#ffe9a8','#ffb62e'],shape:'circle'},
  fireball: {c:'#ffb62e',c2:'#ff5a1e',trail:['#ffd75e','#ff8a3d','#ff5a1e'],shape:'flame'},
  icecrystal:{c:'#aef4ff',c2:'#3fa9e0',trail:['#ffffff','#7df3ff','#c9a7ff'],shape:'shard'},
  magnet:   {c:'#c9a7ff',c2:'#7a3fe0',trail:['#e3d4ff','#c9a7ff','#7df3ff'],shape:'spark'},
  corncluster:{c:'#ffd75e',c2:'#d97c00',trail:['#fff3b0','#ffd75e','#ffb62e'],shape:'circle'},
  solar:    {c:'#ffe97a',c2:'#ff9d00',trail:['#fff8d6','#ffd75e','#ffb62e'],shape:'star'},
  armored:  {c:'#d8a86a',c2:'#7a4a1e',trail:['#e8c898','#b08968','#ffffff'],shape:'circle'},
  bombseed: {c:'#8a5a3a',c2:'#3a2410',trail:['#ffb62e','#ff6b35','#5a4632'],shape:'spark'},
  frostfire:{c:'#bffcff',c2:'#ff7a2e',trail:['#bffcff','#7df3ff','#ffb62e','#ff6b35'],shape:'flame'},
  pea2:     {c:'#b8ffb0',c2:'#2e8a3e',trail:['#d8ffb0','#7dffb0'],shape:'star'},
  starjade: {c:'#7dffd4',c2:'#0e9e7a',trail:['#ffffff','#ffd75e','#7dffd4','#7df3ff'],shape:'star'},
  beam:     {c:'#bffcff',c2:'#7a3fe0',trail:['#ffffff','#7df3ff','#c9a7ff'],shape:'spark'},
  meteor:   {c:'#ffb62e',c2:'#d93a00',trail:['#fff3b0','#ffb62e','#ff6b35','#5a4632'],shape:'flame'},
  chain:    {c:'#e3d4ff',c2:'#7a3fe0',trail:['#ffffff','#c9a7ff','#7df3ff'],shape:'spark'},
  bigfire:  {c:'#ffc93d',c2:'#e04a00',trail:['#fff3b0','#ffb62e','#ff6b35'],shape:'flame'},
  frostcomet:{c:'#cffcff',c2:'#ff7a2e',trail:['#ffffff','#7df3ff','#ffb62e','#c9a7ff'],shape:'shard'}
};
function bulletStyle(recipe,tier){
  const has=k=>recipe.includes(k);let kind;
  if(tier>=3){
    if(has('sun')&&has('magnet'))kind='beam';
    else if(has('magnet')&&has('ice'))kind='chain';
    else if(has('fire')&&has('corn'))kind='meteor';
    else if(has('fire')&&has('ice'))kind='frostcomet';
    else if(has('fire'))kind='bigfire';
    else if(has('magnet'))kind='chain';
    else kind='starjade';
  }else if(tier===2){
    if(has('fire')&&has('ice'))kind='frostfire';
    else if(has('fire'))kind='fireball';
    else if(has('magnet'))kind='magnet';
    else if(has('ice'))kind='icecrystal';
    else if(has('corn'))kind='corncluster';
    else if(has('sun'))kind='solar';
    else if(has('nut'))kind='armored';
    else if(has('mine'))kind='bombseed';
    else kind='pea2';
  }else{
    kind=has('corn')?'kernel':has('ice')?'iceshard':'pea';
  }
  return{kind,tier,art:BULLET_ART[kind]};}
function ring(x,y,r0,r1,c,life){S.rings.push({x,y,r0,r1,c,t:0,life:life||.45});}
function floatText(x,y,t,c,big){S.floats.push({x,y,t,c:c||'#ffe9a8',t0:0,big:!!big});}
function feedback(tier){S.trauma=Math.min(1,S.trauma+[0,.14,.4,.8][tier]);
  if(tier>=2)S.hitstop=Math.max(S.hitstop,tier===3?.09:.045);
  if(tier>=2)S.zoomPunch=Math.max(S.zoomPunch,tier===3?.035:.018);}

/* ================= 种植 / 融合 / 铲除 ================= */
function fusionPreview(c,row,baseKey){
  const cur=S.plants[plantKey(c,row)];
  if(!cur)return{kind:'plant',recipe:[baseKey]};
  if(cur.recipe.includes(baseKey))return{kind:'dup',cur};
  if(cur.recipe.length>=3)return{kind:'max',cur};
  return{kind:'fusion',recipe:[...cur.recipe,baseKey],cur};
}
function plantAt(c,row,baseKey,opts){
  opts=opts||{};
  if(c<0||c>=CONFIG.cols||row<0||row>=CONFIG.rows)return{ok:false,why:'out'};
  const pv=fusionPreview(c,row,baseKey),{x,y}=cellXY(c,row);
  if(pv.kind==='dup'){if(!opts.quiet){floatText(x,y-46,'已经有这种元素啦！','#ffd75e');sfx('deny');}return{ok:false,why:'dup'};}
  if(pv.kind==='max'){if(!opts.quiet){floatText(x,y-46,'已是三阶满级！','#ffd75e');sfx('deny');}return{ok:false,why:'max'};}
  const cost=CONFIG.plantBase[baseKey].cost;
  if(!opts.free){
    if((S.cooldowns[baseKey]||0)>0){if(!opts.quiet){floatText(x,y-46,'卡牌冷却中…','#cfe2ff');sfx('deny');}return{ok:false,why:'cooldown'};}
    if(S.sun<cost){if(!opts.quiet){floatText(x,y-46,'阳光不够，答题得阳光！','#ffd75e',true);sfx('deny');}return{ok:false,why:'sun'};}
    S.sun-=cost;S.cooldowns[baseKey]=CONFIG.plantBase[baseKey].cooldown;}
  const stats=derivePlant(pv.recipe);
  const keepHpRatio=pv.cur?Math.max(.35,pv.cur.hp/pv.cur.maxhp):1;
  const p={c,row,recipe:pv.recipe,id:stats.id,stats,name:stats.name,
    hp:Math.round(stats.hp*keepHpRatio),maxhp:stats.hp,t:Math.random()*6,
    shootCool:.5,sunCool:2.2,novaCool:2.4,zapCool:1.4,
    mineState:stats.blastDmg?'arming':'none',mineT:stats.armTime||0,
    flash:0,recoil:0,born:performance.now()};
  S.plants[plantKey(c,row)]=p;
  if(pv.kind==='fusion'){
    S.fusions.push(stats.id);
    burst(x,y-34,42,['#ffd75e','#7df3ff','#c9a7ff','#ffffff'],230,.8,4.5);
    ring(x,y-30,10,grid().cw*.95,'#ffd75e',.55);ring(x,y-30,4,grid().cw*.6,'#7df3ff',.7);
    floatText(x,y-84,'✦ 融合！'+stats.name+' ✦','#ffd75e',true);
    feedback(stats.tier===3?3:2);sfx('fusion');
    if(!discovered.has(stats.id)){discovered.add(stats.id);saveDiscovered();S.newDisc.push(stats.id);if(window.__FD_ON_DISCOVER__)try{window.__FD_ON_DISCOVER__(stats.id);}catch(e){}}
    hint('融合成功：<b>'+stats.name+'</b>（'+stats.func+'）');
  }else{
    burst(x,y-16,14,['#9dff8a','#d8ffb0','#7df3ff'],120,.55,3.5);
    sfx('plant');
  }
  updHUD();
  return{ok:true,kind:pv.kind,plant:p};
}
function shovelAt(c,row){const k=plantKey(c,row),p=S.plants[k];if(!p)return false;
  const{x,y}=cellXY(c,row);delete S.plants[k];
  burst(x,y-26,18,['#b08968','#9dff8a','#ffffff'],140,.6,4);sfx('shovel');
  floatText(x,y-56,'铲掉 '+p.name,'#cfe2ff');S.tool=null;updHUD();return true;}

/* ================= 画布输入 ================= */
function canvasPos(e){const r=cv.getBoundingClientRect();
  return{x:(e.clientX-r.left)*(W/r.width),y:(e.clientY-r.top)*(H/r.height)};}
function cellAt(mx,my){const g=grid();
  const c=Math.floor((mx-g.gx)/g.cw),row=Math.floor((my-g.gy)/g.ch);
  return(c>=0&&c<CONFIG.cols&&row>=0&&row<CONFIG.rows)?{c,row}:null;}
cv.addEventListener('pointermove',e=>{if(!S)return;const p=canvasPos(e);S.hover=cellAt(p.x,p.y);
  if(S.hover&&S.playing&&!S.tool){const pv=fusionPreview(S.hover.c,S.hover.row,S.sel);
    if(pv.kind==='fusion'){const st=derivePlant(pv.recipe);
      hint('融合预览：<b>'+st.name+'</b>（'+st.func+'）· 消耗 ☀️'+CONFIG.plantBase[S.sel].cost);}
    else if(pv.kind==='dup')hint('<b>'+pv.cur.name+'</b> 已含这种元素，换一种融合吧');
    else if(pv.kind==='max')hint('<b>'+pv.cur.name+'</b> 已是三阶满级 ✨');}});
cv.addEventListener('pointerleave',()=>{if(S)S.hover=null;});
cv.addEventListener('pointerdown',e=>{audio();if(!S||!S.playing||paused||quizOpen)return;
  const p=canvasPos(e);
  for(let i=S.suns.length-1;i>=0;i--){const s=S.suns[i];
    if(Math.hypot(p.x-s.x,p.y-s.y)<46){collectSun(s);S.suns.splice(i,1);return;}}
  const cell=cellAt(p.x,p.y);if(!cell)return;
  if(S.tool==='shovel'){shovelAt(cell.c,cell.row);return;}
  plantAt(cell.c,cell.row,S.sel);});
addEventListener('keydown',e=>{if(!S||!window.__FD_BATTLE_ACTIVE__)return;
  const n=parseInt(e.key,10);
  if(n>=1&&n<=PLANT_KEYS.length){S.sel=PLANT_KEYS[n-1];S.tool=null;updHUD();}
  if(e.key===' '){e.preventDefault();togglePause();}});
function collectSun(s){S.sun+=s.v;S.sunEarned+=s.v;sfx('sun');
  floatText(s.x,s.y-26,'☀️+'+s.v,'#ffd75e',s.v>=50);
  burst(s.x,s.y,10,['#ffd75e','#fff3b0'],90,.5,3);updHUD();}

/* ================= 答题得阳光 ================= */
async function openQuiz(){audio();if(!S||!S.playing||S.over||quizOpen||paused)return;
  if(S.quizCD>0){banner('答题冷却中… '+Math.ceil(S.quizCD)+'秒',900);return;}
  quizOpen=true;const myQuiz=++quizToken;
  let q;
  try{q=await questionProvider({level:S.level,wave:S.wave,streak:S.streak});}
  catch(e){q=sampleQuestionProvider();}
  if(!q||!Array.isArray(q.options)||q.options.length<2)q=sampleQuestionProvider();
  $('qSub').textContent=(q.subject||'三年级')+' · 连对 '+S.streak+' 题';
  $('qText').textContent=q.question;$('qMsg').textContent='';
  const order=q.options.map((o,i)=>({o,ok:i===q.answer}));
  for(let i=order.length-1;i>0;i--){const j=(Math.random()*(i+1))|0;[order[i],order[j]]=[order[j],order[i]];}
  const box=$('qOpts');box.innerHTML='';
  order.forEach(item=>{const b=document.createElement('button');b.textContent=item.o;
    b.onclick=()=>answerQuiz(b,item.ok,order,box,myQuiz);box.appendChild(b);});
  $('quizM').classList.add('on');}
function answerQuiz(btn,ok,order,box,myQuiz){
  [...box.children].forEach((b,i)=>{b.disabled=true;if(order[i].ok)b.className='right';});
  S.quiz.total++;
  if(window.__FD_QUIZ_RESULT__)try{window.__FD_QUIZ_RESULT__(ok);}catch(e){}
  if(ok){S.quiz.correct++;S.streak++;
    const gain=CONFIG.quiz.reward+(S.streak>=CONFIG.quiz.streakAt?CONFIG.quiz.streakBonus:0);
    S.sun+=gain;S.sunEarned+=gain;S.quizCD=CONFIG.quiz.cooldown;sfx('sun');sfx('right');
    $('qMsg').innerHTML='🎉 答对啦！☀️ +'+gain+(S.streak>=CONFIG.quiz.streakAt?'（连对奖励）':'');
    setTimeout(()=>{if(quizToken===myQuiz)closeQuiz();},950);
  }else{btn.className='wrong';S.streak=0;S.quizCD=CONFIG.quiz.wrongCooldown;sfx('wrong');
    $('qMsg').textContent='差一点点，正确答案是绿色那个，记住它哦！';
    setTimeout(()=>{if(quizToken===myQuiz)closeQuiz();},1600);}
  updHUD();}
function closeQuiz(){$('quizM').classList.remove('on');quizOpen=false;updHUD();}
$('quizBtn').onclick=openQuiz;
$('quizX').onclick=()=>{if(quizOpen)closeQuiz();};

/* ================= 波次与僵尸生成 ================= */
function pickRecipe(pool,tier){
  const src=pool.length>=tier?pool:ZOMBIE_KEYS, bag=[...src],out=[];
  while(out.length<tier&&bag.length){const i=(rng()*bag.length)|0;const k=bag.splice(i,1)[0];
    if(!out.includes(k))out.push(k);}
  while(out.length<tier){const k=ZOMBIE_KEYS[(rng()*ZOMBIE_KEYS.length)|0];if(!out.includes(k))out.push(k);}
  return out;}
function buildWave(w){
  const q=[];
  for(let i=0;i<w.count;i++){
    const roll=rng();let tier=1;
    if(roll<w.tier3)tier=3;else if(roll<w.tier3+w.tier2)tier=2;
    q.push({recipe:pickRecipe(w.pool,tier),boss:false,hpMul:w.hpMul||1});}
  if(w.boss)q.push({recipe:pickRecipe(ZOMBIE_KEYS,3),boss:true,hpMul:w.hpMul||1});
  return q;}
function startWave(n){S.wave=n;const w=S.lv.waves[n-1];
  S.spawnQueue=buildWave(w);S.spawnT=1.2;
  banner(n===S.lv.waves.length?'⚠️ 最后一波！僵尸王来了！':'🌊 第 '+n+' 波来袭！',1800);
  sfx('warn');updHUD();}
function spawnZombie(recipe,row,opts){
  opts=opts||{};const stats=deriveZombie(recipe);
  const hpMul=(opts.hpMul||1)*(opts.boss?CONFIG.bossHpMul:1);
  const z={recipe:[...recipe],id:stats.id,name:stats.name,stats,row:row==null?(rng()*CONFIG.rows)|0:row,
    x:opts.x==null?CONFIG.cols+.85+rng()*.5:opts.x,
    hp:Math.round(stats.hp*hpMul),maxhp:Math.round(stats.hp*hpMul),
    armor:Math.round(stats.armor*hpMul),maxArmor:Math.round(stats.armor*hpMul),
    slowT:0,slowFactor:1,burnT:0,burnDps:0,stunT:0,t:rng()*6,flash:0,eating:false,chompT:0,
    surgeT:stats.surgeEvery||0,surging:0,healT:0,boss:!!opts.boss,scale:opts.boss?CONFIG.bossScale:1,
    dmgAcc:0,dmgT:0,born:performance.now()};
  S.zombies.push(z);
  if(z.boss){banner('👑 '+z.name+' 登场！',2000);feedback(2);}
  return z;}

/* ================= 战斗结算 ================= */
function damageZombie(z,dmg,opts){
  opts=opts||{};if(z.hp<=0)return;
  let d=dmg;
  if(!opts.pierce&&z.stats.dmgReduce)d*=1-z.stats.dmgReduce;
  if(z.armor>0&&!opts.bypassArmor){const absorbed=Math.min(z.armor,d);z.armor-=absorbed;d-=absorbed;}
  z.hp-=d;z.flash=.12;z.dmgAcc+=dmg;
  if(opts.slowFactor){const f=1-(1-opts.slowFactor)*(1-(z.stats.slowResist||0));
    if(f<z.slowFactor||z.slowT<=0)z.slowFactor=f;z.slowT=Math.max(z.slowT,opts.slowDur||2);}
  if(opts.burnDps){z.burnDps=Math.max(z.burnDps,opts.burnDps);z.burnT=Math.max(z.burnT,opts.burnDur||3);}
  if(opts.knockback)z.x+=opts.knockback*(1-(z.stats.knockResist||0));
  if(z.hp<=0)killZombie(z);}
function killZombie(z){const i=S.zombies.indexOf(z);if(i<0)return;S.zombies.splice(i,1);
  S.kills++;const g=grid(),y=cellXY(0,z.row).y,x=g.gx+z.x*g.cw;
  burst(x,y-g.ch*.45,z.boss?70:26,['#b8ffb0','#7df3ff','#c9a7ff','#5a6b4a'],z.boss?300:190,.8,4.5);
  ring(x,y-g.ch*.4,6,g.cw*(z.boss?1.1:.55),'#b8ffb0',.45);
  floatText(x,y-g.ch*.95,(z.boss?'👑 击败 ':'')+z.name,z.boss?'#ffd75e':'#d8ffb0',z.boss);
  sfx('die');if(z.boss||z.stats.tier===3)feedback(z.boss?3:2);
  if(rng()<.22)S.suns.push({x,y:y-g.ch*.7,ty:y-g.ch*.35,v:25,t:0});
  updHUD();}
function explodeAt(c,row,radius,dmg,kind,tier){
  tier=tier||1;
  const g=grid(),cx=g.gx+(c+.5)*g.cw,cy=cellXY(c,row).y-g.ch*.35;
  burst(cx,cy,(kind==='mine'?55:40)+tier*16,['#ffb62e','#ff6b35','#ffd75e','#5a4632'],280+tier*55,.8+tier*.12,4.4+tier*.8,{shape:'flame',grav:170});
  burst(cx,cy,tier*9,['#ffffff','#ffd75e'],190+tier*60,.55,3.4,{shape:'star',grav:60});
  ring(cx,cy,8,g.cw*radius*(1.05+tier*.16),'#ffb62e',.5);
  if(tier>=3)ring(cx,cy,4,g.cw*radius*.72,'#fff3b0',.68);
  feedback(kind==='mine'?3:2);sfx(kind==='mine'?'explode':'nova');
  for(const z of[...S.zombies]){
    const dist=Math.hypot(z.x-(c+.5),(z.row-row)*1.15);
    if(dist<=radius+.3)damageZombie(z,dmg,{burnDps:kind==='nova'?6:0,burnDur:2.5});}}

/* ================= 主更新 ================= */
function update(dt){
  if(!S||!S.playing||S.over)return;
  S.time+=dt;
  if(S.quizCD>0){S.quizCD-=dt;if(S.quizCD<=0)updHUD();}
  for(const k in S.cooldowns)if(S.cooldowns[k]>0)S.cooldowns[k]-=dt;
  /* 天降阳光 */
  S.skyT-=dt;if(S.skyT<=0){S.skyT=CONFIG.skySun.interval;
    S.suns.push({x:W*(.18+Math.random()*.66),y:-26,ty:H*(.28+Math.random()*.45),v:CONFIG.skySun.value,t:0});}
  for(let i=S.suns.length-1;i>=0;i--){const s=S.suns[i];s.t+=dt;
    if(s.y<s.ty)s.y+=58*dt;else if(s.t>CONFIG.skySun.autoCollectAfter){collectSun(s);S.suns.splice(i,1);}}
  /* 波次推进 */
  if(S.spawnQueue.length){S.spawnT-=dt;
    if(S.spawnT<=0){const item=S.spawnQueue.shift();
      spawnZombie(item.recipe,null,{boss:item.boss,hpMul:item.hpMul});
      S.spawnT=S.lv.waves[S.wave-1].interval*(0.75+rng()*.5);}}
  else if(!S.zombies.length){
    if(S.wave>=S.lv.waves.length){winBattle();return;}
    S.restT-=dt;
    if(S.restT<=0){if(S.wave>=1){S.sun+=CONFIG.waveClearSun;S.sunEarned+=CONFIG.waveClearSun;
      floatText(W/2,H*.3,'守住一波！☀️+'+CONFIG.waveClearSun,'#ffd75e',true);sfx('sun');}
      S.restT=CONFIG.waveRestSec;startWave(S.wave+1);}}
  const g=grid();
  /* 植物行为 */
  for(const key in S.plants){const p=S.plants[key],st=p.stats;p.t+=dt;
    if(p.flash>0)p.flash-=dt;if(p.recoil>0)p.recoil-=dt*6;
    if(st.regen&&p.hp<p.maxhp)p.hp=Math.min(p.maxhp,p.hp+st.regen*dt);
    const{x,y}=cellXY(p.c,p.row);
    if(st.sunValue){p.sunCool-=dt;
      if(p.sunCool<=0){p.sunCool=st.sunInterval;
        S.suns.push({x:x+16,y:y-g.ch*.85,ty:y-g.ch*.55,v:st.sunValue,t:0});
        burst(x,y-g.ch*.8,9,['#ffd75e','#fff3b0'],85,.5,3);}}
    if(st.dmg){p.shootCool-=dt;
      const target=S.zombies.some(z=>z.row===p.row&&z.x>p.c+.6&&z.x<CONFIG.cols+1.1);
      if(target&&p.shootCool<=0){p.shootCool=st.rate;p.recoil=1;
        const tier=plantTierOf(p),bs=bulletStyle(p.recipe,tier);
        S.bullets.push({row:p.row,x:p.c+.82,dmg:st.dmg,t:0,trailT:0,seed:Math.random()*6.28,
          slowFactor:st.slowFactor,slowDur:st.slowDur,burnDps:st.burnDps,burnDur:st.burnDur,
          splashRadius:st.splashRadius,splashRatio:st.splashRatio,knockback:st.knockback,
          kind:bs.kind,tier,recipe:[...p.recipe],c:bs.art.c});
        /* 炮口火光随阶位放大：二阶小闪，三阶星爆+光环 */
        if(tier>=2){const mx=x+g.cw*.34,my=y-g.ch*.55;
          burst(mx,my,tier===3?16:7,bs.art.trail,tier===3?190:120,.34,tier===3?4.2:3,
            {shape:bs.art.shape,grav:30,dir:0,spread:1.5,lift:0});
          if(tier===3)ring(mx,my,3,g.cw*.34,bs.art.c,.38);}
        sfx(p.recipe.includes('corn')?'corn':'shoot');}}
    if(st.novaDmg){p.novaCool-=dt;
      const near=S.zombies.some(z=>Math.hypot(z.x-(p.c+.5),(z.row-p.row)*1.15)<=st.novaRadius+.25);
      if(near&&p.novaCool<=0){p.novaCool=st.novaInterval;explodeAt(p.c,p.row,st.novaRadius,st.novaDmg,'nova',plantTierOf(p));}}
    if(st.blastDmg){
      if(p.mineState==='arming'){p.mineT-=dt;if(p.mineT<=0)p.mineState='armed';}
      else if(p.mineState==='regrow'){p.mineT-=dt;if(p.mineT<=0){p.mineState='arming';p.mineT=st.armTime;}}
      else if(p.mineState==='armed'){
        const near=S.zombies.some(z=>z.row===p.row&&Math.abs(z.x-(p.c+.5))<=st.blastRadius*.62);
        if(near){explodeAt(p.c,p.row,st.blastRadius,st.blastDmg,'mine',plantTierOf(p));
          p.mineState='regrow';p.mineT=st.regrowTime;}}}
    if(st.zapDmg){p.zapCool-=dt;
      if(p.zapCool<=0){
        const cands=S.zombies.filter(z=>z.row===p.row&&z.x>p.c&&z.x-p.c<=st.zapRange)
          .sort((a,b)=>(b.armor-a.armor)||(a.x-b.x));
        if(cands.length){p.zapCool=st.zapInterval;const z=cands[0];
          const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y-g.ch*.5;
          S.bolts.push({x1:x,y1:y-g.ch*.85,x2:zx,y2:zy,t:0,life:.16+.05*plantTierOf(p),tier:plantTierOf(p)});
          if(z.armor>0&&z.stats.metal){const strip=Math.min(z.armor,st.armorStrip);z.armor-=strip;
            floatText(zx,zy-30,'🧲 吸走铁甲 -'+Math.round(strip),'#c9a7ff');}
          z.stunT=Math.max(z.stunT,st.stunDur*(1-(z.stats.slowResist||0)));
          burst(zx,zy,12,['#c9a7ff','#7df3ff','#ffffff'],150,.4,3.5);
          sfx('zap');damageZombie(z,st.zapDmg,{});}
        else p.zapCool=.35;}}}
  /* 子弹：拖尾粒子与命中爆发随阶位递进（一阶无/微拖尾，二阶元素拖尾，三阶浓拖尾+光环+轻震） */
  for(let i=S.bullets.length-1;i>=0;i--){const b=S.bullets[i];b.x+=CONFIG.bulletSpeed*dt;b.t=(b.t||0)+dt;
    const tier=b.tier||1,art=(BULLET_ART[b.kind]||BULLET_ART.pea);
    if(tier>=2){b.trailT=(b.trailT||0)-dt;
      if(b.trailT<=0){b.trailT=tier===3?.016:.03;
        const bx0=g.gx+b.x*g.cw,by0=cellXY(0,b.row).y-g.ch*.55;
        burst(bx0-g.cw*.06,by0+(Math.random()-.5)*(tier===3?14:8),tier===3?3:2,art.trail,
          tier===3?46:34,tier===3?.5:.38,tier===3?4.6:3.4,
          {shape:art.shape,grav:art.shape==='flame'?-46:26,dir:Math.PI,spread:.85,lift:0});}}
    if(b.x>CONFIG.cols+1.3){S.bullets.splice(i,1);continue;}
    const z=S.zombies.filter(z=>z.row===b.row&&Math.abs(z.x-b.x)<.34&&z.x>b.x-.4)
      .sort((a,c)=>a.x-c.x)[0];
    if(z){S.bullets.splice(i,1);
      const bx=g.gx+b.x*g.cw,by=cellXY(0,b.row).y-g.ch*.52;
      burst(bx,by,[7,20,42][tier-1],[...art.trail,'#ffffff'],[140,225,330][tier-1],
        [.4,.55,.75][tier-1],[3.2,4.4,5.8][tier-1],{shape:art.shape,grav:art.shape==='flame'?-30:150});
      if(tier>=2)ring(bx,by,4,g.cw*[0,.42,.85][tier-1],art.c,tier===3?.52:.38);
      if(tier===3){burst(bx,by,14,['#ffffff','#ffd75e'],260,.6,3.6,{shape:'star',grav:40});
        S.trauma=Math.min(1,S.trauma+.16);S.zoomPunch=Math.max(S.zoomPunch,.012);
        /* 连锁闪电/光束命中时电弧跳向附近僵尸（纯视觉，不额外结算伤害） */
        if(b.kind==='chain'||b.kind==='beam'){
          const near=S.zombies.filter(o=>o!==z&&Math.hypot(o.x-z.x,(o.row-z.row)*1.15)<=1.7)
            .sort((a,c)=>Math.hypot(a.x-z.x,a.row-z.row)-Math.hypot(c.x-z.x,c.row-z.row)).slice(0,2);
          for(const o of near)S.bolts.push({x1:bx,y1:by,x2:g.gx+o.x*g.cw,
            y2:cellXY(0,o.row).y-g.ch*.5,t:0,life:.2,tier:3});}}
      z.flash=Math.max(z.flash,[.08,.15,.22][tier-1]);
      sfx(b.recipe&&b.recipe.includes('corn')?'splat':'hit');
      if(b.splashRadius)for(const o of[...S.zombies])
        if(o!==z&&Math.hypot(o.x-z.x,(o.row-z.row)*1.15)<=b.splashRadius)
          damageZombie(o,b.dmg*b.splashRatio,{slowFactor:b.slowFactor,slowDur:b.slowDur,burnDps:b.burnDps,burnDur:b.burnDur});
      damageZombie(z,b.dmg,{slowFactor:b.slowFactor,slowDur:b.slowDur,
        burnDps:b.burnDps,burnDur:b.burnDur,knockback:b.knockback});}}
  /* 僵尸行为 */
  for(let i=S.zombies.length-1;i>=0;i--){const z=S.zombies[i];z.t+=dt;
    if(z.flash>0)z.flash-=dt;
    if(z.slowT>0){z.slowT-=dt;if(z.slowT<=0)z.slowFactor=1;}
    if(z.stunT>0)z.stunT-=dt;
    if(z.burnT>0){z.burnT-=dt;z.hp-=z.burnDps*dt;z.dmgAcc+=z.burnDps*dt;
      if(Math.random()<dt*14){const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y;
        burst(zx+(Math.random()-.5)*24,zy-g.ch*(.3+Math.random()*.5),2,['#ffb62e','#ff6b35'],55,.4,3.5);}
      if(z.hp<=0){killZombie(z);continue;}}
    if(z.stats.shieldRegen&&z.armor<z.maxArmor&&z.armor>0)
      z.armor=Math.min(z.maxArmor,z.armor+z.stats.shieldRegen*dt);
    if(z.stats.healAura){z.healT-=dt;
      if(z.healT<=0){z.healT=1;
        for(const o of S.zombies)if(o!==z&&o.hp<o.maxhp&&
          Math.hypot(o.x-z.x,(o.row-z.row)*1.15)<=z.stats.healRadius){
          o.hp=Math.min(o.maxhp,o.hp+z.stats.healAura);
          const ox=g.gx+o.x*g.cw,oy=cellXY(0,o.row).y;
          floatText(ox,oy-g.ch*.95,'✚'+z.stats.healAura,'#b8ffb0');}}}
    /* 伤害数字（节流合并） */
    z.dmgT+=dt;
    if(z.dmgAcc>=1&&z.dmgT>=.45){const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y;
      floatText(zx+(Math.random()-.5)*16,zy-g.ch*.92,'-'+Math.round(z.dmgAcc),'#ffffff');
      z.dmgAcc=0;z.dmgT=0;}
    /* 找前方植物 */
    let target=null;
    for(const key in S.plants){const p=S.plants[key];
      if(p.row===z.row&&z.x-.34<p.c+.72&&z.x>p.c+.18)
        if(!target||p.c>target.c)target=p;}
    z.eating=!!target&&z.stunT<=0;
    if(z.eating){target.hp-=z.stats.dmg*dt;target.flash=.1;z.chompT-=dt;
      if(target.stats.thorns)damageZombie(z,target.stats.thorns*dt,{pierce:true});
      if(z.chompT<=0){z.chompT=.55;sfx('chomp');
        const px=g.gx+(target.c+.5)*g.cw,py=cellXY(target.c,target.row).y;
        burst(px+g.cw*.3,py-g.ch*.5,5,['#9dff8a','#d8ffb0'],90,.4,3);}
      if(target.hp<=0){const px=g.gx+(target.c+.5)*g.cw,py=cellXY(target.c,target.row).y;
        burst(px,py-g.ch*.4,26,['#9dff8a','#5a8a4a','#ffffff'],180,.7,4);
        floatText(px,py-g.ch*.9,target.name+' 被吃掉了！','#ff9d9d');
        delete S.plants[plantKey(target.c,target.row)];sfx('die');feedback(1);updHUD();}
      if(z.hp<=0)continue;
    }else if(z.stunT<=0){
      let spd=z.stats.speed*(z.slowT>0?z.slowFactor:1);
      if(z.stats.surgeEvery){z.surgeT-=dt;
        if(z.surgeT<=0){z.surgeT=z.stats.surgeEvery;z.surging=z.stats.surgeDur;
          const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y;
          burst(zx,zy-g.ch*.3,10,['#7df3ff','#c9a7ff'],120,.4,3.5);sfx('zap');}}
      if(z.surging>0){z.surging-=dt;spd*=z.stats.surgeMul;}
      z.x-=spd*dt;}
    /* 突破防线 / 小推车 */
    const mower=S.mowers[z.row];
    if(z.x<.12&&mower.state==='ready'){mower.state='running';sfx('mower');
      banner('🚜 星穹小推车出动！',1300);feedback(2);}
    if(z.x<-.5){loseBattle(z);return;}}
  /* 小推车 */
  for(let r=0;r<CONFIG.rows;r++){const m=S.mowers[r];
    if(m.state==='running'){m.x+=CONFIG.mowerSpeed*dt;
      for(const z of[...S.zombies])if(z.row===r&&Math.abs(z.x-m.x)<.42){
        burst(g.gx+z.x*g.cw,cellXY(0,r).y-g.ch*.4,22,['#ffd75e','#ffffff','#b8ffb0'],220,.6,4.5);
        z.hp=0;killZombie(z);}
      if(m.x>CONFIG.cols+1)m.state='gone';}}
  /* 粒子/浮字/光环/电弧 */
  for(let i=S.parts.length-1;i>=0;i--){const p=S.parts[i];p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;
    p.vy+=(p.grav==null?250:p.grav)*dt;if(p.vr)p.rot=(p.rot||0)+p.vr*dt;
    if(p.t>p.life)S.parts.splice(i,1);}
  for(let i=S.floats.length-1;i>=0;i--){const f=S.floats[i];f.t0+=dt;f.y-=40*dt;
    if(f.t0>1.25)S.floats.splice(i,1);}
  for(let i=S.rings.length-1;i>=0;i--){const r=S.rings[i];r.t+=dt;if(r.t>r.life)S.rings.splice(i,1);}
  for(let i=S.bolts.length-1;i>=0;i--){const b=S.bolts[i];b.t+=dt;if(b.t>b.life)S.bolts.splice(i,1);}
}

/* ================= 胜负结算 ================= */
function battleResult(win){
  const mowersLeft=S.mowers.filter(m=>m.state==='ready').length;
  let stars=0;
  if(win){stars=1+(mowersLeft>=3?1:0)+((S.quiz.correct>=3&&S.quiz.total>0&&S.quiz.correct/S.quiz.total>=.75)?1:0);}
  return{win,stars,level:S.level,kills:S.kills,totalZombies:S.totalZombies,
    fusions:[...S.fusions],newDiscoveries:[...S.newDisc],
    quiz:{...S.quiz},timeSec:Math.round(S.time),mowersLeft,sunEarned:Math.round(S.sunEarned)};}
function endBattle(win){
  S.over=true;S.win=win;S.playing=false;S.trauma=0;S.hitstop=0;
  const res=battleResult(win);
  $('endTitle').textContent=win?'🎉 胜利！草坪守住了！':'💀 僵尸冲进了基地…';
  $('endStars').innerHTML=[1,2,3].map(i=>res.stars>=i
    ?'<span class="lit" style="animation-delay:'+((i-1)*.28)+'s">★</span>'
    :'<span class="dim">★</span>').join('');
  $('endMsg').innerHTML=win
    ?('太棒了！你用 <b style="color:#ffd75e">'+res.fusions.length+'</b> 次融合挡住了全部僵尸。'+
      (res.stars<3?'<br>小提示：少用小推车、多答对题，就能拿满三星！':'<br>完美三星，融合大师！'))
    :'别灰心！多种向日葵和答题攒阳光，把植物融合进化再试一次。';
  const mm=Math.floor(res.timeSec/60),ss=String(res.timeSec%60).padStart(2,'0');
  $('endStats').innerHTML=[
    ['击败僵尸',res.kills+' / '+res.totalZombies],['融合次数',res.fusions.length],
    ['答题正确',res.quiz.correct+' / '+res.quiz.total],['获得阳光','☀️'+res.sunEarned],
    ['小推车剩余',res.mowersLeft+' 辆'],['战斗用时',mm+':'+ss]
  ].map(a=>'<div class="stat"><div class="v">'+a[1]+'</div><div class="k">'+a[0]+'</div></div>').join('');
  const dw=$('endDiscWrap');
  if(res.newDiscoveries.length){dw.style.display='';
    $('endDisc').innerHTML=res.newDiscoveries.map(id=>{
      const r=BY_ID[id];return '<span class="d"><img src="'+(SPRITES[id]||'')+'" alt=""> '+(r?r.name:id)+'</span>';}).join('');
  }else dw.style.display='none';
  const myState=S;setTimeout(()=>{if(S===myState&&S.over)$('endM').classList.add('on');},win?650:900);
  sfx(win?'win':'lose');if(win)feedback(3);
  updHUD();
  if(onEndCb)try{onEndCb(res);}catch(e){}
  try{window.dispatchEvent(new CustomEvent('fusion-battle-end',{detail:res}));}catch(e){}
  return res;}
function winBattle(){banner('🎉 胜利！',2000);endBattle(true);}
function loseBattle(){banner('💀 防线被突破！',2000);sfx('warn');endBattle(false);}

/* ================= 渲染 ================= */
const starField=Array.from({length:130},()=>({x:Math.random(),y:Math.random()*.55,s:Math.random()*1.8+.4,p:Math.random()*6.28}));
/* ===== 战斗场景全画：星穹紫蓝星空 + 远山城堡 + 月亮 + 草坪棋盘（草叶/星光/小径）
   + 左侧房子防线 + 右侧墓碑群。静态层预渲染缓存（尺寸变化才重画），每帧只叠动画层，保 iPad 帧率。 ===== */
function detRng(seed){let a=seed>>>0;return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);
  t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
function rrPath(c,x,y,w,h,r){c.beginPath();c.roundRect(x,y,w,h,Math.min(r,w/2,h/2));}
function star4(c,x,y,r,rot){c.save();c.translate(x,y);c.rotate(rot||0);c.beginPath();
  c.moveTo(0,-r);c.quadraticCurveTo(r*.16,-r*.16,r,0);c.quadraticCurveTo(r*.16,r*.16,0,r);
  c.quadraticCurveTo(-r*.16,r*.16,-r,0);c.quadraticCurveTo(-r*.16,-r*.16,0,-r);c.closePath();c.fill();c.restore();}
function pineTree(c,x,baseY,h,col){c.fillStyle=col;
  c.fillRect(x-h*.035,baseY-h*.16,h*.07,h*.16);
  for(let i=0;i<3;i++){const w=h*(.46-i*.11),y=baseY-h*.12-i*h*.27;
    c.beginPath();c.moveTo(x-w/2,y);c.lineTo(x,y-h*.38);c.lineTo(x+w/2,y);c.closePath();c.fill();}}
function tombstone(c,x,baseY,w,h,tilt,rnd){
  c.save();c.translate(x,baseY);c.rotate(tilt);
  const grd=c.createLinearGradient(-w/2,-h,w/2,0);
  grd.addColorStop(0,'#9aa7c4');grd.addColorStop(.55,'#6d7a9c');grd.addColorStop(1,'#454f6e');
  c.fillStyle='rgba(0,0,0,.4)';c.beginPath();c.ellipse(0,2,w*.62,w*.16,0,0,6.29);c.fill();
  c.fillStyle=grd;c.beginPath();
  c.moveTo(-w/2,0);c.lineTo(-w/2,-h+w/2);c.arc(0,-h+w/2,w/2,Math.PI,0);c.lineTo(w/2,0);c.closePath();c.fill();
  c.strokeStyle='rgba(20,24,52,.65)';c.lineWidth=1.4;c.stroke();
  c.strokeStyle='rgba(255,255,255,.28)';c.lineWidth=1;c.beginPath();
  c.moveTo(-w/2+2,-2);c.lineTo(-w/2+2,-h+w/2);c.arc(0,-h+w/2,w/2-2,Math.PI,Math.PI*1.55);c.stroke();
  /* 裂纹 + 苔藓 + 刻纹 */
  c.strokeStyle='rgba(28,32,58,.7)';c.lineWidth=1;c.beginPath();
  let cx=(rnd()-.5)*w*.5,cy=-h*.82;c.moveTo(cx,cy);
  for(let i=0;i<3;i++){cx+=(rnd()-.5)*w*.3;cy+=h*.16;c.lineTo(cx,cy);}c.stroke();
  c.fillStyle='rgba(90,180,110,.55)';
  for(let i=0;i<4;i++){c.beginPath();c.ellipse((rnd()-.5)*w*.8,-rnd()*h*.3,w*.13,w*.07,rnd()*3,0,6.29);c.fill();}
  c.fillStyle='rgba(230,238,255,.75)';
  if(rnd()<.5)star4(c,0,-h*.62,w*.17,0);
  else{c.fillRect(-1.4,-h*.74,2.8,h*.24);c.fillRect(-w*.16,-h*.66,w*.32,2.8);}
  c.restore();}
let bgCache=null,bgKey='';
function renderStaticScene(){
  const key=Math.round(W)+'x'+Math.round(H)+'@'+DPR;
  if(bgCache&&bgKey===key)return bgCache;
  const pad=28,cv2=document.createElement('canvas');
  cv2.width=Math.round((W+pad*2)*DPR);cv2.height=Math.round((H+pad*2)*DPR);
  const c=cv2.getContext('2d');c.setTransform(DPR,0,0,DPR,pad*DPR,pad*DPR);
  const g=grid(),rnd=detRng(20261228);
  /* --- 星穹紫蓝夜空 --- */
  const sky=c.createLinearGradient(0,-pad,0,H);
  sky.addColorStop(0,'#0b0f3d');sky.addColorStop(.34,'#1c1e63');sky.addColorStop(.58,'#35256e');
  sky.addColorStop(.78,'#173a5e');sky.addColorStop(1,'#0a2e33');
  c.fillStyle=sky;c.fillRect(-pad,-pad,W+pad*2,H+pad*2);
  /* 星云 */
  const neb=[[.18,.1,190,'rgba(150,90,255,.30)'],[.55,.05,230,'rgba(70,120,255,.26)'],
    [.84,.2,170,'rgba(255,110,190,.18)'],[.38,.22,150,'rgba(60,220,210,.15)']];
  for(const[nx,ny,nr,col]of neb){const ng=c.createRadialGradient(nx*W,ny*H,4,nx*W,ny*H,nr);
    ng.addColorStop(0,col);ng.addColorStop(1,'rgba(0,0,0,0)');
    c.fillStyle=ng;c.beginPath();c.arc(nx*W,ny*H,nr,0,6.29);c.fill();}
  /* 银河斜带 */
  c.save();c.translate(W*.46,H*.1);c.rotate(-.32);
  for(let i=0;i<260;i++){const x=(rnd()-.5)*W*1.15,y=(rnd()+rnd()-1)*H*.085;
    c.globalAlpha=.14+rnd()*.55;c.fillStyle=rnd()<.2?'#c9a7ff':'#e6efff';
    c.beginPath();c.arc(x,y,.5+rnd()*1.5,0,6.29);c.fill();}
  c.restore();c.globalAlpha=1;
  /* 星星（大小/色温/十字星芒） */
  for(let i=0;i<210;i++){const x=rnd()*W,y=rnd()*H*.52,s=.5+rnd()*1.9;
    c.globalAlpha=.35+rnd()*.65;
    c.fillStyle=['#ffffff','#dfe9ff','#ffe9b8','#bffcff'][(rnd()*4)|0];
    c.beginPath();c.arc(x,y,s,0,6.29);c.fill();
    if(rnd()<.09)star4(c,x,y,s*4.2,rnd()*.8);}
  c.globalAlpha=1;
  /* --- 月亮（光晕+环形山+明暗界） --- */
  const mx=W*.812,my=H*.058,mr=Math.max(16,Math.min(26,H*.044));
  const mg=c.createRadialGradient(mx,my,mr*.3,mx,my,mr*4.4);
  mg.addColorStop(0,'rgba(255,246,200,.85)');mg.addColorStop(.32,'rgba(255,233,168,.34)');mg.addColorStop(1,'rgba(255,233,168,0)');
  c.fillStyle=mg;c.beginPath();c.arc(mx,my,mr*4.4,0,6.29);c.fill();
  const moonG=c.createRadialGradient(mx-mr*.35,my-mr*.35,mr*.15,mx,my,mr);
  moonG.addColorStop(0,'#fffbe8');moonG.addColorStop(.72,'#f7e3a1');moonG.addColorStop(1,'#d9b96a');
  c.fillStyle=moonG;c.beginPath();c.arc(mx,my,mr,0,6.29);c.fill();
  c.fillStyle='rgba(190,155,90,.5)';
  [[-.34,-.18,.2],[.22,.3,.26],[.42,-.34,.15],[-.08,.52,.13],[.08,-.55,.11]].forEach(([ox,oy,or2])=>{
    c.beginPath();c.arc(mx+ox*mr,my+oy*mr,or2*mr,0,6.29);c.fill();
    c.strokeStyle='rgba(255,255,240,.5)';c.lineWidth=1;c.stroke();});
  c.fillStyle='rgba(90,80,150,.18)';c.beginPath();c.arc(mx+mr*.42,my+mr*.1,mr*.92,0,6.29);c.fill();
  /* --- 远山两层剪影（雪线高光） --- */
  const ridge=(base,amp,col,seed,hl)=>{const r2=detRng(seed);const pts=[];
    for(let x=-pad;x<=W+pad;x+=W/14)pts.push([x,base-Math.abs(Math.sin(x/170+seed))*amp-r2()*amp*.35]);
    c.fillStyle=col;c.beginPath();c.moveTo(-pad,base+8);
    pts.forEach(([x,y])=>c.lineTo(x,y));c.lineTo(W+pad,base+8);c.closePath();c.fill();
    c.strokeStyle=hl;c.lineWidth=1.6;c.beginPath();
    pts.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke();};
  ridge(g.gy+4,H*.105,'rgba(38,34,96,.92)',7,'rgba(180,190,255,.4)');
  ridge(g.gy+8,H*.062,'rgba(24,26,72,.96)',13,'rgba(140,220,255,.3)');
  /* --- 城堡剪影（塔楼/城垛/亮窗/旗帜） --- */
  (function castle(){const bx=W*.655,by=g.gy+6,bw=Math.max(74,W*.13),bh=H*.085;
    c.fillStyle='#262e6e';
    c.fillRect(bx-bw/2,by-bh,bw,bh);
    [[-bw/2,bh*1.5,bw*.2],[bw/2-bw*.2,bh*1.72,bw*.2],[-bw*.11,bh*1.95,bw*.22]].forEach(([ox,th,tw])=>{
      c.fillRect(bx+ox,by-th,tw,th);
      c.beginPath();c.moveTo(bx+ox-3,by-th);c.lineTo(bx+ox+tw/2,by-th-bh*.52);c.lineTo(bx+ox+tw+3,by-th);c.closePath();
      c.fillStyle='#46307e';c.fill();c.fillStyle='#262e6e';});
    for(let i=0;i<7;i++)c.fillRect(bx-bw/2+i*bw/6.4,by-bh-6,bw*.07,7);
    c.fillStyle='#ffd75e';
    [[-.36,.62],[-.12,.4],[.14,.58],[.36,.34],[0,.78]].forEach(([ox,oy])=>{
      c.globalAlpha=.75+rnd()*.25;rrPath(c,bx+ox*bw-2.4,by-bh*oy-4,4.8,8,2.4);c.fill();});
    c.globalAlpha=1;c.strokeStyle='#0d1138';c.lineWidth=2;
    c.beginPath();c.moveTo(bx,by-bh*1.95-bh*.52);c.lineTo(bx,by-bh*1.95-bh*.52-15);c.stroke();
    c.fillStyle='#ff5a7a';c.beginPath();
    c.moveTo(bx,by-bh*1.95-bh*.52-15);c.lineTo(bx+15,by-bh*1.95-bh*.52-11);
    c.lineTo(bx,by-bh*1.95-bh*.52-7);c.closePath();c.fill();})();
  /* 松林地平线 */
  for(let i=0;i<26;i++){const x=(i/25)*W+(rnd()-.5)*22;
    if(x>g.gx-14&&x<g.gx+g.gw+14&&rnd()<.55)continue;
    pineTree(c,x,g.gy+9,H*(.045+rnd()*.05),'rgba(10,20,52,.95)');}
  /* --- 草坪棋盘格：木石边框 + 割草条纹 + 草叶/三叶草/小花/星光 + 每行小径 --- */
  c.save();c.shadowColor='rgba(40,255,170,.32)';c.shadowBlur=26;
  const soil=c.createLinearGradient(0,g.gy,0,g.gy+g.gh);
  soil.addColorStop(0,'#4a2f18');soil.addColorStop(1,'#2b1a0c');
  c.fillStyle=soil;rrPath(c,g.gx-9,g.gy-9,g.gw+18,g.gh+18,20);c.fill();c.restore();
  c.strokeStyle='rgba(255,205,120,.5)';c.lineWidth=2;rrPath(c,g.gx-9,g.gy-9,g.gw+18,g.gh+18,20);c.stroke();
  c.save();rrPath(c,g.gx-2,g.gy-2,g.gw+4,g.gh+4,14);c.clip();
  for(let r=0;r<CONFIG.rows;r++)for(let col=0;col<CONFIG.cols;col++){
    const x=g.gx+col*g.cw,y=g.gy+r*g.ch,alt=(r+col)%2===0;
    const lg=c.createLinearGradient(x,y,x+g.cw*.4,y+g.ch);
    if(alt){lg.addColorStop(0,'#3cb566');lg.addColorStop(.55,'#2a9a52');lg.addColorStop(1,'#1c703c');}
    else{lg.addColorStop(0,'#2f9e57');lg.addColorStop(.55,'#227f45');lg.addColorStop(1,'#155c31');}
    c.fillStyle=lg;c.fillRect(x,y,g.cw,g.ch);
    /* 割草斜向光带 */
    c.fillStyle='rgba(255,255,220,.055)';
    c.beginPath();c.moveTo(x+g.cw*.15,y+g.ch);c.lineTo(x+g.cw*.62,y);c.lineTo(x+g.cw*.95,y);c.lineTo(x+g.cw*.48,y+g.ch);c.closePath();c.fill();
    c.strokeStyle='rgba(8,44,24,.5)';c.lineWidth=1.4;c.strokeRect(x+.7,y+.7,g.cw-1.4,g.ch-1.4);
    c.strokeStyle='rgba(190,255,210,.18)';c.lineWidth=1;
    c.beginPath();c.moveTo(x+1.5,y+1.5);c.lineTo(x+g.cw-1.5,y+1.5);c.stroke();
    /* 每行被踩出的小径（僵尸行进带） */
    const py=y+g.ch*.6;
    const pg=c.createLinearGradient(x,py-g.ch*.2,x,py+g.ch*.24);
    pg.addColorStop(0,'rgba(190,160,105,0)');pg.addColorStop(.5,'rgba(190,160,105,.17)');pg.addColorStop(1,'rgba(190,160,105,0)');
    c.fillStyle=pg;c.fillRect(x,py-g.ch*.2,g.cw,g.ch*.44);
    c.fillStyle='rgba(70,50,30,.2)';
    for(let f=0;f<2;f++){c.beginPath();
      c.ellipse(x+g.cw*(.28+f*.44),py+(f?4:-3),4.6,2.4,.3,0,6.29);c.fill();}
    /* 草叶纹理 */
    const blades=Math.max(9,Math.min(18,g.cw*.2))|0;
    for(let i=0;i<blades;i++){const bx=x+3+rnd()*(g.cw-6),by=y+g.ch*.22+rnd()*g.ch*.74,
        bh=3+rnd()*5.5,lean=(rnd()-.5)*7;
      c.strokeStyle=['rgba(120,235,140,.42)','rgba(70,200,105,.4)','rgba(190,255,160,.34)','rgba(30,130,70,.5)'][(rnd()*4)|0];
      c.lineWidth=1.3;c.beginPath();c.moveTo(bx,by);
      c.quadraticCurveTo(bx+lean*.4,by-bh*.6,bx+lean,by-bh);c.stroke();}
    /* 三叶草与小花 */
    if(rnd()<.75){const cx=x+6+rnd()*(g.cw-12),cy=y+8+rnd()*(g.ch-14);
      c.fillStyle='rgba(90,220,130,.85)';
      for(let i=0;i<3;i++){c.beginPath();c.arc(cx+Math.cos(i*2.1)*2.6,cy+Math.sin(i*2.1)*2.6,2.5,0,6.29);c.fill();}}
    if(rnd()<.42){const fx=x+7+rnd()*(g.cw-14),fy=y+8+rnd()*(g.ch-16),
        fc=['#ffb7d9','#ffffff','#ffe97a','#c9a7ff'][(rnd()*4)|0];
      c.fillStyle=fc;
      for(let i=0;i<5;i++){c.beginPath();c.arc(fx+Math.cos(i*1.257)*3.2,fy+Math.sin(i*1.257)*3.2,2.5,0,6.29);c.fill();}
      c.fillStyle='#ffb62e';c.beginPath();c.arc(fx,fy,2,0,6.29);c.fill();}
    /* 草坪星光露珠 */
    for(let i=0;i<2;i++){c.fillStyle='rgba(210,255,235,.75)';
      star4(c,x+5+rnd()*(g.cw-10),y+5+rnd()*(g.ch-10),2.4+rnd()*2.2,rnd());}
  }
  /* 草坪整体星辉罩 */
  const lawnGlow=c.createRadialGradient(W*.46,g.gy+g.gh*.42,30,W*.46,g.gy+g.gh*.42,g.gw*.62);
  lawnGlow.addColorStop(0,'rgba(160,255,205,.10)');lawnGlow.addColorStop(1,'rgba(0,0,0,.16)');
  c.fillStyle=lawnGlow;c.fillRect(g.gx-2,g.gy-2,g.gw+4,g.gh+4);
  c.restore();
  /* --- 左侧房子 / 防线（石墙木梁+瓦顶+每行暖窗+水晶） --- */
  (function house(){const hx=1,hw=g.gx+3,hy=g.gy-6,hh=g.gh+12;
    const wall=c.createLinearGradient(hx,hy,hx+hw,hy);
    wall.addColorStop(0,'#4c4470');wall.addColorStop(.6,'#6a5f8f');wall.addColorStop(1,'#574d7d');
    c.fillStyle='rgba(0,0,0,.42)';rrPath(c,hx+3,hy+5,hw,hh,12);c.fill();
    c.fillStyle=wall;rrPath(c,hx,hy,hw,hh,12);c.fill();
    c.save();rrPath(c,hx,hy,hw,hh,12);c.clip();
    c.strokeStyle='rgba(24,20,52,.42)';c.lineWidth=1.2;
    for(let y=hy+12;y<hy+hh;y+=15){c.beginPath();c.moveTo(hx,y);c.lineTo(hx+hw,y);c.stroke();
      for(let x=hx+((y/15|0)%2)*14;x<hx+hw;x+=28){c.beginPath();c.moveTo(x,y);c.lineTo(x,y+15);c.stroke();}}
    c.fillStyle='rgba(62,38,18,.9)';c.fillRect(hx+hw-7,hy,7,hh);c.fillRect(hx,hy,6,hh);
    /* 藤蔓与叶 */
    c.strokeStyle='rgba(46,150,80,.85)';c.lineWidth=2.2;c.beginPath();
    c.moveTo(hx+hw*.24,hy+hh);
    for(let y=hy+hh;y>hy+18;y-=26)c.quadraticCurveTo(hx+hw*.24+Math.sin(y/34)*9,y-13,hx+hw*.24+Math.sin((y-26)/34)*9,y-26);
    c.stroke();c.fillStyle='rgba(90,210,120,.9)';
    for(let i=0;i<15;i++){const ly=hy+26+rnd()*(hh-44);
      c.beginPath();c.ellipse(hx+hw*.24+Math.sin(ly/34)*9+(rnd()-.5)*13,ly,4.6,2.7,rnd()*3,0,6.29);c.fill();}
    c.restore();
    /* 瓦屋顶 + 烟囱 */
    c.fillStyle='#5a3a68';c.beginPath();
    c.moveTo(hx-5,hy+10);c.lineTo(hx+hw/2,hy-Math.max(26,H*.062));c.lineTo(hx+hw+7,hy+10);c.closePath();c.fill();
    c.strokeStyle='rgba(255,190,220,.35)';c.lineWidth=1.6;c.stroke();
    c.strokeStyle='rgba(30,16,48,.55)';c.lineWidth=1.2;
    for(let i=1;i<4;i++){const t=i/4;c.beginPath();
      c.moveTo(hx-5+(hw/2+5)*t,hy+10-(Math.max(26,H*.062)+10)*t);
      c.lineTo(hx+hw+7-(hw/2+7)*t,hy+10-(Math.max(26,H*.062)+10)*t);c.stroke();}
    c.fillStyle='#7a6a96';c.fillRect(hx+hw*.66,hy-Math.max(30,H*.07),Math.max(9,hw*.17),Math.max(18,H*.045));
    c.fillStyle='rgba(230,236,255,.5)';
    for(let i=0;i<3;i++){c.beginPath();c.arc(hx+hw*.74+i*6,hy-Math.max(36,H*.082)-i*9,5+i*2.6,0,6.29);c.fill();}
    /* 屋顶星晶 + 圆窗 */
    c.save();c.shadowColor='#7df3ff';c.shadowBlur=16;c.fillStyle='#bffcff';
    const kx=hx+hw/2,ky=hy-Math.max(26,H*.062)-9;
    c.beginPath();c.moveTo(kx,ky-11);c.lineTo(kx+6,ky);c.lineTo(kx,ky+11);c.lineTo(kx-6,ky);c.closePath();c.fill();c.restore();
    /* 每行一扇暖窗（与防线行对齐） */
    for(let r=0;r<CONFIG.rows;r++){const wy=g.gy+(r+.5)*g.ch,ww=Math.min(hw*.4,38),wh=Math.min(g.ch*.52,46),
        wcx=hx+hw*.74,wx=wcx-ww/2;
      const wg=c.createRadialGradient(wcx,wy,2,wcx,wy,ww*1.15);
      wg.addColorStop(0,'rgba(255,214,120,.8)');wg.addColorStop(1,'rgba(255,180,60,0)');
      c.fillStyle=wg;c.beginPath();c.arc(wcx,wy,ww*1.15,0,6.29);c.fill();
      c.fillStyle='#3a2410';rrPath(c,wx-3,wy-wh/2-3,ww+6,wh+6,9);c.fill();
      const glass=c.createLinearGradient(wx,wy-wh/2,wx,wy+wh/2);
      glass.addColorStop(0,'#fff0b8');glass.addColorStop(.55,'#ffc95e');glass.addColorStop(1,'#e08a2e');
      c.fillStyle=glass;rrPath(c,wx,wy-wh/2,ww,wh,7);c.fill();
      c.strokeStyle='#5a3a18';c.lineWidth=2.4;
      c.beginPath();c.moveTo(wcx,wy-wh/2);c.lineTo(wcx,wy+wh/2);
      c.moveTo(wx,wy);c.lineTo(wx+ww,wy);c.stroke();
      c.fillStyle='rgba(255,255,255,.4)';c.beginPath();
      c.moveTo(wx+3,wy+wh/2-3);c.lineTo(wx+ww*.44,wy-wh/2+3);c.lineTo(wx+ww*.66,wy-wh/2+3);c.lineTo(wx+ww*.25,wy+wh/2-3);c.closePath();c.fill();}
    c.strokeStyle='rgba(190,200,255,.4)';c.lineWidth=1.6;rrPath(c,hx,hy,hw,hh,12);c.stroke();
  })();
  /* --- 右侧墓碑群 / 星门墓园 --- */
  (function graveyard(){const gx0=g.gx+g.gw+2,gw2=W-gx0-1,gy0=g.gy-6,gh2=g.gh+12;
    const soil2=c.createLinearGradient(gx0,gy0,gx0+gw2,gy0+gh2);
    soil2.addColorStop(0,'#33284e');soil2.addColorStop(.55,'#241c3d');soil2.addColorStop(1,'#17122c');
    c.fillStyle=soil2;rrPath(c,gx0,gy0,gw2,gh2,12);c.fill();
    c.save();rrPath(c,gx0,gy0,gw2,gh2,12);c.clip();
    /* 裂土与每行来路 */
    for(let r=0;r<CONFIG.rows;r++){const py=g.gy+(r+.72)*g.ch;
      const pg=c.createLinearGradient(gx0,py-g.ch*.2,W,py+g.ch*.2);
      pg.addColorStop(0,'rgba(170,145,105,.05)');pg.addColorStop(1,'rgba(170,145,105,.3)');
      c.fillStyle=pg;c.fillRect(gx0,py-g.ch*.2,gw2,g.ch*.4);}
    c.strokeStyle='rgba(8,6,22,.65)';c.lineWidth=1.3;
    for(let i=0;i<14;i++){let x=gx0+rnd()*gw2,y=gy0+rnd()*gh2;c.beginPath();c.moveTo(x,y);
      for(let j=0;j<3;j++){x+=(rnd()-.5)*22;y+=rnd()*16;c.lineTo(x,y);}c.stroke();}
    /* 铁栅栏（靠草坪一侧） */
    c.fillStyle='#141832';
    for(let y=gy0+4;y<gy0+gh2-4;y+=13){c.fillRect(gx0+2,y,3.4,10);
      c.beginPath();c.moveTo(gx0+1,y);c.lineTo(gx0+3.7,y-5);c.lineTo(gx0+6.4,y);c.closePath();c.fill();}
    c.fillRect(gx0+1,gy0+10,5,gh2-20);
    /* 枯树 */
    c.strokeStyle='#100d26';c.lineCap='round';
    const tx=gx0+gw2*.78,ty=gy0+gh2*.3;
    c.lineWidth=Math.max(5,gw2*.09);c.beginPath();c.moveTo(tx,ty);c.quadraticCurveTo(tx-4,ty-gh2*.14,tx-9,ty-gh2*.24);c.stroke();
    c.lineWidth=3.4;
    [[-9,-.24,-gw2*.42,-.36],[-7,-.2,gw2*.3,-.34],[-9,-.24,-gw2*.2,-.42]].forEach(([ox,oy,dx,dy])=>{
      c.beginPath();c.moveTo(tx+ox,ty+gh2*oy);
      c.quadraticCurveTo(tx+ox+dx*.55,ty+gh2*(oy+dy)*.55,tx+ox+dx,ty+gh2*dy);c.stroke();});
    c.lineCap='butt';
    /* 墓碑群：每行 1-2 块，大小/倾斜不一 */
    for(let r=0;r<CONFIG.rows;r++){const baseY=g.gy+(r+.94)*g.ch;
      const n=gw2>64?2:1;
      for(let i=0;i<n;i++){const tw=Math.min(gw2*(n===2?.4:.62),46)*(0.82+rnd()*.36),
          th=Math.min(g.ch*.78,64)*(0.8+rnd()*.4),
          tx2=gx0+gw2*(n===2?(.3+i*.46):.56)+(rnd()-.5)*6;
        tombstone(c,tx2,baseY-(i?g.ch*.34:0),tw,th,(rnd()-.5)*.17,rnd);}}
    /* 发光蘑菇 + 紫雾 + 骨头 */
    for(let i=0;i<16;i++){const x=gx0+8+rnd()*(gw2-14),y=gy0+14+rnd()*(gh2-24);
      c.save();c.shadowColor=rnd()<.5?'#7df3ff':'#c9a7ff';c.shadowBlur=9;
      c.fillStyle=rnd()<.5?'#9df3ff':'#d9bfff';
      c.beginPath();c.arc(x,y,2.6+rnd()*2,Math.PI,0);c.fill();c.restore();
      c.fillStyle='rgba(240,240,255,.85)';c.fillRect(x-1,y,2,3.6);}
    c.fillStyle='rgba(170,140,255,.13)';
    for(let i=0;i<6;i++){c.beginPath();
      c.ellipse(gx0+gw2*(.25+rnd()*.6),gy0+rnd()*gh2,gw2*.42,11+rnd()*9,0,0,6.29);c.fill();}
    c.strokeStyle='rgba(240,238,225,.8)';c.lineWidth=3;c.lineCap='round';
    [[.34,.86],[.68,.16]].forEach(([ox,oy])=>{const x=gx0+gw2*ox,y=gy0+gh2*oy;
      c.beginPath();c.moveTo(x-8,y+3);c.lineTo(x+8,y-3);c.stroke();
      [[-8,3],[8,-3]].forEach(([dx,dy])=>{c.beginPath();c.arc(x+dx,y+dy,3.2,0,6.29);
        c.fillStyle='rgba(240,238,225,.85)';c.fill();});});
    c.lineCap='butt';
    c.restore();
    c.strokeStyle='rgba(190,170,255,.38)';c.lineWidth=1.6;rrPath(c,gx0,gy0,gw2,gh2,12);c.stroke();
  })();
  /* --- 前景：底部草丛剪影 + 小花 + 路牌 --- */
  const fy=g.gy+g.gh+7;
  c.fillStyle='rgba(6,26,20,.92)';c.fillRect(-pad,fy+8,W+pad*2,H-fy+pad);
  for(let x=-6;x<W+8;x+=7){const bh=9+rnd()*17;
    c.strokeStyle=rnd()<.3?'rgba(70,200,120,.85)':'rgba(16,70,44,.95)';c.lineWidth=2.4;
    c.beginPath();c.moveTo(x,H+4);c.quadraticCurveTo(x+3,H-bh*.55,x+(rnd()-.5)*11,H-bh);c.stroke();}
  for(let i=0;i<26;i++){c.fillStyle=['#ffb7d9','#ffe97a','#ffffff','#c9a7ff'][(rnd()*4)|0];
    c.beginPath();c.arc(rnd()*W,fy+13+rnd()*Math.max(8,H-fy-16),2.2,0,6.29);c.fill();}
  bgCache=cv2;bgKey=key;return cv2;}
function drawScene(now,g){
  const bg=renderStaticScene();
  ctx.drawImage(bg,-28,-28,W+56,H+56);
  /* 极光丝带（动画层） */
  for(let i=0;i<3;i++){ctx.beginPath();
    for(let x=0;x<=W;x+=24){const y=H*(.055+i*.045)+Math.sin(x/210+now/1700+i*2)*13;
      x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle=['rgba(125,243,255,.055)','rgba(201,167,255,.05)','rgba(125,255,176,.04)'][i];
    ctx.lineWidth=30-i*6;ctx.stroke();
    ctx.strokeStyle=['rgba(125,243,255,.1)','rgba(201,167,255,.08)','rgba(125,255,176,.07)'][i];
    ctx.lineWidth=7-i*1.6;ctx.stroke();}
  /* 闪烁星 + 萤火虫 */
  for(const s of starField){ctx.globalAlpha=.25+.65*Math.abs(Math.sin(now/900+s.p));
    ctx.fillStyle='#eaf2ff';ctx.beginPath();ctx.arc(s.x*W,s.y*H*.72,s.s,0,6.29);ctx.fill();}
  ctx.globalAlpha=1;
  for(let i=0;i<16;i++){const fx=(Math.sin(now/2600+i*2.39)*.5+.5)*W,
      fy2=g.gy+((i*53)%Math.max(40,g.gh))+Math.sin(now/640+i*1.7)*7;
    ctx.save();ctx.globalAlpha=.35+.55*Math.abs(Math.sin(now/520+i*2.1));
    ctx.shadowColor='#c6ff9a';ctx.shadowBlur=9;ctx.fillStyle='#e6ffb0';
    ctx.beginPath();ctx.arc(fx,fy2,2.1,0,6.29);ctx.fill();ctx.restore();}
  /* 左侧防线水晶柱（每行一颗，脉冲） */
  ctx.save();ctx.strokeStyle='rgba(125,243,255,.55)';ctx.lineWidth=2.4;
  ctx.shadowColor='#7df3ff';ctx.shadowBlur=12;ctx.setLineDash([9,7]);ctx.lineDashOffset=-now/46;
  ctx.beginPath();ctx.moveTo(g.gx-7,g.gy-2);ctx.lineTo(g.gx-7,g.gy+g.gh+2);ctx.stroke();ctx.setLineDash([]);
  for(let r=0;r<CONFIG.rows;r++){const cy=g.gy+(r+.5)*g.ch,pulse=1+Math.sin(now/430+r*1.25)*.16;
    ctx.save();ctx.translate(g.gx-7,cy);ctx.scale(pulse,pulse);
    ctx.fillStyle='#bffcff';ctx.beginPath();
    ctx.moveTo(0,-9);ctx.lineTo(5,0);ctx.lineTo(0,9);ctx.lineTo(-5,0);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.9)';ctx.beginPath();ctx.arc(-1.4,-2.6,1.7,0,6.29);ctx.fill();ctx.restore();}
  ctx.restore();
  /* 右侧星门旋涡（墓园入口） */
  const portalX=g.gx+g.gw+Math.max(17,(W-g.gx-g.gw)*.52),portalY=g.gy+g.gh/2;
  ctx.save();ctx.translate(portalX,portalY);
  const vg2=ctx.createRadialGradient(0,0,2,0,0,g.gh*.34);
  vg2.addColorStop(0,'rgba(8,4,30,.72)');vg2.addColorStop(.62,'rgba(80,40,160,.34)');vg2.addColorStop(1,'rgba(80,40,160,0)');
  ctx.fillStyle=vg2;ctx.beginPath();ctx.ellipse(0,0,g.cw*.32,g.gh*.27,0,0,6.29);ctx.fill();
  for(let i=0;i<3;i++){ctx.beginPath();
    ctx.ellipse(0,0,Math.max(8,g.cw*(.28-i*.06)),g.gh*(.255-i*.04),0,now/680+i*2.1,now/680+i*2.1+4.4);
    ctx.strokeStyle=['rgba(216,190,255,.85)','rgba(125,243,255,.65)','rgba(255,140,80,.5)'][i];
    ctx.lineWidth=5-i;ctx.shadowColor='#c9a7ff';ctx.shadowBlur=16;ctx.stroke();}
  for(let i=0;i<7;i++){const a=now/520+i*.9;
    ctx.fillStyle='#e9dcff';ctx.globalAlpha=.5+.5*Math.sin(now/380+i*2);
    star4(ctx,Math.cos(a)*g.cw*.31,Math.sin(a)*g.gh*.26,3.4,a);}
  ctx.globalAlpha=1;ctx.restore();
  /* 墓园紫雾漂移 */
  ctx.save();ctx.fillStyle='rgba(180,150,255,.10)';
  for(let i=0;i<3;i++){const my2=g.gy+g.gh*(.2+i*.3)+Math.sin(now/2100+i*2)*7;
    ctx.beginPath();ctx.ellipse(W-24+Math.sin(now/1700+i)*9,my2,44,12,0,0,6.29);ctx.fill();}
  ctx.restore();}
/* ===== 炮弹绘制（按阶位/元素分形） ===== */
function drawBullet(b,bx,by,now,g){
  const tier=b.tier||1,art=BULLET_ART[b.kind]||BULLET_ART.pea;
  const base=clamp(g.ch*.115,5,9.5),r=base*[1,1.55,2.45][tier-1];
  const flick=1+Math.sin(now/46+(b.seed||0)*7)*.07;
  ctx.save();ctx.translate(bx,by);
  ctx.shadowColor=art.c;ctx.shadowBlur=[11,19,30][tier-1];
  const orb=(rad,c1,c2)=>{const og=ctx.createRadialGradient(-rad*.36,-rad*.38,rad*.12,0,0,rad);
    og.addColorStop(0,'#ffffff');og.addColorStop(.34,c1);og.addColorStop(1,c2);
    ctx.fillStyle=og;ctx.beginPath();ctx.arc(0,0,rad,0,6.29);ctx.fill();};
  const flame=(rad,cols)=>{for(let i=0;i<3;i++){const fr=rad*(1.5-i*.34)*flick,ox=-rad*(.72-i*.3);
      ctx.fillStyle=cols[i];ctx.globalAlpha=.5+i*.24;ctx.beginPath();
      ctx.moveTo(rad*.72,0);ctx.quadraticCurveTo(ox,fr*.62,ox-fr*1.05,Math.sin(now/60+i*2)*rad*.16);
      ctx.quadraticCurveTo(ox,-fr*.62,rad*.72,0);ctx.closePath();ctx.fill();}
    ctx.globalAlpha=1;};
  const crystal=(rad,c1,c2)=>{ctx.save();ctx.rotate((b.t||0)*5.2);
    ctx.fillStyle=c1;ctx.beginPath();
    ctx.moveTo(rad*1.35,0);ctx.lineTo(rad*.25,-rad*.72);ctx.lineTo(-rad*1.05,-rad*.34);
    ctx.lineTo(-rad*.72,rad*.5);ctx.lineTo(rad*.3,rad*.78);ctx.closePath();ctx.fill();
    ctx.fillStyle='rgba(255,255,255,.75)';ctx.beginPath();
    ctx.moveTo(rad*1.35,0);ctx.lineTo(rad*.25,-rad*.72);ctx.lineTo(0,0);ctx.closePath();ctx.fill();
    ctx.fillStyle=c2;ctx.globalAlpha=.55;ctx.beginPath();
    ctx.moveTo(-rad*1.05,-rad*.34);ctx.lineTo(-rad*.72,rad*.5);ctx.lineTo(0,0);ctx.closePath();ctx.fill();
    ctx.restore();ctx.globalAlpha=1;};
  const arcs=(rad,col,n)=>{ctx.strokeStyle=col;ctx.lineWidth=Math.max(1.6,rad*.13);ctx.lineCap='round';
    for(let i=0;i<n;i++){const a=(b.t||0)*7+i*(6.28/n);ctx.beginPath();
      let px=Math.cos(a)*rad*.95,py=Math.sin(a)*rad*.95;ctx.moveTo(px,py);
      for(let j=1;j<=3;j++){const aa=a+j*.34,rr2=rad*(.95+j*.1);
        px=Math.cos(aa)*rr2+(Math.random()-.5)*4;py=Math.sin(aa)*rr2+(Math.random()-.5)*4;ctx.lineTo(px,py);}
      ctx.stroke();}ctx.lineCap='butt';};
  switch(b.kind){
    case 'pea':case 'pea2':{
      ctx.rotate(Math.sin((b.t||0)*9)*.14);
      const og=ctx.createRadialGradient(-r*.35,-r*.4,r*.12,0,0,r*1.15);
      og.addColorStop(0,'#eaffd8');og.addColorStop(.4,art.c);og.addColorStop(1,art.c2);
      ctx.fillStyle=og;ctx.beginPath();ctx.ellipse(0,0,r*1.12,r*.94,0,0,6.29);ctx.fill();
      ctx.fillStyle='rgba(46,140,60,.9)';ctx.beginPath();
      ctx.ellipse(-r*.72,-r*.72,r*.52,r*.24,-.7,0,6.29);ctx.fill();
      if(tier>=2){ctx.fillStyle='#fff3b0';star4(ctx,r*.3,-r*.3,r*.42,now/300);}
      break;}
    case 'iceshard':case 'icecrystal':crystal(r,art.c,art.c2);orb(r*.34,'#ffffff','#9adcff');break;
    case 'kernel':case 'corncluster':{
      const n=tier>=2?3:1;
      for(let i=0;i<n;i++){const ox=(i-(n-1)/2)*r*.78,oy=(i%2?-1:1)*r*.3*(n>1?1:0);
        ctx.save();ctx.translate(ox,oy);ctx.rotate((b.t||0)*6+i);
        const kg=ctx.createRadialGradient(-r*.2,-r*.25,1,0,0,r*.78);
        kg.addColorStop(0,'#fff8d6');kg.addColorStop(.5,'#ffd75e');kg.addColorStop(1,'#d97c00');
        ctx.fillStyle=kg;ctx.beginPath();ctx.ellipse(0,0,r*.62,r*.8,0,0,6.29);ctx.fill();
        ctx.strokeStyle='rgba(160,90,0,.55)';ctx.lineWidth=1;
        for(let j=-1;j<=1;j++){ctx.beginPath();ctx.moveTo(j*r*.3,-r*.68);ctx.lineTo(j*r*.3,r*.68);ctx.stroke();}
        ctx.restore();}
      break;}
    case 'fireball':case 'bigfire':flame(r,['rgba(255,90,30,.75)','rgba(255,160,40,.9)','#ffd75e']);orb(r*.82,'#ffe97a','#ff6b1e');break;
    case 'meteor':{
      flame(r*1.06,['rgba(120,70,50,.7)','rgba(255,90,30,.9)','#ffb62e']);
      const mg2=ctx.createRadialGradient(-r*.3,-r*.34,r*.14,0,0,r);
      mg2.addColorStop(0,'#fff3b0');mg2.addColorStop(.42,'#ff9d3d');mg2.addColorStop(.78,'#8a4a30');mg2.addColorStop(1,'#4a2a1e');
      ctx.fillStyle=mg2;ctx.beginPath();
      for(let i=0;i<9;i++){const a=i/9*6.28,rr2=r*(.86+((i*37)%10)/38);
        i?ctx.lineTo(Math.cos(a)*rr2,Math.sin(a)*rr2):ctx.moveTo(Math.cos(a)*rr2,Math.sin(a)*rr2);}
      ctx.closePath();ctx.fill();
      ctx.fillStyle='rgba(255,220,120,.95)';
      [[-.3,-.2,.17],[.28,.3,.13],[.05,-.48,.1]].forEach(([ox,oy,or2])=>{
        ctx.beginPath();ctx.arc(ox*r,oy*r,or2*r,0,6.29);ctx.fill();});
      break;}
    case 'frostfire':case 'frostcomet':{
      flame(r*.94,['rgba(255,110,40,.7)','rgba(255,180,70,.88)','#ffe9a8']);
      crystal(r*.92,'#cffcff','#3fa9e0');orb(r*.4,'#ffffff','#ffb62e');break;}
    case 'magnet':case 'chain':{
      orb(r*.8,art.c,art.c2);
      ctx.strokeStyle='rgba(230,240,255,.92)';ctx.lineWidth=Math.max(2,r*.17);
      ctx.beginPath();ctx.ellipse(0,0,r*1.08,r*.44,-.42,0,6.29);ctx.stroke();
      ctx.strokeStyle='rgba(255,110,90,.95)';ctx.beginPath();
      ctx.ellipse(0,0,r*1.08,r*.44,-.42,2.6,3.7);ctx.stroke();
      arcs(r,tier>=3?'#e9dcff':'#c9a7ff',tier>=3?4:3);
      ctx.fillStyle='#fff';star4(ctx,0,0,r*.4,now/260);break;}
    case 'solar':{
      ctx.strokeStyle='#ffb62e';ctx.lineWidth=Math.max(2.2,r*.18);ctx.lineCap='round';
      for(let i=0;i<8;i++){const a=now/420+i*.785;
        ctx.beginPath();ctx.moveTo(Math.cos(a)*r*.82,Math.sin(a)*r*.82);
        ctx.lineTo(Math.cos(a)*r*1.28,Math.sin(a)*r*1.28);ctx.stroke();}
      ctx.lineCap='butt';orb(r*.84,'#ffe97a','#ff9d00');break;}
    case 'armored':{
      orb(r*.92,'#e8c898','#7a4a1e');
      ctx.strokeStyle='rgba(90,55,25,.75)';ctx.lineWidth=Math.max(1.6,r*.13);
      for(let i=-1;i<=1;i++){ctx.beginPath();ctx.arc(i*r*.42,0,r*.72,-1.15,1.15);ctx.stroke();}
      ctx.strokeStyle='#cfd8ea';ctx.lineWidth=Math.max(2.4,r*.22);
      ctx.beginPath();ctx.moveTo(-r*.9,-r*.28);ctx.quadraticCurveTo(0,-r*.62,r*.9,-r*.28);ctx.stroke();
      ctx.fillStyle='#ffd75e';star4(ctx,r*.34,-r*.42,r*.34,0);break;}
    case 'bombseed':{
      orb(r*.9,'#a8744a','#33200f');
      ctx.strokeStyle='#5a3a18';ctx.lineWidth=Math.max(2,r*.16);ctx.beginPath();
      ctx.moveTo(r*.3,-r*.78);ctx.quadraticCurveTo(r*.72,-r*1.22,r*1.02,-r*.94);ctx.stroke();
      ctx.fillStyle='#ffd75e';star4(ctx,r*1.06,-r*.92,r*.4*(1+Math.sin(now/40)*.25),now/160);
      ctx.fillStyle='rgba(255,240,210,.92)';ctx.font='900 '+Math.round(r*1.05)+'px sans-serif';
      ctx.textAlign='center';ctx.fillText('!',0,r*.38);break;}
    case 'beam':{
      const len=r*3.6;
      const bg2=ctx.createLinearGradient(-len,0,r,0);
      bg2.addColorStop(0,'rgba(122,63,224,0)');bg2.addColorStop(.45,'rgba(125,243,255,.72)');
      bg2.addColorStop(.82,'rgba(255,255,255,.98)');bg2.addColorStop(1,'#ffffff');
      ctx.fillStyle=bg2;ctx.beginPath();ctx.ellipse(-len/2+r*.4,0,len/2,r*.52,0,0,6.29);ctx.fill();
      ctx.fillStyle='rgba(255,255,255,.96)';ctx.beginPath();
      ctx.ellipse(-len/2+r*.5,0,len/2.25,r*.2,0,0,6.29);ctx.fill();
      orb(r*.72,'#ffffff','#7df3ff');arcs(r*.9,'#c9a7ff',3);
      ctx.fillStyle='#fff3b0';star4(ctx,r*.15,0,r*.62,now/220);break;}
    case 'starjade':default:{
      orb(r*.92,art.c,art.c2);
      ctx.strokeStyle='rgba(255,215,94,.95)';ctx.lineWidth=Math.max(2.4,r*.15);
      ctx.beginPath();ctx.ellipse(0,0,r*1.16,r*.46,-.36,0,6.29);ctx.stroke();
      ctx.strokeStyle='rgba(125,243,255,.85)';ctx.lineWidth=Math.max(1.8,r*.11);
      ctx.beginPath();ctx.ellipse(0,0,r*1.16,r*.46,.52,0,6.29);ctx.stroke();
      ctx.fillStyle='#fff3b0';star4(ctx,0,0,r*.58,now/340);
      for(let i=0;i<3;i++){const a=now/300+i*2.09;
        ctx.fillStyle='#ffd75e';star4(ctx,Math.cos(a)*r*1.22,Math.sin(a)*r*.62,r*.3,a);}
      break;}
  }
  /* 高光点 */
  ctx.fillStyle='rgba(255,255,255,.92)';ctx.globalAlpha=.9;
  ctx.beginPath();ctx.arc(-r*.34,-r*.38,Math.max(1.8,r*.17),0,6.29);ctx.fill();
  ctx.restore();}
function drawSprite(id,x,y,size,opts){
  opts=opts||{};const img=sprite(id);
  ctx.save();ctx.translate(x,y);
  if(opts.rot)ctx.rotate(opts.rot);
  if(opts.alpha!=null)ctx.globalAlpha=opts.alpha;
  /* 脚底阴影 */
  ctx.fillStyle='rgba(0,0,0,.34)';ctx.beginPath();
  ctx.ellipse(0,0,size*.34,size*.085,0,0,6.29);ctx.fill();
  if(img){ctx.drawImage(img,-size/2,-size*.953,size,size);}
  else{ctx.fillStyle='rgba(125,243,255,.35)';ctx.beginPath();
    ctx.arc(0,-size*.45,size*.3,0,6.29);ctx.fill();}
  if(opts.flash>0){ctx.globalCompositeOperation='lighter';
    ctx.globalAlpha=Math.min(.75,opts.flash*5);
    if(img)ctx.drawImage(img,-size/2,-size*.953,size,size);}
  ctx.restore();}
function hpBar(x,y,w,ratio,c1,c2){
  ctx.fillStyle='rgba(0,0,0,.55)';ctx.beginPath();ctx.roundRect(x-w/2,y,w,6,3);ctx.fill();
  ctx.fillStyle=ratio>.5?c1:ratio>.25?'#ffb62e':'#ff5a4e';ctx.beginPath();
  ctx.roundRect(x-w/2+1,y+1,Math.max(0,(w-2)*clamp(ratio,0,1)),4,2);ctx.fill();}
function draw(now){
  ctx.setTransform(DPR,0,0,DPR,0,0);
  if(!S){ctx.fillStyle='#0a1038';ctx.fillRect(0,0,W,H);return;}
  /* 相机：震屏 trauma 平方衰减 + 融合缩放脉冲（结算/关弹窗后 trauma 已清零，不再残震） */
  const sh=S.trauma*S.trauma*15,sx=(Math.random()-.5)*sh,sy=(Math.random()-.5)*sh*.7;
  const zoom=1+S.zoomPunch;
  ctx.translate(W/2+sx,H/2+sy);ctx.scale(zoom,zoom);ctx.translate(-W/2,-H/2);
  const g=grid();
  drawScene(now,g);
  /* 悬停/融合预览高亮 */
  if(S.hover&&S.playing&&!S.over){const{x,y}=cellXY(S.hover.c,S.hover.row);
    const pv=S.tool?null:fusionPreview(S.hover.c,S.hover.row,S.sel);
    ctx.save();ctx.strokeStyle=S.tool?'#ff9d9d':pv&&pv.kind==='fusion'?'#ffd75e':'#7df3ff';
    ctx.lineWidth=3;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=14;
    ctx.beginPath();ctx.roundRect(g.gx+S.hover.c*g.cw+3,g.gy+S.hover.row*g.ch+3,g.cw-6,g.ch-6,10);ctx.stroke();
    if(pv&&pv.kind!=='plant'&&pv.cur){ctx.fillStyle='rgba(5,8,35,.78)';
      ctx.beginPath();ctx.roundRect(x-g.cw*.62,y-g.ch*1.32,g.cw*1.24,24,12);ctx.fill();
      ctx.fillStyle=pv.kind==='fusion'?'#ffd75e':'#cfe2ff';
      ctx.font='900 13px "PingFang SC",sans-serif';ctx.textAlign='center';
      ctx.fillText(pv.kind==='fusion'?('✦ '+derivePlant(pv.recipe).name):pv.cur.name,x,y-g.ch*1.32+16);}
    else if(pv&&pv.kind==='plant'){ctx.globalAlpha=.55;
      drawSprite(baseId('plant',S.sel),x,y,g.ch*1.12,{});ctx.globalAlpha=1;}
    ctx.restore();}
  /* 小推车 */
  for(let r=0;r<CONFIG.rows;r++){const m=S.mowers[r];if(m.state==='gone')continue;
    const mx=g.gx+m.x*g.cw,my=cellXY(0,r).y;
    ctx.save();ctx.translate(mx,my);
    ctx.fillStyle='rgba(0,0,0,.35)';ctx.beginPath();ctx.ellipse(0,2,g.cw*.3,6,0,0,6.29);ctx.fill();
    const mw=Math.min(g.cw*.52,g.ch*1.05);ctx.fillStyle='#e0483e';ctx.beginPath();ctx.roundRect(-mw/2,-g.ch*.42,mw,g.ch*.34,8);ctx.fill();
    ctx.fillStyle='#ffd75e';ctx.beginPath();ctx.roundRect(-mw/2,-g.ch*.42,mw,7,3);ctx.fill();
    ctx.fillStyle='#222';[-.32,.32].forEach(o=>{ctx.beginPath();ctx.arc(mw*o,-4,Math.min(7,g.ch*.14),0,6.29);ctx.fill();});
    ctx.font='900 '+Math.round(g.ch*.3)+'px sans-serif';ctx.textAlign='center';
    ctx.fillText('★',0,-g.ch*.14);ctx.restore();}
  /* 植物（按行排序保证遮挡） */
  const plist=Object.values(S.plants).sort((a,b)=>a.row-b.row);
  for(const p of plist){const{x,y}=cellXY(p.c,p.row);
    const sway=Math.sin(now/480+p.t)*.04,bob=Math.sin(now/380+p.t)*2.6;
    const born=Math.min(1,(now-p.born)/380),pop=1+Math.sin(born*Math.PI)*.22;
    let size=Math.min(g.ch*1.08,g.cw*1.55)*pop;
    if(p.mineState==='regrow')size*=.45+.3*(1-p.mineT/Math.max(1,p.stats.regrowTime));
    if(p.recoil>0)size*=1-p.recoil*.05;
    /* 阶位光环 */
    if(p.stats.tier>=2){ctx.save();ctx.translate(x,y-4);
      ctx.strokeStyle=p.stats.tier===3?'rgba(255,215,94,.9)':'rgba(125,243,255,.75)';
      ctx.lineWidth=2.5;ctx.shadowColor=ctx.strokeStyle;ctx.shadowBlur=12;
      ctx.beginPath();ctx.ellipse(0,0,size*.4,size*.13,0,0,6.29);ctx.stroke();
      if(p.stats.tier===3)for(let i=0;i<3;i++){const a=now/650+i*2.09;
        ctx.fillStyle='#ffd75e';ctx.beginPath();
        ctx.arc(Math.cos(a)*size*.42,Math.sin(a)*size*.13-6,3.2,0,6.29);ctx.fill();}
      ctx.restore();}
    drawSprite(p.id,x,y+bob*.4,size,{rot:sway,flash:p.flash,
      alpha:p.mineState==='regrow'?.75:1});
    if(p.mineState==='armed'){ctx.fillStyle=Math.sin(now/160)>0?'#ff5a4e':'#ffd75e';
      ctx.shadowColor='#ff5a4e';ctx.shadowBlur=12;ctx.beginPath();
      ctx.arc(x,y-size*.78,4.5,0,6.29);ctx.fill();ctx.shadowBlur=0;}
    if(p.hp<p.maxhp)hpBar(x,y+7,Math.min(64,g.cw*.72),p.hp/p.maxhp,'#7dffb0');}
  /* 僵尸 */
  const zlist=[...S.zombies].sort((a,b)=>a.row-b.row);
  for(const z of zlist){const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y;
    const walk=z.eating?Math.sin(now/90+z.t)*.05:Math.sin(now/210+z.t)*.055;
    const bob=z.eating?Math.abs(Math.sin(now/90+z.t))*3:Math.abs(Math.sin(now/210+z.t))*4;
    const size=Math.min(g.ch*1.14,g.cw*1.65)*z.scale*(z.stats.tier===3?1.1:z.stats.tier===2?1.04:1);
    if(z.boss){ctx.save();ctx.translate(zx,zy-4);
      ctx.strokeStyle='rgba(255,107,53,.9)';ctx.lineWidth=3;ctx.shadowColor='#ff6b35';ctx.shadowBlur=16;
      ctx.beginPath();ctx.ellipse(0,0,size*.42,size*.14,0,0,6.29);ctx.stroke();ctx.restore();}
    drawSprite(z.id,zx,zy-bob,size,{rot:walk,flash:z.flash});
    if(z.slowT>0){ctx.fillStyle='rgba(125,243,255,.28)';ctx.beginPath();
      ctx.ellipse(zx,zy-size*.45,size*.34,size*.42,0,0,6.29);ctx.fill();
      ctx.font='15px sans-serif';ctx.textAlign='center';ctx.fillText('❄️',zx+size*.3,zy-size*.78);}
    if(z.stunT>0){ctx.font='16px sans-serif';ctx.textAlign='center';
      ctx.fillText('💫',zx,zy-size*.98);}
    if(z.hp<z.maxhp||z.armor<z.maxArmor){
      const w=Math.min(70,g.cw*.78);
      if(z.maxArmor>0)hpBar(zx,zy+9,w,z.armor/z.maxArmor,'#c9d4e8');
      hpBar(zx,zy+(z.maxArmor>0?17:9),w,z.hp/z.maxhp,'#ff8a7a');}
    if(z.boss){ctx.fillStyle='#ffd75e';ctx.font='900 14px "PingFang SC",sans-serif';
      ctx.textAlign='center';ctx.shadowColor='#000';ctx.shadowBlur=6;
      ctx.fillText('👑 '+z.name,zx,zy-size*1.02);ctx.shadowBlur=0;}}
  /* 子弹（分阶分形绘制） */
  for(const b of S.bullets){const bx=g.gx+b.x*g.cw,by=cellXY(0,b.row).y-g.ch*.55;
    drawBullet(b,bx,by,now,g);}
  /* 电弧（粗细随阶位，白芯+紫辉双描边） */
  for(const b of S.bolts){const bt=b.tier||1,pts=[[b.x1,b.y1]],seg=5+bt*2;
    for(let i=1;i<seg;i++){const t=i/seg;
      pts.push([b.x1+(b.x2-b.x1)*t+(Math.random()-.5)*(14+bt*7),b.y1+(b.y2-b.y1)*t+(Math.random()-.5)*(14+bt*7)]);}
    pts.push([b.x2,b.y2]);
    ctx.save();ctx.globalAlpha=Math.max(0,1-b.t/b.life);ctx.lineJoin='round';ctx.lineCap='round';
    ctx.shadowColor='#c9a7ff';ctx.shadowBlur=10+bt*7;
    ctx.strokeStyle='rgba(160,110,255,.85)';ctx.lineWidth=2.2+bt*2.1;
    ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1+bt*.9;
    ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y));ctx.stroke();
    ctx.fillStyle='#e9dcff';star4(ctx,b.x2,b.y2,5+bt*3.4,now/200);
    ctx.restore();}
  /* 光环扩散 */
  for(const r of S.rings){const t=r.t/r.life,rad=r.r0+(r.r1-r.r0)*(1-Math.pow(1-t,2));
    ctx.save();ctx.globalAlpha=(1-t)*.9;ctx.strokeStyle=r.c;ctx.lineWidth=4*(1-t)+1;
    ctx.shadowColor=r.c;ctx.shadowBlur=16;ctx.beginPath();
    ctx.ellipse(r.x,r.y,rad,rad*.42,0,0,6.29);ctx.stroke();ctx.restore();}
  /* 阳光 */
  for(const s of S.suns){const pulse=1+Math.sin(now/220+s.x)*.12;
    ctx.save();ctx.translate(s.x,s.y);ctx.scale(pulse,pulse);
    ctx.shadowColor='#ffd75e';ctx.shadowBlur=24;
    const sg=ctx.createRadialGradient(0,0,2,0,0,24);
    sg.addColorStop(0,'#fff8d6');sg.addColorStop(.55,'#ffd75e');sg.addColorStop(1,'rgba(255,160,0,.15)');
    ctx.fillStyle=sg;ctx.beginPath();ctx.arc(0,0,23,0,6.29);ctx.fill();
    ctx.strokeStyle='#ffb62e';ctx.lineWidth=3;
    for(let i=0;i<8;i++){const a=now/600+i*.785;
      ctx.beginPath();ctx.moveTo(Math.cos(a)*16,Math.sin(a)*16);
      ctx.lineTo(Math.cos(a)*25,Math.sin(a)*25);ctx.stroke();}
    ctx.restore();}
  /* 粒子（星/火苗/冰片/电火花/圆点分形） */
  for(const p of S.parts){ctx.globalAlpha=Math.max(0,1-p.t/p.life);ctx.fillStyle=p.c;
    if(p.shape==='star')star4(ctx,p.x,p.y,p.s*1.7,p.rot||0);
    else if(p.shape==='flame'){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.atan2(p.vy,p.vx));
      ctx.beginPath();ctx.moveTo(p.s*1.5,0);ctx.quadraticCurveTo(0,p.s*.85,-p.s*1.6,0);
      ctx.quadraticCurveTo(0,-p.s*.85,p.s*1.5,0);ctx.closePath();ctx.fill();ctx.restore();}
    else if(p.shape==='shard'){ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.rot||0);
      ctx.beginPath();ctx.moveTo(p.s*1.5,0);ctx.lineTo(-p.s,-p.s*.62);ctx.lineTo(-p.s*.55,p.s*.72);
      ctx.closePath();ctx.fill();ctx.restore();}
    else if(p.shape==='spark'){ctx.save();ctx.strokeStyle=p.c;ctx.lineWidth=Math.max(1.2,p.s*.34);
      ctx.lineCap='round';ctx.beginPath();
      ctx.moveTo(p.x-p.vx*.022,p.y-p.vy*.022);ctx.lineTo(p.x,p.y);ctx.stroke();ctx.restore();}
    else{ctx.beginPath();ctx.arc(p.x,p.y,p.s,0,6.29);ctx.fill();}}
  ctx.globalAlpha=1;
  /* 浮字 */
  ctx.textAlign='center';
  for(const f of S.floats){ctx.globalAlpha=clamp(1.4-f.t0,0,1);
    ctx.font='900 '+(f.big?22:15)+'px "PingFang SC",sans-serif';
    ctx.shadowColor='rgba(0,0,0,.8)';ctx.shadowBlur=6;ctx.fillStyle=f.c;
    ctx.fillText(f.t,f.x,f.y);}
  ctx.globalAlpha=1;ctx.shadowBlur=0;
  /* 暗角 */
  const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*.42,W/2,H/2,Math.max(W,H)*.78);
  vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(2,3,18,.5)');
  ctx.fillStyle=vg;ctx.fillRect(-24,-24,W+48,H+48);
}

/* ================= 主循环 ================= */
let lastT=performance.now(),hudT=0;
function loop(now){requestAnimationFrame(loop);
  let dt=Math.min(.05,(now-lastT)/1000);lastT=now;
  if(S){
    if(S.hitstop>0){S.hitstop-=dt;dt*=.06;}
    if(S.trauma>0)S.trauma=Math.max(0,S.trauma-dt*1.7);
    if(S.zoomPunch>0)S.zoomPunch=Math.max(0,S.zoomPunch-dt*.09);
    if(S.playing&&!paused&&!quizOpen){
      const steps=speedMul;for(let i=0;i<steps;i++)update(dt);}
    hudT+=dt;if(hudT>.25){hudT=0;if(S.playing)updHUD();}
  }
  if(window.__FD_BATTLE_ACTIVE__)draw(now);}
requestAnimationFrame(loop);

/* ================= 控制按钮 ================= */
function togglePause(){if(!S||!S.playing||S.over||quizOpen)return;
  paused=!paused;$('pauseM').classList.toggle('on',paused);
  $('pauseBtn').textContent=paused?'▶️':'⏸️';}
$('pauseBtn').onclick=()=>{audio();togglePause();};
$('resumeBtn').onclick=togglePause;
$('restartBtn').onclick=()=>{paused=false;$('pauseM').classList.remove('on');startBattle({level:S.level});};
$('speedBtn').onclick=e=>{audio();speedMul=speedMul===1?2:1;
  e.currentTarget.textContent='⏩×'+speedMul;e.currentTarget.classList.toggle('on',speedMul===2);};
$('battleSoundBtn').onclick=e=>{audio();soundOn=!soundOn;e.currentTarget.textContent=soundOn?'🔊':'🔇';};
$('againBtn').onclick=()=>{$('endM').classList.remove('on');startBattle({level:S.level});};
$('startBtn').onclick=()=>{audio();$('startM').classList.remove('on');startBattle({level:window.__FD_BATTLE_LEVEL__||1});};

/* ================= 对外接口 ================= */
function startBattle(opts){
  opts=opts||{};
  if(opts.questionProvider)questionProvider=opts.questionProvider;
  if(opts.onEnd)onEndCb=opts.onEnd;
  if(opts.seed!=null)setSeed(opts.seed);
  S=newState(opts.level||1);paused=false;quizOpen=false;speedMul=1;
  $('speedBtn').textContent='⏩×1';$('pauseBtn').textContent='⏸️';
  $('endM').classList.remove('on');$('pauseM').classList.remove('on');$('quizM').classList.remove('on');
  if(opts.autoStart===false){S.playing=false;$('startM').classList.add('on');}
  else{$('startM').classList.remove('on');S.playing=true;S.restT=CONFIG.waveRestSec;
    banner('🌱 种下植物，僵尸马上就来！',1700);}
  hint('点下方植物卡，再点草坪格子种下 · 把植物种到已有植物上可以<b>融合</b>');
  updHUD();
  return S;}
function snapshot(){if(!S)return null;
  return{sun:Math.floor(S.sun),wave:S.wave,playing:S.playing,over:S.over,win:S.win,
    kills:S.kills,totalZombies:S.totalZombies,plants:Object.keys(S.plants).length,
    zombies:S.zombies.length,spawnLeft:S.spawnQueue.length,time:Math.round(S.time),
    mowersLeft:S.mowers.filter(m=>m.state==='ready').length,
    quiz:{...S.quiz},fusions:[...S.fusions],quizCD:Math.max(0,S.quizCD)};}
window.FusionBattle={
  CONFIG,RECIPES,derivePlant,deriveZombie,lookup,
  start:startBattle,
  setQuestionProvider(fn){if(typeof fn==='function')questionProvider=fn;},
  setOnEnd(fn){onEndCb=fn;},
  state:snapshot,
  stop(){if(S){S.playing=false;}paused=false;quizOpen=false;['endM','pauseM','quizM','startM'].forEach(id=>{const e=$(id);if(e)e.classList.remove('on');});},
  setSound(on){soundOn=!!on;const b=$('battleSoundBtn');if(b)b.textContent=soundOn?'🔊':'🔇';},
  /* 调试/验收接口（无头测试与拼装联调用，正式游玩不依赖） */
  debug:{
    giveSun(n){S.sun+=n;updHUD();},
    plantAt(c,row,key){return plantAt(c,row,key,{free:true,quiet:true});},
    spawnZombie(recipe,row,x){return spawnZombie(recipe,row,{x});},
    setSeed,
    step(seconds){const dt=1/30;let t=0;
      while(t<seconds&&S.playing&&!S.over){update(dt);t+=dt;}
      return snapshot();},
    clearField(){S.zombies=[];S.spawnQueue=[];},
    bullets(){return S.bullets.map(b=>({kind:b.kind,tier:b.tier,row:b.row,x:+b.x.toFixed(2)}));},
    spawnBullet(recipe,row,x){const bs=bulletStyle(recipe,recipe.length);
      S.bullets.push({row,x:x==null?3:x,dmg:1,t:.3,trailT:0,seed:Math.random()*6.28,
        kind:bs.kind,tier:bs.tier,recipe:[...recipe],c:bs.art.c});return bs.kind;},
    discoveredCount(){return discovered.size;}
  }
};
/* develop-web-game 测试钩子：文本状态 + 确定性步进（正式游玩不依赖） */
window.render_game_to_text=function(){
  return JSON.stringify({game:'fusion-defense-battle',active:!!window.__FD_BATTLE_ACTIVE__,
    coords:'grid col 0-7 left->right, row 0-4 top->bottom',
    state:snapshot(),sel:S?S.sel:null,tool:S?S.tool:null,
    bullets:S?S.bullets.map(b=>({kind:b.kind,tier:b.tier,row:b.row,x:+b.x.toFixed(2)})):[],
    shovelDocked:!!($('shovelBtn')&&$('fdToolDock')&&$('shovelBtn').parentElement===$('fdToolDock'))});};
window.advanceTime=function(ms){const steps=Math.max(1,Math.round(ms/(1000/60)));
  for(let i=0;i<steps;i++)if(S&&S.playing&&!S.over)update(1/60);
  if(window.__FD_BATTLE_ACTIVE__)draw(performance.now());
  return window.render_game_to_text();};
/* 初始状态（开始弹窗后） */
S=newState(1);updHUD();
})();

}catch(e){window.__FD_BATTLE_ERROR__=String(e&&e.message||e);console.error('battle load error',e);}
