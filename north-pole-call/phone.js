'use strict';
const $=s=>document.getElementById(s), app=$('app'), videos=['idle','greeting','talk'];
let id=0, dc, camera, mic, ctx, node, src, stream, interval, answerTimer, keepAlive;
let live=false, enabled=false, mode='home', latest='', pending=[], playing=false, finished=false, leave=false, packet, t0=0, task=0, camVersion=0;
const greeting='哈囉，小朋友！我在幫禮物綁蝴蝶結喔。你有沒有想許的願望呀？';
const hello=fetch('hello.wav?v=tw1').then(r=>r.arrayBuffer()).catch(()=>null);
const isOpen=()=>dc?.readyState==='open';
function send(type,extra={}){
  if(isOpen())dc.send(JSON.stringify({type,...extra}));
}
function clip(which,restart=false){
  for(const name of videos){
    const v=$(name);
    if(name===which){
      if(restart)v.currentTime=0;
      v.muted=true;
      v.play().catch(()=>{});
      v.classList.add('show');
    }else{v.pause();v.classList.remove('show')}
  }
}
function status(text,animated=false){
  $('status').textContent=text;
  app.classList.toggle('show-status',mode==='wait'||(mode==='listen'&&(!enabled||!['我在聽','換你說'].includes(text))));
  $('speech').classList.toggle('active',animated)
}
function say(line){$('caption').textContent=line}
const pip=$('pip'), preview=$('me');
const audioOptions={echoCancellation:true,noiseSuppression:true,autoGainControl:true};
const cameraOptions={facingMode:'user',width:{ideal:360},height:{ideal:480}};
let facing='user',camBusy=false,micBusy=false,noticeTimer,revealTimer,drag,ring;
const valid=n=>live&&id===n;
let output;
function createOutput(){
  output=ctx.createGain();output.connect(ctx.destination);
  $('sound').classList.remove('off');$('sound').setAttribute('aria-pressed','false');
  $('sound').setAttribute('aria-label','關閉通話聲音')
}
$('sound').onclick=()=>{
  if(!output)return;
  const off=output.gain.value>0;
  output.gain.value=off?0:1;
  $('sound').classList.toggle('off',off);
  $('sound').setAttribute('aria-pressed',String(off));
  $('sound').setAttribute('aria-label',off?'開啟通話聲音':'關閉通話聲音');
  notify(off?'已關閉老公公的聲音':'已開啟老公公的聲音')
};
function setSplit(on){
  resetPosition();app.classList.toggle('split',on);
  $('grid').setAttribute('aria-pressed',String(on))
}
$('grid').onclick=()=>setSplit(camera&&!app.classList.contains('split'));
$('focus').onclick=()=>{panel();$('view').click()};
function panel(name){
  for(const [key,section] of [['effects','choices'],['more','tools']]){
    $(key).setAttribute('aria-expanded',String(name===key));$(section).hidden=name!==key
  }
  $('panel').hidden=!name;app.classList.toggle('panel',!!name)
}
for(const key of ['effects','more']){
  $(key).onclick=()=>panel($(key).getAttribute('aria-expanded')==='true'?null:key)
}
function setEffect(name){
  const flakes=$('flakes');flakes.replaceChildren();
  app.classList.toggle('warm',name==='warm');
  for(const b of $('choices').children)b.setAttribute('aria-pressed',String(b.dataset.filter===name));
  if(name!=='snow'&&name!=='stars')return;
  for(let i=0;i<28;i++){
    const f=document.createElement('b');
    f.textContent=name==='snow'?(i%4?'•':'❄'):'✦';
    f.style.cssText='left:'+Math.random()*96+'%;font-size:'+(8+Math.random()*13)+'px;opacity:'+
      (.34+Math.random()*.56)+';animation-duration:'+(5+Math.random()*7)+'s;animation-delay:-'+Math.random()*10+'s';
    if(name==='stars')f.style.color='#ffe696';
    flakes.append(f)
  }
}
for(const b of $('choices').children)b.onclick=()=>{setEffect(b.dataset.filter);panel()};
document.addEventListener('keydown',e=>{if(live&&e.key==='Escape'){showButtons();panel()}});
function notify(text){
  clearTimeout(noticeTimer);
  $('notice').textContent=text;$('notice').hidden=false;
  noticeTimer=setTimeout(()=>{$('notice').hidden=true},3600);
}
function ready(){
  const busy=!isOpen()||mode==='opening';
  $('chat').disabled=busy;
  $('speak').disabled=busy||micBusy;
  $('speak').firstElementChild.classList.toggle('off',!enabled);
  $('speak').lastElementChild.textContent=enabled?'關閉麥克風':'開啟麥克風';
  $('cam').disabled=camBusy||busy;
  $('cam').firstElementChild.classList.toggle('off',!camera);
  $('cam').lastElementChild.textContent=camera?'關閉鏡頭':'開啟鏡頭';
  $('grid').disabled=$('switch').disabled=busy||!camera||camBusy;
  app.classList.toggle('connecting',mode==='opening'&&!app.classList.contains('demo'));
}
function showButtons(){
  clearTimeout(revealTimer);app.classList.remove('clear')
}
$('view').onclick=()=>{
  if(!$('panel').hidden){panel();return}
  if(!live||mode==='opening'||app.classList.contains('clear')){showButtons();return}
  app.classList.add('clear');revealTimer=setTimeout(showButtons,7000);
};
$('ccToggle').onclick=()=>{
  const on=app.classList.toggle('subtitles');
  $('ccToggle').setAttribute('aria-pressed',String(on));
  $('ccToggle').lastElementChild.textContent=on?'關閉字幕':'開啟字幕';panel()
};
function resetPosition(){
  drag=null;pip.style.left=pip.style.top='';
}
pip.onpointerdown=e=>{
  if(app.classList.contains('split')){$('view').click();return}
  if(!e.isPrimary||e.button!==0)return;
  pip.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX-pip.offsetLeft,y:e.clientY-pip.offsetTop};
};
pip.onpointermove=e=>{
  if(e.pointerId!==drag?.id)return;
  const header=$('timer').parentElement;
  const left=parseFloat(getComputedStyle(header).paddingLeft);
  const x=Math.max(left,Math.min(e.clientX-drag.x,app.clientWidth-pip.offsetWidth-left));
  const minY=x<$('toolbar').getBoundingClientRect().right+6?header.offsetHeight+8:parseFloat(getComputedStyle(header).paddingTop);
  const bottom=$('buttons').getBoundingClientRect().top-12;
  pip.style.left=x+'px';pip.style.top=Math.max(minY,Math.min(e.clientY-drag.y,bottom-pip.offsetHeight))+'px';
};
pip.onlostpointercapture=()=>{drag=null};
window.addEventListener('resize',resetPosition);
function stopTracks(s){s?.getTracks().forEach(t=>t.stop())}
function stopMic(){
  if(node){node.port.onmessage=null;node.disconnect();node=null}
  if(src){src.disconnect();src=null}
  stopTracks(mic);mic=null;enabled=false;
  if(active)send('cancel');
  resetVoice();
}
function stopCam(){
  setSplit(false);++camVersion;stopTracks(camera);camera=null;
  preview.srcObject=null;pip.hidden=true;
}
function attachCamera(s,side){
  const track=s.getVideoTracks()[0];
  if(!track){stopTracks(s);return}
  camera=s;facing=track.getSettings?.().facingMode||side;
  track.onended=()=>{
    if(camera===s){stopCam();ready();notify('鏡頭已關閉，仍可聊天')}
  };
  preview.classList.toggle('rear',facing==='environment');
  preview.srcObject=s;pip.hidden=false;preview.muted=true;
  preview.play().catch(()=>{if(camera===s){stopCam();ready();notify('鏡頭沒開，仍可聊天')}});
}
async function openCamera(flip=false){
  if(!live||camBusy)return;
  const prev=facing,side=flip&&prev==='user'?'environment':'user';
  if(camera){stopCam();if(!flip){ready();return}}
  const n=++camVersion;
  const acquire=async target=>{
    const s=await navigator.mediaDevices.getUserMedia({
      video:{...cameraOptions,facingMode:target==='environment'?{exact:target}:target},audio:false
    });
    if(!live||n!==camVersion){stopTracks(s);return}
    attachCamera(s,target);
    ctx.resume().catch(()=>{})
  };
  camBusy=true;ready();
  try{await acquire(side)}
  catch{
    if(n!==camVersion)return;
    if(flip){
      try{await acquire(prev)}catch{}
    }
    if(n===camVersion)notify(camera?'這台裝置無法翻轉鏡頭':'鏡頭沒開，仍可聊天')
  }finally{if(n===camVersion){camBusy=false;ready()}}
}
$('cam').onclick=()=>openCamera();
$('switch').onclick=()=>openCamera(true);
function stopPlayback(){
  ++task;
  if(stream){stream.onended=null;try{stream.stop()}catch{}stream=null}
  clearTimeout(answerTimer);pending=[];packet=null;playing=false;finished=false;leave=false
}
function end(reason){
  if(!live)return;
  live=false;++id;clearInterval(interval);clearInterval(keepAlive);clearInterval(ring);
  micBusy=camBusy=false;clearTimeout(noticeTimer);$('notice').hidden=true;
  showButtons();panel();setEffect('none');output=null;app.classList.remove('demo','connecting','show-status');
  stopPlayback();stopMic();stopCam();resetVoice();
  send('bye');if(dc){dc.onclose=dc.onmessage=dc.onopen=null;dc.close();dc=null}
  ctx?.close().catch(()=>{});ctx=null;
  latest='';$('input').close();$('say').value='';say('');clip('');mode='home';app.dataset.mode='home';
  $('label').textContent=reason?'北極・禮物工作坊':'通話已結束';
  $('sub').textContent=reason||'謝謝你來聊天，聖誕快樂！';
  $('dial').lastElementChild.textContent=reason?'重新撥號':'再打一次';
  if(!invitation){refreshInvite();if(reason)$('sub').textContent=reason}
}
$('hang').onclick=()=>end();
$('help').onclick=()=>$('parent').showModal();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&live)end('通話已結束，麥克風和鏡頭都關囉。')});
window.addEventListener('pagehide',()=>end());
let preroll=[],noise=.005,active=false,loud=0,quiet=0,elapsed=0,voiceCount=0,trigger=0;
function resetVoice(){
  preroll=[];noise=.005;active=false;loud=quiet=elapsed=voiceCount=trigger=0
}
function pcm(block){
  const ratio=ctx.sampleRate/16000,out=new Int16Array(Math.round(block.length/ratio));
  for(let i=0;i<out.length;i++){
    const start=Math.floor(i*ratio),end=Math.min(block.length,Math.floor((i+1)*ratio));let s=0;
    for(let j=start;j<end;j++)s+=block[j];
    out[i]=Math.round(Math.max(-1,Math.min(1,s/Math.max(1,end-start)))*32767)
  }
  return out.buffer
}
function collect(b){
  const duringReply=mode==='speaking';
  if(!enabled||!isOpen()||(!duringReply&&mode!=='listen')||$('input').open||performance.now()<trigger)return;
  let sum=0;for(const x of b)sum+=x*x;
  const rms=Math.sqrt(sum/b.length),dt=b.length/ctx.sampleRate;
  // During playback keep a short, local lead-in. Ignore brief sounds and quiet speaker leakage.
  const floor=duringReply?Math.max(.043,Math.min(.11,noise*4)):Math.max(.011,Math.min(.06,noise*2.9));
  const high=rms>floor;
  if(!active){
    if(!high&&!duringReply)noise=noise*.93+rms*.07;
    loud=high?loud+dt:0;
    preroll.push(pcm(b));if(preroll.length*dt>.46)preroll.shift();
    if(loud<(duringReply ? .19 : .08))return;
    if(duringReply){
      send('cancel');stopPlayback();mode='listen';clip('idle');latest='';say('');ready()
    }
    active=true;voiceCount=loud-dt;send('start');
    for(const p of preroll)dc.send(p);
    preroll=[];status('我在聽',true)
  }else dc.send(pcm(b));
  elapsed+=dt;quiet=high?0:quiet+dt;if(high)voiceCount+=dt;
  if(quiet>1.03||elapsed>=14){
    if(voiceCount<.16){send('cancel');resetVoice();status('換你說',true);return}
    send('finish');waitForAnswer()
  }
}
async function enableMic(withVideo=false){
  const n=id;
  micBusy=true;ready();
  try{
    let s;
    try{
      s=await navigator.mediaDevices.getUserMedia({audio:audioOptions,video:withVideo?cameraOptions:false})
    }catch(error){
      if(!withVideo||!valid(n)||!['NotFoundError','NotReadableError','OverconstrainedError'].includes(error.name))throw error;
      s=await navigator.mediaDevices.getUserMedia({audio:audioOptions,video:false})
    }
    if(!valid(n)){stopTracks(s);return}
    // Keep the camera track exclusively on the preview element.
    if(withVideo){
      if(s.getVideoTracks().length)attachCamera(new MediaStream(s.getVideoTracks()),'user');
      else notify('鏡頭沒開，改用語音通話')
    }
    mic=new MediaStream(s.getAudioTracks());
    if(ctx.state!=='running')await Promise.race([ctx.resume(),delay(1500)]);
    if(!valid(n))return;
    if(!ctx.audioWorklet)throw Error();
    if(!ctx.loaded){
      const audio=ctx;
      await audio.audioWorklet.addModule('mic.js');audio.loaded=true
    }
    if(!valid(n))return;
    node=new AudioWorkletNode(ctx,'listening');
    src=ctx.createMediaStreamSource(mic);src.connect(node);node.connect(ctx.destination);
    node.port.onmessage=e=>{if(valid(n))collect(e.data)};
    const current=mic;
    current.getAudioTracks()[0].onended=()=>{
      if(valid(n)&&mic===current){stopMic();ready();if(mode==='listen')listen('麥克風已關閉')}
    };
    enabled=true;node.port.postMessage(true);
  }catch{
    if(valid(n)){stopMic();notify('麥克風沒開，可按「開啟麥克風」或「更多」')}
  }finally{if(valid(n)){micBusy=false;ready()}}
}
function listen(note=''){
  if(!live)return;
  clearTimeout(answerTimer);
  mode='listen';resetVoice();trigger=performance.now()+140;
  status(note||(enabled?'換你說':'請開啟麥克風或按「更多」代打'),enabled);
  clip('idle');say(latest);ready()
}
$('speak').onclick=async()=>{
  if(!live)return;
  const n=id;$('speak').disabled=true;
  if(enabled){stopMic()}else await enableMic();
  if(!valid(n))return;
  ready();if(mode==='listen')listen(enabled?'':'按「更多」可由家長代打')
};
function waitForAnswer(){
  stopPlayback();mode='wait';resetVoice();clip('idle');status('讓我想一想…',true);say('');
  answerTimer=setTimeout(()=>{send('cancel');stopPlayback();listen('剛剛沒聽清楚，再說一次好嗎？')},35000);
}
const form=$('input');
$('chat').onclick=()=>{
  panel();
  if(!isOpen())return;
  send('cancel');stopPlayback();resetVoice();mode='text';clip('idle');ready();
  form.showModal();$('say').focus()
};
form.querySelector('.x').onclick=()=>form.close();
form.onclose=()=>{if(live&&mode==='text')listen()};
function submit(text){
  if(!text||!isOpen())return;
  form.close();$('say').value='';send('text',{text});waitForAnswer()
}
$('message').onsubmit=e=>{e.preventDefault();submit($('say').value.trim())};
form.querySelectorAll('.shortcuts button').forEach(b=>b.onclick=()=>submit(b.textContent));
function processQueue(){
  if(!live||playing)return;
  if(!pending.length){
    if(!finished){clip('idle');answerTimer=setTimeout(()=>{send('cancel');stopPlayback();listen()},18000);return}
    if(leave){end();return}
    listen();return
  }
  clearTimeout(answerTimer);
  resetVoice();trigger=performance.now()+160;
  playing=true;mode='speaking';status('老公公在說話',true);
  const buf=pending.shift(),a=ctx.createBufferSource();a.buffer=buf;a.connect(output);
  stream=a;const n=task;
  a.onended=()=>{if(n!==task)return;stream=null;playing=false;processQueue()};
  clip(buf.opening?'greeting':'talk',true);ctx.resume().catch(()=>{});a.start()
}
function receive(e){
  if(!live||!['wait','speaking'].includes(mode))return;
  if(typeof e.data==='string'){
    const d=JSON.parse(e.data);
    if(d.type==='miss'||d.type==='retry'){stopPlayback();listen('沒聽清楚，再說一次好嗎？')}
    else if(d.type==='thinking'){status('聽到了，讓我想想…',true)}
    else if(d.type==='reply'){latest=d.text;leave=!!d.leave;say(latest);status('老公公準備說話了',true)}
    else if(d.type==='audio'){packet={a:new Uint8Array(d.size),i:0,sr:d.rate}}
    else if(d.type==='done'){finished=true;processQueue()}
  }else if(packet){
    packet.a.set(new Uint8Array(e.data),packet.i);packet.i+=e.data.byteLength;
    if(packet.i===packet.a.length){
      const data=new Int16Array(packet.a.buffer),buf=ctx.createBuffer(1,data.length,packet.sr),out=buf.getChannelData(0);
      for(let i=0;i<data.length;i++)out[i]=data[i]/32768;
      pending.push(buf);packet=null;processQueue()
    }
  }
}
function bells(){
  [523.25,659.26,784,1046.5].forEach((f,i)=>{
    let o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+i*.17;
    o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);
    g.gain.exponentialRampToValueAtTime(.095,t+.018);g.gain.exponentialRampToValueAtTime(.0001,t+.66);
    o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+.68)
  })
}
async function start(kind,auto=false){
  if(live)return;
  if(!invitation){if(server)requestApproval();else $('pair').showModal();return}
  if(!window.isSecureContext){$('sub').textContent='請用手機瀏覽器打開家長提供的完整連結。';return}
  const n=++id;live=true;mode='opening';app.dataset.mode='call';$('duration').textContent='撥號中…';
  status('正在撥給老公公…',true);say('');ready();clip('idle');
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();createOutput();
    // Mobile browsers can require a tap before opening the audio route.
    if(auto){
      await Promise.race([ctx.resume().catch(()=>{}),delay(450)]);
      if(!valid(n))return;
      if(ctx.state!=='running'||document.hidden){
        end('點一下綠色按鈕，就可以和老公公說話。');
        $('dial').lastElementChild.textContent='點一下接通';
        return
      }
    }else await Promise.race([ctx.resume(),delay(1500)]);
    if(!valid(n))return;
    if(ctx.state!=='running'){end('請用手機預設瀏覽器開啟，輕點綠色按鈕。');return}
    if(kind!=='text')await enableMic(kind==='video');
    if(!valid(n))return;
    if(ctx.state!=='running'){end('尚未啟用聲音，請再點一下接通。');return}
    const started=performance.now(),ch=dc=new FamilyCall();
    bells();ring=setInterval(bells,3300);
    ch.onmessage=receive;
    ch.onclose=msg=>{if(valid(n))end(msg||'連線中斷了。請確認筆電保持開啟，並使用最新的通話連結。')};
    ch.onopen=async()=>{
      if(!valid(n))return;
      clearInterval(ring);
      const bytes=await hello;
      if(!valid(n))return;
      const opening=bytes&&await ctx.decodeAudioData(bytes.slice(0)).catch(()=>null);
      await delay(Math.max(0,1130-performance.now()+started));
      if(!valid(n))return;
      $('duration').textContent='00:00';
      t0=Date.now();interval=setInterval(()=>{
        let s=Math.floor((Date.now()-t0)/1000);
        $('duration').textContent=[Math.floor(s/60),s%60].map(v=>String(v).padStart(2,'0')).join(':');
        if(s>=600)end('今天先聊到這裡，聖誕快樂！')
      },1000);
      keepAlive=setInterval(()=>send('ping'),20000);
      latest=greeting;say(latest);mode='speaking';ready();
      if(opening){opening.opening=true;pending.push(opening);finished=true;processQueue()}else listen()
    };
    ch.connect()
  }catch{if(valid(n))end('請用手機預設瀏覽器開啟最新連結，確認筆電還開著。')}
}
function refreshInvite(){
  $('voice').hidden=!invitation;
  $('quiet').textContent=invitation?'家長代打':'試聽老公公的問候';
  $('dial').lastElementChild.textContent=invitation||directEntry?'打視訊電話':server?'連上筆電':'連上家裡的筆電';
  $('sub').textContent=invitation||directEntry?'開啟麥克風和鏡頭，自拍只在手機顯示':server?'在筆電確認數字，就能開始聊天':'請用手機相機掃筆電條碼，或點開配對網址'
}
async function demo(){
  if(live)return;
  const n=++id;live=true;mode='opening';app.dataset.mode='call';
  $('duration').textContent='試聽';app.classList.add('demo');
  status('老公公在打招呼',true);say(greeting);ready();
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    await ctx.resume();const bytes=await hello;
    if(!live||n!==id)return;
    const buf=await ctx.decodeAudioData(bytes.slice(0));
    if(!live||n!==id)return;
    stream=ctx.createBufferSource();stream.buffer=buf;stream.connect(ctx.destination);
    stream.onended=()=>{if(live&&n===id)end()};
    clip('greeting',true);stream.start()
  }catch{if(n===id){end();$('sub').textContent='暫時無法試聽，請重新開啟網頁。'}}
}
// The pairing address identifies only the laptop. A parent must approve this browser.
function pairingServer(from){
  const slug=from.searchParams.get('home');
  if(from.protocol==='http:'&&from.origin===location.origin&&from.hostname==='127.0.0.1'&&slug==='local')return 'ws://'+from.host;
  if(from.protocol!=='https:'||from.username||from.password||from.port)return '';
  if(/^[a-z0-9-]{3,120}\.trycloudflare\.com$/.test(from.hostname))return 'wss://'+from.hostname;
  if(from.origin===location.origin&&from.pathname===location.pathname&&slug&&/^[a-z0-9-]{3,120}$/.test(slug))return 'wss://'+slug+'.trycloudflare.com';
  return ''
}
const consent=$('confirmPhone');
const directEntry=location.pathname==='/dial' && self===top &&
  ((location.protocol==='https:' && /^[a-z0-9-]{3,120}\.trycloudflare\.com$/.test(location.hostname)) ||
  (location.protocol==='http:' && location.hostname==='127.0.0.1'));
