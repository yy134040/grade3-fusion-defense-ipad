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
  buildSeeds();}
function buildSeeds(){const bar=$('seedbar');if(!S)return;
  if(bar.childElementCount!==PLANT_KEYS.length+1){
    bar.innerHTML='';
    for(const k of PLANT_KEYS){const id=baseId('plant',k),rec=BY_ID[id];
      const d=document.createElement('div');d.className='seed';d.dataset.key=k;
      d.innerHTML='<img alt=""><div class="nm">'+(rec?rec.name:k)+'</div><div class="cost">☀️'+CONFIG.plantBase[k].cost+'</div><div class="cd"></div>';
      d.querySelector('img').src=SPRITES[id]||'';
      d.onclick=()=>{audio();S.sel=k;S.tool=null;
        hint('已选 <b>'+(rec?rec.name:k)+'</b>（'+CONFIG.plantBase[k].desc+'）· 点空格种下，点已有植物融合进化');
        updHUD();};
      bar.appendChild(d);}
    const sh=document.createElement('div');sh.className='seed tool';sh.id='shovelBtn';
    sh.innerHTML='🪏<div class="nm">铲子</div>';
    sh.onclick=()=>{audio();S.tool=S.tool==='shovel'?null:'shovel';hint(S.tool?'铲子模式：点一棵植物把它铲掉':'点下方植物卡，再点草坪格子种下');updHUD();};
    bar.appendChild(sh);}
  [...bar.children].forEach(d=>{
    if(d.id==='shovelBtn'){d.classList.toggle('sel',S.tool==='shovel');return;}
    const k=d.dataset.key,cd=S.cooldowns[k]||0;
    d.classList.toggle('sel',S.sel===k&&!S.tool);
    d.classList.toggle('poor',S.sun<CONFIG.plantBase[k].cost);
    d.querySelector('.cd').style.height=cd>0?Math.min(100,cd/CONFIG.plantBase[k].cooldown*100)+'%':'0%';});}
let bannerTimer=null;
function banner(t,ms){const b=$('banner');b.textContent=t;b.classList.add('on');
  clearTimeout(bannerTimer);bannerTimer=setTimeout(()=>b.classList.remove('on'),ms||1600);}

