"use strict";
(() => {
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const sky=$('#sky'), play=$('#play'), cover=$('#home'), choices=$$('.answer'), eq=$('#equation'), guide=$('#guide');
  const panel=$('#overlay'),hint=$('#hint'),combo=$('#combo'),world=$('#world'),runway=$('#runway');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const label={add:'加法',sub:'減法',mix:'混合'}, dataKey='meowFlight.best.1';
  const icon=name=>'<svg aria-hidden="true"><use href="#'+name+'"/></svg>';
  const fx=$('#fx'),pen=fx.getContext('2d'), particles=[];
  let game=null, live=null, modal='', backFocus, last=0, time=0, raf=0, stage=null;
  let flight=null, coords=[],base,box, pixelRatio, frame=0, lockUntil=0;
  const prefs={add:{},sub:{},mix:{}};
  try{const store=JSON.parse(localStorage.getItem(dataKey));for(const mode of Object.keys(label)){
    for(const key of ['best','combo','total'])prefs[mode][key]=Math.max(0,Number(store?.[mode]?.[key])||0)
  }}catch{}
  function actions(head,body,buttons,art,kind){
    Band.music(false);modal=kind;backFocus=document.activeElement;
    $('#medal').innerHTML=art; $('#heading').textContent=head; $('#body').innerHTML=body;
    $('#buttons').replaceChildren();
    for(const [name,fn,style] of buttons){
      const btn=document.createElement('button');
      btn.textContent=name;btn.className=style||'action main';
      btn.onclick=()=>{Band.unlock();close();fn()};
      $('#buttons').append(btn);
    }
    $('#dismiss').hidden=kind==='end';
    panel.hidden=false;$('.area').inert=true;$('.panel').scrollTop=0;
    $('#buttons button').focus({preventScroll:true});
    request();
  }
  function close(){
    panel.hidden=true;$('.area').inert=false;modal='';
    if(backFocus && !backFocus.disabled)backFocus.focus({preventScroll:true});
    backFocus=null;last=0;
  }
  function resume(){
    Band.unlock();if(modal)close();Band.sound('tap');if(game)Band.music(true);request();
  }
  $('#dismiss').onclick=resume;
  function pause(){
    if(!game||modal)return;
    actions('暫停飛行',label[game.mode]+(game.review?'複習':'任務')+'　'+(game.i+1)+' / '+game.deck.length,
      [['繼續飛行',resume],['重新開始',()=>start(game.mode,game.review?game.deck:null),'action'],['回主畫面',home,'plain']],
      '<img src="flight/pilot.webp?v=1" alt="">','pause');
  }
  $('#break').onclick=pause;
  $('#records').onclick=()=>{
    let rows='';
    for(const mode of Object.keys(label)){
      const r=prefs[mode];
      rows+='<div class="row"><strong>'+label[mode]+'</strong><span>'+(r.total?'最高 '+r.best+' 星　連對 '+r.combo+' 題':'還沒飛過')+'</span></div>';
    }
    actions('飛行紀錄',rows+'<p>每局 10 題，第一次就答對得 1 星。<br>紀錄保存在這台裝置。</p>',[['知道了',resume]],icon('trophy'),'best');
  };
  $('#rules').onclick=()=>actions('怎麼玩',
    '<p>算一算，點選寫著答案的熱氣球。<br>也能按鍵盤 1、2、3 選左、中、右。</p><p>第一次就答對，得到一顆星。<br>每連對 <b>3 題</b>，飛機就會彩虹加速！</p><p>卡住了就點燈泡，慢慢想也沒關係。<br>飛完 10 題，可以再練錯題。</p>',
    [['準備好了',resume]],icon('bulb'),'help');
  function soundIcon(){
    const off=Band.muted();
    $('#volume use').setAttribute('href',off?'#silent':'#sound');
    $('#volume').setAttribute('aria-label',off?'開啟聲音':'關閉聲音');
  }
  $('#volume').onclick=()=>{Band.toggle(!!game&&!modal);soundIcon()};
  soundIcon();
  function screen(playing){
    cover.hidden=playing;play.hidden=!playing;sky.dataset.page=playing?'play':'home';
    $('#records').hidden=$('#rules').hidden=playing;
    $('#break').hidden=$('#idea').hidden=$('.distance').hidden=!playing;
  }
  function home(){
    Band.music(false);game=live=flight=null;particles.length=0;screen(false);
    drawParticles(0);request();
  }
  function start(mode,review){
    Band.unlock();Band.music(true);Band.sound('start');
    game={mode,review:!!review,deck:review?Tasks.shuffle(review):Tasks.deck(mode),i:0,score:0,chain:0,max:0,errors:[]};
    screen(true);flight=null;particles.length=0;last=0;time=0;
    next();measure();request();
  }
  $$('.mode').forEach(b=>b.onclick=()=>start(b.dataset.mode));
  function progress(){
    $('#score').textContent=game.score;
    $('#count').textContent=(game.i+1)+' / '+game.deck.length;
    $('#route i').style.width=((game.i+(flight?1:0))/game.deck.length*100)+'%';
  }
  function next(){
    flight=null;particles.length=0;
    const q=game.deck[game.i],op=q.add?'+':'−';
    live={q,options:Tasks.options(q),miss:new Set(),wobble:-1,wrongAt:-1000};
    lockUntil=performance.now()+90;
    eq.innerHTML='<span>'+q.a+'</span><span class="op">'+op+'</span><span>'+q.b+'</span><span>=</span><span class="op">?</span>';
    choices.forEach((b,i)=>{
      b.className='answer';b.disabled=false;b.querySelector('b').textContent=live.options[i];
      b.setAttribute('aria-label','答案 '+live.options[i]);
    });
    $('#idea').disabled=false;hint.hidden=true;combo.hidden=true;
    guide.hidden=false;
    guide.textContent=game.chain>=2?'連對 '+game.chain+' 題！':game.review?'再練一次':'點選正確的熱氣球';
    progress();
  }
  function showHint(){
    if(!live||flight)return;
    combo.hidden=true;hint.hidden=false;
    const {a,b,add}=live.q;
    const token=(cls,t='')=>'<i class="token '+cls+'">'+(t?'<b>'+t+'</b>':'')+'</i>';
    const row=s=>'<div class="tokens">'+s+'</div>';
    let s='';
    if(!add){
      s='劃掉 '+b+' 個，還剩幾個？'+row(token('').repeat(a-b)+token('gone').repeat(b));
    }else if(a+b<=10){
      s='把兩種顏色的圓點合起來'+row(token('').repeat(a)+token('extra').repeat(b));
    }else{
      const tens=Math.floor(a/10)+Math.floor(b/10),left=a%10,right=b%10,n=left+right;
      const dots=token('').repeat(left)+token('extra').repeat(Math.min(right,10-left));
      const groups=token('ten',10).repeat(tens);
      s=n>=10?'湊滿 10 個點，再多 1 個十':'先數十，再數剩下的點';
      s+=row(groups+dots)+(n>10?row(token('extra').repeat(n-10)):'');
    }
    $('#model').innerHTML=s;
  }
  $('#idea').onclick=()=>{Band.unlock();Band.sound('hint');if(hint.hidden)showHint();else hint.hidden=true};
  $('#hint .x').onclick=()=>hint.hidden=true;
  function answer(i){
    if(!game||modal||flight||performance.now()<lockUntil||live.miss.has(i))return;
    Band.unlock();
    const q=live.q,b=choices[i];
    if(live.options[i]!==q.value){
      if(!live.miss.size)game.errors.push(q);
      live.wobble=i;live.wrongAt=time;live.miss.add(i);game.chain=0;
      lockUntil=performance.now()+220;
      b.classList.add('miss');b.disabled=true;
      Band.sound('miss');showHint();
      guide.textContent=live.miss.size===1?'再想想，試一次！':'答案是 '+q.value+'，點點看！';
      return;
    }
    if(!live.miss.size){game.chain++;game.score++;game.max=Math.max(game.max,game.chain)}
    const boost=game.chain>0&&game.chain%3===0;
    flight={i,t:time,boost,duration:reduce.matches?420:boost?820:680,popped:false};
    hint.hidden=true;$('#idea').disabled=true;choices.forEach(c=>c.disabled=true);
    eq.lastElementChild.textContent=q.value;eq.lastElementChild.className='solved';
    b.classList.add('hit');
    guide.textContent=live.miss.size?'學會了！':game.chain>1?'連對 '+game.chain+' 題！':'答對了！';
    if(boost){guide.hidden=true;combo.textContent=game.chain+' 連擊！彩虹加速！';combo.hidden=false}
    progress();Band.sound(boost?'boost':'right',game.chain);
    sparkle(coords[i],boost?32:17);
  }
  choices.forEach((b,i)=>b.onclick=()=>answer(i));
  function finish(){
    const g=game,p=prefs[g.mode];
    if(!g.review){
      p.best=Math.max(g.score,p.best||0);p.combo=Math.max(g.max,p.combo||0);p.total=(p.total||0)+1;
      try{localStorage.setItem(dataKey,JSON.stringify(prefs))}catch{}
    }
    const n=g.errors.length;
    const buttons=[];
    if(n)buttons.push(['再練錯題（'+n+' 題）',()=>start(g.mode,g.errors)]);
    buttons.push(['再飛一局',()=>start(g.mode),n?'action':'action main'],['回主畫面',home,'plain']);
    const result='<div class="results"><span><b>'+g.score+' / '+g.deck.length+'</b>一次答對</span><span><b>'+g.max+'</b>最高連擊</span></div>';
    const msg=n?'再練剛剛卡住的 '+n+' 題吧！':g.review?'這次全答對了！':'十顆星全拿到了！';
    game=null;flight=null;live=null;
    actions(n?'飛行完成！':g.review?'複習成功！':'完美飛行！',result+'<p>'+msg+'</p>',buttons,icon('trophy'),'end');
    Band.sound('win');celebrate();request();
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&game&&!modal)pause();
    if(!document.hidden)request();
  });
  addEventListener('keydown',e=>{
    if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.key==='Escape'){
      if(modal&&modal!=='end')resume();else if(game&&!modal)pause();
    }
    if(modal){
      if(e.key==='Tab'){
        const options=$$('#overlay button:not([hidden])');
        const i=options.indexOf(document.activeElement);
        options[(i+(e.shiftKey?-1:1)+options.length)%options.length].focus();
        e.preventDefault();
      }
      return;
    }
    if(game&&['1','2','3'].includes(e.key))answer(Number(e.key)-1);
  });
  function measure(){
    pixelRatio=Math.min(devicePixelRatio||1,1.75);
    fx.width=Math.round(sky.clientWidth*pixelRatio);fx.height=Math.round(sky.clientHeight*pixelRatio);
    pen.setTransform(pixelRatio,0,0,pixelRatio,0,0);
    if(!game)return;
    box=play.getBoundingClientRect();
    function center(el){
      const r=el.getBoundingClientRect();
      return {x:r.left+r.width/2-box.left,y:r.top+r.height/2-box.top,w:r.width,h:r.height};
    }
    choices.forEach(b=>b.style.transform='none');
    coords=choices.map(center);base=center(runway);base.w=Math.min(base.w,base.h*2);
    stage?.resize(box.width,box.height);
  }
  addEventListener('resize',measure);
  if(window.ResizeObserver)new ResizeObserver(measure).observe(play);
  measure();
  const palette=['#ffe931','#fff5a2','#fff','#ff8453','#54ffe1','#ad6cff'];
  function sparkle(pt,n){
    if(!pt||reduce.matches)return;
    for(let i=0;i<n;i++){
      const a=i*2.4,v=(.18+Math.random()*.28)*Math.min(1.4,pt.w/150);
      particles.push({x:pt.x+box.left,y:pt.y+box.top,vx:Math.cos(a)*v,vy:Math.sin(a)*v-.1,c:palette[i%6],size:Math.random()*9+5,life:560,full:560,star:true});
    }
  }
  function celebrate(){
    if(reduce.matches)return;
    for(let i=0;i<95;i++){
      particles.push({x:Math.random()*sky.clientWidth,y:-Math.random()*sky.clientHeight*.6,vx:(Math.random()-.5)*.15,vy:Math.random()*.35+.23,c:palette[i%6],size:6+Math.random()*7,life:2200,full:2200,star:false});
    }
  }
  function drawParticles(dt){
    pen.clearRect(0,0,fx.width,fx.height);
    for(let i=particles.length-1;i>=0;i--){
      const p=particles[i];p.life-=dt;
      if(p.life<=0){particles.splice(i,1);continue}
      p.x+=p.vx*dt;p.y+=p.vy*dt;if(p.star)p.vy+=dt*.0007;
      pen.save();pen.translate(p.x,p.y);pen.rotate(p.life*.008);pen.fillStyle=p.c;
      pen.globalAlpha=Math.min(1,p.life/p.full*3);const r=p.size;
      if(p.star){
        pen.beginPath();for(let j=0;j<10;j++){const a=j*.62832,s=j%2?r*.45:r;pen.lineTo(Math.cos(a)*s,Math.sin(a)*s)}
        pen.closePath();pen.fill();pen.strokeStyle='#fff';pen.lineWidth=1;pen.stroke();
      }else pen.fillRect(-r/2,-r/4,r,r/2);
      pen.restore();
    }
  }
  function drawFlight(){
    const still=reduce.matches;
    const f=flight,t=f?Math.min(1,(time-f.t)/f.duration):0;
    const points=coords.map((c,i)=>{
      const amp=still?0:Math.min(c.w*.032,6);
      const shake=live.wobble===i&&!still&&time-live.wrongAt<280?Math.sin((time-live.wrongAt)*.062)*6:0;
      const dy=Math.sin(time*.0021+i*2)*amp, selected=f?.i===i;
      const p={...c,x:c.x+shake,y:c.y+dy,dim:live.miss.has(i),size:selected?Math.max(0,1-t*4):1};
      choices[i].style.transform='translate('+shake+'px,'+dy+'px)';
      return p;
    });
    let rise=0,dx=0,dy=0,bank=0;
    if(f&&!still){
      const aim=points[f.i],u=Math.min(t/.64,1);
      rise=Math.sin(Math.PI/2*u)**2;
      dx=(aim.x-base.x)*rise;dy=(aim.y-base.y)*rise;
      bank=(f.i-1)*.56*Math.sin(Math.PI*u);
      if(t>.64){
        const v=(t-.64)/.36;rise=1-v;dx*=rise;dy*=rise;
      }
      if(t>.44&&!f.popped){sparkle(aim,f.boost?38:13);f.popped=true}
    }
    const pose={x:base.x+dx,y:base.y+dy+(still?0:Math.sin(time*.003)*3),w:base.w*(1-rise*.62),bank,boost:!!f?.boost,progress:t};
    if(stage){
      try{stage.draw(points,pose,still?0:time/1000)}
      catch{stage=null;play.classList.remove('three')}
    }
    if(!stage)runway.querySelector('img').style.transform='translate('+dx+'px,'+dy+'px) rotate('+bank+'rad) scale('+(1-rise*.62)+')';
    if(f&&!still&&t<.64){
      const colors=f.boost?['#ff5353','#ffb431','#fff865','#52eead','#48cdff','#ba79ff']:['#fff6','#fff8','#fff6'];
      const span=f.boost?6:3;
      for(let j=0;j<span;j++){
        const offset=(j-(span-1)*.5)*(f.boost?7:4);
        pen.beginPath();pen.moveTo(base.x+box.left+offset,base.y+box.top+20);
        pen.quadraticCurveTo(base.x+box.left+offset,base.y+dy*.63+box.top,
                             base.x+dx*.93+box.left+offset*.56,base.y+dy*.89+box.top+8);
        pen.lineWidth=f.boost?8:5;pen.strokeStyle=colors[j];pen.stroke();
      }
    }
    if(f&&t>=1){
      if(game.i+1===game.deck.length)finish();
      else{game.i++;next()}
    }
  }
  function request(){if(!raf)raf=requestAnimationFrame(tick)}
  function tick(now){
    raf=0;
    if(document.hidden){last=0;return}
    if(now-frame<1000/55){request();return}
    frame=now;
    const dt=last?Math.min(80,now-last):16;last=now;
    drawParticles(dt);
    if(game&&!modal){time+=dt;drawFlight()}
    if(game&&!modal||particles.length)request();else last=0;
  }
  // 有些裝置停用硬體加速，這時仍保留同一份題目和操作。
  if(HTMLScriptElement.supports?.('importmap')&&window.WebGL2RenderingContext){
    import('./scene.js?v=1').then(({setup})=>{
      const result=setup(world);
      if(!result)return;
      stage=result;play.classList.add('three');measure();request();
    }).catch(()=>{play.classList.remove('three')});
    world.addEventListener('webglcontextlost',()=>{stage=null;play.classList.remove('three')});
  }
})();