let server=directEntry?location.origin.replace(/^http/,'ws'):pairingServer(new URL(location.href)),asking;
function cancelRequest(){
  const r=asking;asking=null;
  if(directEntry){$('dial').disabled=false;$('quiet').hidden=false;if(!invitation)refreshInvite()}
  if(r){
    clearTimeout(r.timer);
    if(r.ws){r.ws.onclose=r.ws.onerror=r.ws.onmessage=r.ws.onopen=null;r.ws.close()}
  }
}
function showProblem(message){
  cancelRequest();if(!consent.open)consent.showModal();
  $('requestTitle').textContent=directEntry?'還沒接通':'還沒配對成功';
  $('requestAgain').textContent=directEntry?'再撥一次':'重新配對';
  $('digits').hidden=true;$('requestNote').textContent=message;
  $('requestAgain').hidden=false
}
async function requestApproval(){
  if(!server||live||invitation||asking)return;
  if(directEntry&&document.hidden)return;
  const r=asking={server};
  const failed=()=>{if(asking===r)showProblem(directEntry?'請確認直撥功能有開啟、沒有其他人通話，且是這次開機的網址。':'請確認筆電仍開著，並使用這次啟動的網址。也可以直接用手機相機掃筆電的條碼。')};
  if(!directEntry&&!consent.open)consent.showModal();
  if(directEntry){$('dial').disabled=true;$('quiet').hidden=true;$('dial').lastElementChild.textContent='正在接通…';$('sub').textContent='即將開啟麥克風，自拍畫面只留在手機。'}
  $('requestTitle').textContent='正在連上筆電…';
  $('digits').hidden=true;$('requestAgain').hidden=true;
  $('requestNote').textContent='請讓家長端保持開啟。';
  r.timer=setTimeout(failed,18000);
  try{
    const subtle=crypto.subtle;
    const keys=await subtle.generateKey({name:'RSA-OAEP',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},false,['encrypt','decrypt']);
    const pub=await subtle.exportKey('spki',keys.publicKey);
    const digest=await subtle.digest('SHA-256',pub);
    const digits=String(new DataView(digest).getUint32(0)%100000000).padStart(8,'0');
    if(asking!==r)return;
    const ws=r.ws=new WebSocket(r.server+(directEntry?'/approve?dial=1':'/approve'));
    ws.binaryType='arraybuffer';
    ws.onopen=()=>ws.send(pub);
    ws.onerror=ws.onclose=failed;
    ws.onmessage=async e=>{
      if(asking!==r)return;
      if(directEntry&&e.data==='direct'){r.waiting=true;return}
      if(!directEntry&&e.data==='waiting'){
        r.waiting=true;
        clearTimeout(r.timer);r.timer=setTimeout(failed,106000);
        $('requestTitle').textContent='請在筆電確認';
        $('digits').textContent=digits.slice(0,4)+'  '+digits.slice(4);
        $('digits').hidden=false;
        $('requestNote').textContent='兩邊數字一樣，就在筆電按\n「數字相同，允許」。\n不用輸入數字，請保持此頁開啟。';
        return
      }
      if(e.data==='denied'||e.data==='expired'){
        showProblem(e.data==='expired'?'等候已逾時，請重新配對。':'筆電沒有允許這次連線。請確認兩邊數字後重試。');return
      }
      if(!r.waiting||!(e.data instanceof ArrayBuffer)||e.data.byteLength!==256){failed();return}
      ws.onclose=ws.onmessage=ws.onerror=null;
      try{
        const raw=new Uint8Array(await subtle.decrypt({name:'RSA-OAEP'},keys.privateKey,e.data));
        if(asking!==r)return;
        if(raw.length!==32){failed();return}
        const handle=Array.from(new Uint8Array(digest,0,16),x=>x.toString(16).padStart(2,'0')).join('');
        invitation={url:r.server+(directEntry?'/call?device='+handle:'/call?paired=1'),raw};
        cancelRequest();consent.close();refreshInvite();
        if(directEntry){
          if(!document.hidden)start('video',true);
          return
        }
        $('label').textContent='已配對・北極禮物工作坊';
        $('dial').focus()
      }catch{failed()}
    }
  }catch{failed()}
}
consent.querySelector('.x').onclick=()=>consent.close();
consent.onclose=cancelRequest;
$('requestAgain').onclick=requestApproval;
window.addEventListener('pagehide',()=>{cancelRequest();consent.close()});
window.addEventListener('hashchange',()=>{cancelRequest();consent.close()});
$('pair').querySelector('.x').onclick=()=>$('pair').close();
$('pair').onclose=()=>{$('invitationField').value='';$('badLink').hidden=true};
$('join').onsubmit=e=>{
  e.preventDefault();
  let selected=null,route='';
  try{
    const from=new URL($('invitationField').value.trim());
    if(from.pathname==='/dial'&&from.protocol==='https:'&&pairingServer(from)&&from.hostname.endsWith('.trycloudflare.com')){
      location.assign(from.origin+'/dial');return
    }
    selected=readInvitation(from);route=pairingServer(from)
  }catch{}
  if(!selected&&!route){
    $('badLink').textContent='請改用筆電提供的完整網址，或用相機掃筆電上的條碼。';
    $('badLink').hidden=false;$('invitationField').select();return
  }
  $('invitationField').value='';
  invitation=selected;server=route;$('pair').close();refreshInvite();
  if(!invitation)requestApproval()
};
$('dial').onclick=()=>start('video');
$('voice').onclick=()=>start('audio');
$('quiet').onclick=()=>invitation?start('text'):demo();
refreshInvite();
if(server&&!invitation&&self===top){
  if(directEntry&&document.hidden){
    const visible=()=>{if(!document.hidden){document.removeEventListener('visibilitychange',visible);requestApproval()}};
    document.addEventListener('visibilitychange',visible)
  }else requestApproval()
}