/* ================= 特效小工具 ================= */
function burst(x,y,n,colors,spd,life,size){if(!S)return;spd=spd||160;life=life||.6;size=size||4;
  for(let i=0;i<n&&S.parts.length<520;i++){const a=Math.random()*6.283,v=spd*(.25+Math.random());
    S.parts.push({x,y,vx:Math.cos(a)*v,vy:Math.sin(a)*v-40,t:0,life:life*(.5+Math.random()*.8),
      c:colors[(Math.random()*colors.length)|0],s:size*(.5+Math.random())});}}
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
function explodeAt(c,row,radius,dmg,kind){
  const g=grid(),cx=g.gx+(c+.5)*g.cw,cy=cellXY(c,row).y-g.ch*.35;
  burst(cx,cy,kind==='mine'?55:40,['#ffb62e','#ff6b35','#ffd75e','#5a4632'],300,.85,5);
  ring(cx,cy,8,g.cw*radius*1.15,'#ffb62e',.5);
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
        const kind=p.recipe.includes('corn')?'corn':p.recipe.includes('ice')?'ice':p.recipe.includes('fire')?'fire':'pea';
        S.bullets.push({row:p.row,x:p.c+.82,dmg:st.dmg,
          slowFactor:st.slowFactor,slowDur:st.slowDur,burnDps:st.burnDps,burnDur:st.burnDur,
          splashRadius:st.splashRadius,splashRatio:st.splashRatio,knockback:st.knockback,kind,
          c:{pea:'#9dff8a',ice:'#7df3ff',fire:'#ffb62e',corn:'#ffd75e'}[kind]});
        sfx(kind==='corn'?'corn':'shoot');}}
    if(st.novaDmg){p.novaCool-=dt;
      const near=S.zombies.some(z=>Math.hypot(z.x-(p.c+.5),(z.row-p.row)*1.15)<=st.novaRadius+.25);
      if(near&&p.novaCool<=0){p.novaCool=st.novaInterval;explodeAt(p.c,p.row,st.novaRadius,st.novaDmg,'nova');}}
    if(st.blastDmg){
      if(p.mineState==='arming'){p.mineT-=dt;if(p.mineT<=0)p.mineState='armed';}
      else if(p.mineState==='regrow'){p.mineT-=dt;if(p.mineT<=0){p.mineState='arming';p.mineT=st.armTime;}}
      else if(p.mineState==='armed'){
        const near=S.zombies.some(z=>z.row===p.row&&Math.abs(z.x-(p.c+.5))<=st.blastRadius*.62);
        if(near){explodeAt(p.c,p.row,st.blastRadius,st.blastDmg,'mine');
          p.mineState='regrow';p.mineT=st.regrowTime;}}}
    if(st.zapDmg){p.zapCool-=dt;
      if(p.zapCool<=0){
        const cands=S.zombies.filter(z=>z.row===p.row&&z.x>p.c&&z.x-p.c<=st.zapRange)
          .sort((a,b)=>(b.armor-a.armor)||(a.x-b.x));
        if(cands.length){p.zapCool=st.zapInterval;const z=cands[0];
          const zx=g.gx+z.x*g.cw,zy=cellXY(0,z.row).y-g.ch*.5;
          S.bolts.push({x1:x,y1:y-g.ch*.85,x2:zx,y2:zy,t:0,life:.16});
          if(z.armor>0&&z.stats.metal){const strip=Math.min(z.armor,st.armorStrip);z.armor-=strip;
            floatText(zx,zy-30,'🧲 吸走铁甲 -'+Math.round(strip),'#c9a7ff');}
          z.stunT=Math.max(z.stunT,st.stunDur*(1-(z.stats.slowResist||0)));
          burst(zx,zy,12,['#c9a7ff','#7df3ff','#ffffff'],150,.4,3.5);
          sfx('zap');damageZombie(z,st.zapDmg,{});}
        else p.zapCool=.35;}}}
  /* 子弹 */
  for(let i=S.bullets.length-1;i>=0;i--){const b=S.bullets[i];b.x+=CONFIG.bulletSpeed*dt;
    if(b.x>CONFIG.cols+1.3){S.bullets.splice(i,1);continue;}
    const z=S.zombies.filter(z=>z.row===b.row&&Math.abs(z.x-b.x)<.34&&z.x>b.x-.4)
      .sort((a,c)=>a.x-c.x)[0];
    if(z){S.bullets.splice(i,1);
      const bx=g.gx+b.x*g.cw,by=cellXY(0,b.row).y-g.ch*.52;
      burst(bx,by,b.kind==='corn'?18:9,[b.c,'#ffffff'],b.kind==='corn'?210:150,.45,b.kind==='corn'?5:3.5);
      sfx(b.kind==='corn'?'splat':'hit');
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
  for(let i=S.parts.length-1;i>=0;i--){const p=S.parts[i];p.t+=dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=250*dt;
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
  /* 夜空 */
  const sky=ctx.createLinearGradient(0,0,0,H);
  sky.addColorStop(0,'#141d5e');sky.addColorStop(.55,'#1d2a7a');sky.addColorStop(1,'#0a3d3a');
  ctx.fillStyle=sky;ctx.fillRect(-24,-24,W+48,H+48);
  for(const s of starField){ctx.globalAlpha=.4+.6*Math.abs(Math.sin(now/900+s.p));
    ctx.fillStyle='#dfe9ff';ctx.beginPath();ctx.arc(s.x*W,s.y*H,s.s,0,6.29);ctx.fill();}
  ctx.globalAlpha=1;
  for(let i=0;i<3;i++){ctx.beginPath();
    for(let x=0;x<=W;x+=24){const y=H*(.08+i*.06)+Math.sin(x/210+now/1600+i*2)*15;
      x===0?ctx.moveTo(x,y):ctx.lineTo(x,y);}
    ctx.strokeStyle=['rgba(125,243,255,.20)','rgba(201,167,255,.16)','rgba(125,255,176,.13)'][i];
    ctx.lineWidth=13-i*3;ctx.stroke();}
  const mg=ctx.createRadialGradient(W*.9,H*.12,8,W*.9,H*.12,95);
  mg.addColorStop(0,'rgba(255,246,200,.95)');mg.addColorStop(.28,'rgba(255,233,168,.55)');mg.addColorStop(1,'rgba(255,233,168,0)');
  ctx.fillStyle=mg;ctx.beginPath();ctx.arc(W*.9,H*.12,95,0,6.29);ctx.fill();
  ctx.fillStyle='#fff3c4';ctx.beginPath();ctx.arc(W*.9,H*.12,25,0,6.29);ctx.fill();
  ctx.fillStyle='rgba(20,28,80,.9)';ctx.beginPath();
  ctx.moveTo(0,H*.2);
  for(let x=0;x<=W;x+=60)ctx.lineTo(x,H*.2-Math.abs(Math.sin(x/130+1))*H*.075);
  ctx.lineTo(W,H*.22);ctx.lineTo(0,H*.22);ctx.closePath();ctx.fill();
  const g=grid();
  /* 草坪 */
  ctx.save();ctx.shadowColor='rgba(60,255,170,.35)';ctx.shadowBlur=26;
  ctx.fillStyle='#0d4d33';ctx.beginPath();ctx.roundRect(g.gx-6,g.gy-6,g.gw+12,g.gh+12,18);ctx.fill();ctx.restore();
  for(let r=0;r<CONFIG.rows;r++)for(let c=0;c<CONFIG.cols;c++){
    const x=g.gx+c*g.cw,y=g.gy+r*g.ch,alt=(r+c)%2===0;
    const lg=ctx.createLinearGradient(x,y,x,y+g.ch);
    lg.addColorStop(0,alt?'#2e9e5b':'#278a4e');lg.addColorStop(1,alt?'#1c6b3c':'#175c33');
    ctx.fillStyle=lg;ctx.beginPath();ctx.roundRect(x+1.5,y+1.5,g.cw-3,g.ch-3,9);ctx.fill();
    ctx.strokeStyle='rgba(180,255,205,.16)';ctx.lineWidth=1;ctx.stroke();}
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
  /* 左侧星晶基地 + 右侧星门 */
  ctx.save();ctx.strokeStyle='rgba(125,243,255,.85)';ctx.lineWidth=3;
  ctx.shadowColor='#7df3ff';ctx.shadowBlur=14;ctx.setLineDash([10,7]);
  ctx.beginPath();ctx.moveTo(g.gx-9,g.gy-4);ctx.lineTo(g.gx-9,g.gy+g.gh+4);ctx.stroke();ctx.restore();
  const portalX=g.gx+g.gw+g.cw*.42;
  ctx.save();ctx.translate(portalX,g.gy+g.gh/2);
  for(let i=0;i<3;i++){ctx.beginPath();
    ctx.ellipse(0,0,g.cw*(.34-i*.07),g.gh*(.46-i*.05),0,now/700+i*2.1,now/700+i*2.1+4.4);
    ctx.strokeStyle=['rgba(201,167,255,.75)','rgba(125,243,255,.6)','rgba(255,107,53,.5)'][i];
    ctx.lineWidth=5-i;ctx.shadowColor='#c9a7ff';ctx.shadowBlur=16;ctx.stroke();}
  ctx.restore();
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
  /* 子弹 */
  for(const b of S.bullets){const bx=g.gx+b.x*g.cw,by=cellXY(0,b.row).y-g.ch*.55;
    ctx.save();ctx.shadowColor=b.c;ctx.shadowBlur=16;ctx.fillStyle=b.c;
    const r=b.kind==='corn'?9:b.kind==='fire'?7.5:6.5;
    ctx.beginPath();ctx.arc(bx,by,r,0,6.29);ctx.fill();
    ctx.globalAlpha=.45;ctx.beginPath();ctx.ellipse(bx-r*1.7,by,r*1.8,r*.55,0,0,6.29);ctx.fill();
    ctx.fillStyle='#fff';ctx.globalAlpha=.9;ctx.beginPath();ctx.arc(bx-r*.3,by-r*.3,r*.38,0,6.29);ctx.fill();
    ctx.restore();}
  /* 电弧 */
  for(const b of S.bolts){ctx.save();ctx.strokeStyle='#c9a7ff';ctx.lineWidth=3;
    ctx.shadowColor='#c9a7ff';ctx.shadowBlur=14;ctx.globalAlpha=1-b.t/b.life;
    ctx.beginPath();ctx.moveTo(b.x1,b.y1);
    const seg=6;for(let i=1;i<seg;i++){const t=i/seg;
      ctx.lineTo(b.x1+(b.x2-b.x1)*t+(Math.random()-.5)*22,b.y1+(b.y2-b.y1)*t+(Math.random()-.5)*22);}
    ctx.lineTo(b.x2,b.y2);ctx.stroke();ctx.restore();}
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
  /* 粒子 */
  for(const p of S.parts){ctx.globalAlpha=1-p.t/p.life;ctx.fillStyle=p.c;
    ctx.beginPath();ctx.arc(p.x,p.y,p.s,0,6.29);ctx.fill();}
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
    discoveredCount(){return discovered.size;}
  }
};
/* 初始状态（开始弹窗后） */
S=newState(1);updHUD();
})();

}catch(e){window.__FD_BATTLE_ERROR__=String(e&&e.message||e);console.error('battle load error',e);}
