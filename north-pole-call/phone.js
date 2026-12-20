'use strict';
const $=s=>document.getElementById(s), app=$('app'), videos=['idle','greeting','talk','gift'];
let id=0, dc, camera, mic, ctx, node, src, stream, interval, answerTimer, keepAlive;
let live=false, enabled=false, mode='home', latest='', pending=[], playing=false, finished=false, leave=false, packet, t0=0, task=0, camVersion=0;
const greeting='小朋友你好呀！我正在綁蝴蝶結呢。你想許什麼願呀？';
const hello=fetch('hello.wav').then(r=>r.arrayBuffer()).catch(()=>null);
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
  $('speech').classList.toggle('active',animated)
}
function say(line){$('caption').textContent=line}
function ready(){
  $('chat').disabled=!isOpen();$('speak').disabled=!isOpen()||mode==='opening';
  $('speak').classList.toggle('on',enabled&&mode==='listen');
  $('speak').firstElementChild.classList.toggle('off',!enabled);
  $('speak').lastElementChild.textContent=enabled?'靜音':'開麥克風';
}
function stopMic(){
  if(node){node.port.onmessage=null;node.disconnect();node=null}
  if(src){src.disconnect();src=null}
  mic?.getTracks().forEach(t=>t.stop());mic=null;enabled=false;
}
function stopCam(){
  ++camVersion;
  camera?.getTracks().forEach(t=>t.stop());camera=null;
  $('me').srcObject=null;$('me').hidden=true;
  $('cam').firstElementChild.classList.add('off');$('cam').lastElementChild.textContent='開鏡頭'
}
function stopPlayback(){
  ++task;
  if(stream){stream.onended=null;try{stream.stop()}catch{}stream=null}
  clearTimeout(answerTimer);pending=[];packet=null;playing=false;finished=false;leave=false
}
function end(reason){
  if(!live)return;
  live=false;++id;clearInterval(interval);clearInterval(keepAlive);
  stopPlayback();stopMic();stopCam();resetVoice();
  send('bye');if(dc){dc.onclose=dc.onmessage=dc.onopen=null;dc.close();dc=null}
  ctx?.close().catch(()=>{});ctx=null;
  latest='';$('input').close();$('say').value='';say('');clip('');mode='home';app.dataset.mode='home';
  $('label').textContent=reason?'北極・禮物工作坊':'通話已結束';
  $('sub').textContent=reason||'謝謝你來聊天，聖誕快樂！';
  $('dial').lastElementChild.textContent=reason?'重新撥號':'再打一次';
  if(!invitation)refreshInvite()
}
$('hang').onclick=()=>end();
$('help').onclick=()=>$('parent').showModal();
document.addEventListener('visibilitychange',()=>{if(document.hidden&&live)end('已暫停通話，麥克風和鏡頭都關囉。')});
window.addEventListener('pagehide',()=>end());
async function openCamera(){
  if(camera){stopCam();return}
  const n=++camVersion;
  try{
    let s=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:360},height:{ideal:480}},audio:false});
    if(!live||n!==camVersion){s.getTracks().forEach(t=>t.stop());return}
    camera=s;$('me').srcObject=s;$('me').hidden=false;
    $('cam').firstElementChild.classList.remove('off');$('cam').lastElementChild.textContent='關鏡頭';
    await $('me').play();await ctx.resume()
  }catch{if(live&&n===camVersion){stopCam();status('鏡頭沒開，仍可聊天')}}
}
$('cam').onclick=openCamera;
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
  if(!enabled||!isOpen()||mode!=='listen'||$('input').open||performance.now()<trigger)return;
  let sum=0;for(const x of b)sum+=x*x;
  const rms=Math.sqrt(sum/b.length),dt=b.length/ctx.sampleRate;
  const high=rms>Math.max(.011,Math.min(.06,noise*2.9));
  if(!active){
    if(!high)noise=noise*.93+rms*.07;
    loud=high?loud+dt:0;
    preroll.push(pcm(b));if(preroll.length*dt>.36)preroll.shift();
    if(loud<.08)return;
    active=true;send('start');for(const p of preroll)dc.send(p);preroll=[];status('我在聽喔',true)
  }else dc.send(pcm(b));
  elapsed+=dt;quiet=high?0:quiet+dt;if(high)voiceCount+=dt;
  if(quiet>1.32||elapsed>=14){
    if(voiceCount<.16){resetVoice();status('換你說',true);return}
    send('finish');waitForAnswer()
  }
}
async function enableMic(){
  const n=id;
  try{
    const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true},video:false});
    if(!live||n!==id){s.getTracks().forEach(t=>t.stop());return}
    mic=s;
    await ctx.resume();
    if(!ctx.audioWorklet)throw Error();
    if(!ctx.loaded){await ctx.audioWorklet.addModule('mic.js');ctx.loaded=true}
    if(n!==id)return;
    node=new AudioWorkletNode(ctx,'listening');
    src=ctx.createMediaStreamSource(s);src.connect(node);node.connect(ctx.destination);
    node.port.onmessage=e=>collect(e.data);
    s.getAudioTracks()[0].onended=()=>{if(live&&mic===s){stopMic();ready();if(mode==='listen')listen('麥克風已關閉')}};
    enabled=true;node.port.postMessage(true);
  }catch{if(n===id)stopMic()}
  if(n===id)ready()
}
function listen(note=''){
  if(!live)return;
  clearTimeout(answerTimer);
  mode='listen';resetVoice();trigger=performance.now()+370;
  status(note||(enabled?'換你說':'請大人按「代打」或開麥克風'),enabled);
  clip('idle');say(latest);ready()
}
$('speak').onclick=async()=>{
  if(!live)return;
  $('speak').disabled=true;
  if(enabled){stopMic()}else await enableMic();
  if(!live)return;
  ready();if(mode==='listen')listen(enabled?'':'可按「代打」繼續聊天')
};
function waitForAnswer(){
  stopPlayback();mode='wait';resetVoice();clip('idle');status('讓我想一想…',true);say('');
  answerTimer=setTimeout(()=>{send('cancel');stopPlayback();listen('剛剛沒聽清楚，再說一次好嗎？')},35000);
}
const form=$('input');
$('chat').onclick=()=>{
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
    if(!finished){clip('idle');return}
    if(leave){end();return}
    listen();return
  }
  clearTimeout(answerTimer);playing=true;mode='speaking';status('老公公在說話',true);
  const buf=pending.shift(),a=ctx.createBufferSource();a.buffer=buf;a.connect(ctx.destination);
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
async function start(withMic){
  if(live)return;
  if(!invitation){$('pair').showModal();return}
  if(!window.isSecureContext){$('sub').textContent='請用手機瀏覽器打開家長提供的完整連結。';return}
  const n=++id;live=true;mode='opening';app.dataset.mode='call';$('duration').textContent='00:00';
  status('正在撥往北極…',true);say('');ready();clip('idle');
  try{
    ctx=new (window.AudioContext||window.webkitAudioContext)();await ctx.resume();
    if(withMic)await enableMic();
    if(!live||n!==id)return;
    bells();
    const started=performance.now(),ch=dc=new FamilyCall();
    ch.onmessage=receive;
    ch.onclose=msg=>{if(live&&id===n)end(msg||'連線中斷了。請確認筆電保持開啟，並使用最新的通話連結。')};
    ch.onopen=async()=>{
      if(!live||id!==n)return;
      t0=Date.now();interval=setInterval(()=>{
        let s=Math.floor((Date.now()-t0)/1000);
        $('duration').textContent=[Math.floor(s/60),s%60].map(v=>String(v).padStart(2,'0')).join(':');
        if(s>=600)end('今天先聊到這裡，聖誕快樂！')
      },1000);
      keepAlive=setInterval(()=>send('ping'),20000);
      const bytes=await hello;
      if(!live||n!==id)return;
      const opening=bytes&&await ctx.decodeAudioData(bytes.slice(0)).catch(()=>null);
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,1250-performance.now()+started)));
      if(!live||n!==id)return;
      latest=greeting;say(latest);mode='speaking';ready();
      if(opening){opening.opening=true;pending.push(opening);finished=true;processQueue()}else listen()
    };
    ch.connect()
  }catch{if(n===id)end('請用手機預設瀏覽器開啟最新連結，確認筆電還開著。')}
}
function refreshInvite(){
  $('quiet').textContent=invitation?'先不開麥克風':'試聽老公公的問候';
  $('dial').lastElementChild.textContent='打視訊電話';
  $('sub').textContent=invitation?'我在包禮物呢，想聽聽你的願望！':'先聽聽我的聲音，再請家長幫忙撥號吧！'
}
async function demo(){
  if(live)return;
  const n=++id;live=true;mode='opening';app.dataset.mode='call';
  $('duration').textContent='試聽';$('buttons').classList.add('demo');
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
$('pair').querySelector('.x').onclick=()=>$('pair').close();
$('pair').onclose=()=>{$('invitationField').value='';$('badLink').hidden=true};
$('join').onsubmit=e=>{
  e.preventDefault();
  let selected=null;
  try{selected=readInvitation(new URL($('invitationField').value.trim()))}catch{}
  $('invitationField').value='';
  if(!selected){$('badLink').hidden=false;return}
  invitation=selected;$('pair').close();refreshInvite()
};
$('dial').onclick=()=>{$('buttons').classList.remove('demo');start(true)};
$('quiet').onclick=()=>{if(!invitation){demo();return}$('buttons').classList.remove('demo');start(false)};
refreshInvite();
