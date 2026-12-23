"use strict";
const Band = (() => {
  let ac,bus,mute=false,timer,beat=0,next=0;
  try{mute=localStorage.getItem('meowFlight.mute')==='1'}catch{}
  function unlock(){
    if(mute)return;
    try{
      if(!ac){
        ac=new (window.AudioContext||window.webkitAudioContext)();
        bus=ac.createGain(); bus.gain.value=.56; bus.connect(ac.destination);
      }
      if(ac.state!=='running')ac.resume().catch(()=>{});
    }catch{}
  }
  function tone(f,len=.15,vol=.12,delay=0,wave='sine',slide=0){
    if(!ac||!bus||mute||document.hidden)return;
    const t=ac.currentTime+delay, osc=ac.createOscillator(), amp=ac.createGain();
    osc.type=wave; osc.frequency.setValueAtTime(f,t);
    if(slide)osc.frequency.exponentialRampToValueAtTime(slide,t+len*.88);
    amp.gain.setValueAtTime(.0001,t);
    amp.gain.linearRampToValueAtTime(vol,t+.009);
    amp.gain.exponentialRampToValueAtTime(.0001,t+len);
    osc.connect(amp); amp.connect(bus); osc.start(t); osc.stop(t+len+.02);
    osc.onended=()=>{amp.disconnect(); osc.disconnect()};
  }
  function tune(notes,step=.08,len=.3,vol=.16){
    notes.forEach((f,i)=>{tone(f,len,vol,step*i);tone(f*2,len*.55,vol*.21,step*i)});
  }
  function sound(name,chain=0){
    if(mute)return;
    if(name==='start'){tune([392,523,659,784],.061);tone(105,.39,.12,0,'triangle',520)}
    if(name==='tap')tone(540,.115,.14,0,'sine',790);
    if(name==='miss'){tone(350,.22,.105,0,'triangle',240);tone(293,.18,.08,.1,'sine',240)}
    if(name==='hint')tune([659,784],.1,.25,.1);
    if(name==='right'||name==='boost'){
      const key=[1,1.125,1.25,1.335,1.5,1.68][Math.max(0,chain-1)%6];
      tone(260,.21,.12,0,'sine',830);
      tune([523*key,659*key,784*key],.055,.31,.13);
      if(name==='boost')tune([880,1047,1319,1568],.085,.32,.12);
      tone(90,.5,.15,.07,'triangle',300);
    }
    if(name==='win')tune([523,659,784,1047,784,1047,1319],.105,.56,.18);
  }
  // 以音訊時鐘預排短音，切頁、靜音或暫停時即停止。
  const chords=[[130.81,329.63,392,523.25],[98,293.66,392,493.88],[110,329.63,440,523.25],[87.31,261.63,349.23,440]];
  function tick(){
    if(!ac||mute||document.hidden||ac.state!=='running')return;
    if(next<ac.currentTime)next=ac.currentTime+.01;
    while(next<ac.currentTime+.16){
      const d=next-ac.currentTime,c=chords[Math.floor(beat/8)%4],p=beat%8;
      if(p===0||p===4)tone(c[0]*(p===4?1.5:1),.36,.065,d,'triangle');
      if(p===2||p===6){tone(c[1],.18,.038,d);tone(c[2],.17,.031,d+.018)}
      if(beat%16===7||beat%16===9||beat%16===12)tone(c[3],.24,.033,d);
      next+=.234375; beat++;
    }
  }
  function music(on){
    clearInterval(timer);
    if(!on||mute||!ac)return;
    beat=0;next=ac.currentTime+.5;timer=setInterval(tick,90);
  }
  function toggle(playing){
    mute=!mute;
    try{localStorage.setItem('meowFlight.mute',mute?'1':'0')}catch{}
    if(!mute)unlock();
    if(bus)bus.gain.setTargetAtTime(mute?0:.56,ac.currentTime,.01);
    music(playing);sound('tap');
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden && ac)ac.suspend().catch(()=>{});
  });
  return {toggle,music,sound,unlock,muted:()=>mute};
})();
