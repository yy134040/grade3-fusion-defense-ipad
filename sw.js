'use strict';
/* 融合防线 Service Worker（相对路径，兼容 GitHub Pages 子路径 /grade3-fusion-defense-ipad/）
   策略：cache-first（图片等静态资源直接用缓存；HTML/JS 用缓存秒开+后台更新，下次打开即新版）。
   更新：发新版时改 CACHE_VERSION（并同步 index.html 里 ?v=），activate 时清掉旧缓存。 */
const CACHE_VERSION='20261228-4';
const CACHE='fusion-defense-'+CACHE_VERSION;
const CORE=["./", "./index.html", "./manifest.webmanifest", "./icon-192.svg", "./icon-512.svg", "./apple-touch-icon.svg", "./data.js?v=20261228-4", "./battle.js?v=20261228-4", "./glue.js?v=20261228-4"];
const ASSETS=["assets/plant1-corn.svg", "assets/plant1-fire.svg", "assets/plant1-ice.svg", "assets/plant1-magnet.svg", "assets/plant1-mine.svg", "assets/plant1-nut.svg", "assets/plant1-pea.svg", "assets/plant1-sun.svg", "assets/plant2-fire-corn.svg", "assets/plant2-fire-magnet.svg", "assets/plant2-fire-mine.svg", "assets/plant2-ice-corn.svg", "assets/plant2-ice-fire.svg", "assets/plant2-ice-magnet.svg", "assets/plant2-ice-mine.svg", "assets/plant2-ice-nut.svg", "assets/plant2-magnet-corn.svg", "assets/plant2-mine-corn.svg", "assets/plant2-mine-magnet.svg", "assets/plant2-nut-corn.svg", "assets/plant2-nut-fire.svg", "assets/plant2-nut-magnet.svg", "assets/plant2-nut-mine.svg", "assets/plant2-pea-corn.svg", "assets/plant2-pea-fire.svg", "assets/plant2-pea-ice.svg", "assets/plant2-pea-magnet.svg", "assets/plant2-pea-mine.svg", "assets/plant2-pea-nut.svg", "assets/plant2-sun-corn.svg", "assets/plant2-sun-fire.svg", "assets/plant2-sun-ice.svg", "assets/plant2-sun-magnet.svg", "assets/plant2-sun-mine.svg", "assets/plant2-sun-nut.svg", "assets/plant2-sun-pea.svg", "assets/plant3-fire-magnet-corn.svg", "assets/plant3-fire-mine-corn.svg", "assets/plant3-fire-mine-magnet.svg", "assets/plant3-ice-fire-corn.svg", "assets/plant3-ice-fire-magnet.svg", "assets/plant3-ice-fire-mine.svg", "assets/plant3-ice-magnet-corn.svg", "assets/plant3-ice-mine-corn.svg", "assets/plant3-ice-mine-magnet.svg", "assets/plant3-ice-nut-corn.svg", "assets/plant3-ice-nut-fire.svg", "assets/plant3-ice-nut-magnet.svg", "assets/plant3-ice-nut-mine.svg", "assets/plant3-mine-magnet-corn.svg", "assets/plant3-nut-fire-corn.svg", "assets/plant3-nut-fire-magnet.svg", "assets/plant3-nut-fire-mine.svg", "assets/plant3-nut-magnet-corn.svg", "assets/plant3-nut-mine-corn.svg", "assets/plant3-nut-mine-magnet.svg", "assets/plant3-pea-fire-corn.svg", "assets/plant3-pea-fire-magnet.svg", "assets/plant3-pea-fire-mine.svg", "assets/plant3-pea-ice-corn.svg", "assets/plant3-pea-ice-fire.svg", "assets/plant3-pea-ice-magnet.svg", "assets/plant3-pea-ice-mine.svg", "assets/plant3-pea-ice-nut.svg", "assets/plant3-pea-magnet-corn.svg", "assets/plant3-pea-mine-corn.svg", "assets/plant3-pea-mine-magnet.svg", "assets/plant3-pea-nut-corn.svg", "assets/plant3-pea-nut-fire.svg", "assets/plant3-pea-nut-magnet.svg", "assets/plant3-pea-nut-mine.svg", "assets/plant3-sun-fire-corn.svg", "assets/plant3-sun-fire-magnet.svg", "assets/plant3-sun-fire-mine.svg", "assets/plant3-sun-ice-corn.svg", "assets/plant3-sun-ice-fire.svg", "assets/plant3-sun-ice-magnet.svg", "assets/plant3-sun-ice-mine.svg", "assets/plant3-sun-ice-nut.svg", "assets/plant3-sun-magnet-corn.svg", "assets/plant3-sun-mine-corn.svg", "assets/plant3-sun-mine-magnet.svg", "assets/plant3-sun-nut-corn.svg", "assets/plant3-sun-nut-fire.svg", "assets/plant3-sun-nut-magnet.svg", "assets/plant3-sun-nut-mine.svg", "assets/plant3-sun-pea-corn.svg", "assets/plant3-sun-pea-fire.svg", "assets/plant3-sun-pea-ice.svg", "assets/plant3-sun-pea-magnet.svg", "assets/plant3-sun-pea-mine.svg", "assets/plant3-sun-pea-nut.svg", "assets/ui-1.svg", "assets/ui-10.svg", "assets/ui-2.svg", "assets/ui-3.svg", "assets/ui-4.svg", "assets/ui-5.svg", "assets/ui-6.svg", "assets/ui-7.svg", "assets/ui-8.svg", "assets/ui-9.svg", "assets/zombie1-alchemist.svg", "assets/zombie1-bucket.svg", "assets/zombie1-cone.svg", "assets/zombie1-knight.svg", "assets/zombie1-mech.svg", "assets/zombie1-normal.svg", "assets/zombie1-runner.svg", "assets/zombie1-tank.svg", "assets/zombie2-alchemist-mech.svg", "assets/zombie2-bucket-alchemist.svg", "assets/zombie2-bucket-knight.svg", "assets/zombie2-bucket-mech.svg", "assets/zombie2-bucket-runner.svg", "assets/zombie2-bucket-tank.svg", "assets/zombie2-cone-alchemist.svg", "assets/zombie2-cone-bucket.svg", "assets/zombie2-cone-knight.svg", "assets/zombie2-cone-mech.svg", "assets/zombie2-cone-runner.svg", "assets/zombie2-cone-tank.svg", "assets/zombie2-knight-alchemist.svg", "assets/zombie2-knight-mech.svg", "assets/zombie2-normal-alchemist.svg", "assets/zombie2-normal-bucket.svg", "assets/zombie2-normal-cone.svg", "assets/zombie2-normal-knight.svg", "assets/zombie2-normal-mech.svg", "assets/zombie2-normal-runner.svg", "assets/zombie2-normal-tank.svg", "assets/zombie2-runner-alchemist.svg", "assets/zombie2-runner-knight.svg", "assets/zombie2-runner-mech.svg", "assets/zombie2-runner-tank.svg", "assets/zombie2-tank-alchemist.svg", "assets/zombie2-tank-knight.svg", "assets/zombie2-tank-mech.svg", "assets/zombie3-bucket-alchemist-mech.svg", "assets/zombie3-bucket-knight-alchemist.svg", "assets/zombie3-bucket-knight-mech.svg", "assets/zombie3-bucket-runner-alchemist.svg", "assets/zombie3-bucket-runner-knight.svg", "assets/zombie3-bucket-runner-mech.svg", "assets/zombie3-bucket-runner-tank.svg", "assets/zombie3-bucket-tank-alchemist.svg", "assets/zombie3-bucket-tank-knight.svg", "assets/zombie3-bucket-tank-mech.svg", "assets/zombie3-cone-alchemist-mech.svg", "assets/zombie3-cone-bucket-alchemist.svg", "assets/zombie3-cone-bucket-knight.svg", "assets/zombie3-cone-bucket-mech.svg", "assets/zombie3-cone-bucket-runner.svg", "assets/zombie3-cone-bucket-tank.svg", "assets/zombie3-cone-knight-alchemist.svg", "assets/zombie3-cone-knight-mech.svg", "assets/zombie3-cone-runner-alchemist.svg", "assets/zombie3-cone-runner-knight.svg", "assets/zombie3-cone-runner-mech.svg", "assets/zombie3-cone-runner-tank.svg", "assets/zombie3-cone-tank-alchemist.svg", "assets/zombie3-cone-tank-knight.svg", "assets/zombie3-cone-tank-mech.svg", "assets/zombie3-knight-alchemist-mech.svg", "assets/zombie3-normal-alchemist-mech.svg", "assets/zombie3-normal-bucket-alchemist.svg", "assets/zombie3-normal-bucket-knight.svg", "assets/zombie3-normal-bucket-mech.svg", "assets/zombie3-normal-bucket-runner.svg", "assets/zombie3-normal-bucket-tank.svg", "assets/zombie3-normal-cone-alchemist.svg", "assets/zombie3-normal-cone-bucket.svg", "assets/zombie3-normal-cone-knight.svg", "assets/zombie3-normal-cone-mech.svg", "assets/zombie3-normal-cone-runner.svg", "assets/zombie3-normal-cone-tank.svg", "assets/zombie3-normal-knight-alchemist.svg", "assets/zombie3-normal-knight-mech.svg", "assets/zombie3-normal-runner-alchemist.svg", "assets/zombie3-normal-runner-knight.svg", "assets/zombie3-normal-runner-mech.svg", "assets/zombie3-normal-runner-tank.svg", "assets/zombie3-normal-tank-alchemist.svg", "assets/zombie3-normal-tank-knight.svg", "assets/zombie3-normal-tank-mech.svg", "assets/zombie3-runner-alchemist-mech.svg", "assets/zombie3-runner-knight-alchemist.svg", "assets/zombie3-runner-knight-mech.svg", "assets/zombie3-runner-tank-alchemist.svg", "assets/zombie3-runner-tank-knight.svg", "assets/zombie3-runner-tank-mech.svg", "assets/zombie3-tank-alchemist-mech.svg", "assets/zombie3-tank-knight-alchemist.svg", "assets/zombie3-tank-knight-mech.svg"];
self.addEventListener('install',e=>{
  e.waitUntil((async()=>{
    const c=await caches.open(CACHE);
    await c.addAll(CORE);
    /* 184 张卡图+UI 图逐个缓存，单张失败不拖垮整体安装 */
    await Promise.allSettled(ASSETS.map(u=>c.add(u)));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',e=>{
  e.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',e=>{
  const req=e.request;
  if(req.method!=='GET')return;
  const url=new URL(req.url);
  if(url.origin!==self.location.origin)return;
  e.respondWith((async()=>{
    const c=await caches.open(CACHE);
    const hit=await c.match(req,{ignoreSearch:true});
    const network=fetch(req).then(res=>{
      if(res&&res.ok)c.put(req,res.clone()).catch(()=>{});
      return res;
    }).catch(()=>null);
    if(hit){
      /* HTML/JS/CSS：缓存秒开，后台拉新版写回缓存（下次打开生效，不打断对局）；
         图片等：纯 cache-first，缺失才走网络补缓存 */
      if(req.mode==='navigate'||/\.(?:html|js|css|webmanifest)$/.test(url.pathname))
        e.waitUntil(network.catch(()=>{}));
      return hit;
    }
    const res=await network;
    if(res)return res;
    if(req.mode==='navigate'){
      const home=await c.match('./index.html',{ignoreSearch:true});
      if(home)return home;
    }
    return new Response('离线且未缓存',{status:504,statusText:'Offline'});
  })());
});
