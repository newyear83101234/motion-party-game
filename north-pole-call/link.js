'use strict';
// The fragment is removed before users navigate away. It is never an HTTP parameter.
function readInvitation(from=location){
  const part=from.hash.slice(1);
  if(from===location&&part)history.replaceState(null,'',location.pathname);
  if(from!==location && !(from.protocol==='https:'&&
    ((from.origin===location.origin && from.pathname===location.pathname)||
      /^[a-z0-9-]+\.trycloudflare\.com$/.test(from.hostname))))return null;
  const m=/^(?:([a-z0-9-]{3,120})\.)?([A-Za-z0-9_-]{43})$/.exec(part);
  if(!m)return null;
  const host=m[1]?m[1]+'.trycloudflare.com':from.host;
  const local=from.hostname==='127.0.0.1'&&!m[1];
  if(!local&&!/^[a-z0-9-]+\.trycloudflare\.com$/.test(host))return null;
  const bits=atob(m[2].replaceAll('-','+').replaceAll('_','/')+'=');
  return {url:(local?'ws://':'wss://')+host+'/call',raw:Uint8Array.from(bits,c=>c.charCodeAt(0))}
}
let invitation=readInvitation();
// Following another invitation in the same tab may change only the fragment.
window.addEventListener('hashchange',()=>{
  if(typeof end==='function')end('已切換通話連結，請重新撥打。');
  invitation=readInvitation();
  if(typeof refreshInvite==='function')refreshInvite();
});
const utf8=new TextEncoder(),readText=new TextDecoder();
function joinBytes(...arr){
  const r=new Uint8Array(arr.reduce((n,b)=>n+b.length,0));
  let p=0;for(const b of arr){r.set(b,p);p+=b.length}
  return r
}
function delay(ms,value){return new Promise(resolve=>setTimeout(resolve,ms,value))}
class FamilyCall{
  constructor(){
    this.readyState='connecting';this.closed=false;this.rtc=null;this.direct=null;
    this.tx=0;this.rx=0;this.incoming=Promise.resolve();this.outgoing=Promise.resolve();
    this.deadline=setTimeout(()=>this.fail(),23000)
  }
  fail(msg){
    if(this.closed)return;
    this.close();this.onclose?.(msg)
  }
  close(){
    if(this.closed)return;
    this.closed=true;this.readyState='closed';
    clearTimeout(this.deadline);clearInterval(this.heartbeat);
    this.ws?.close();this.rtc?.close();this.rtc=null;this.direct=null;
  }
  async localOffer(){
    if(typeof RTCPeerConnection!=='function')return '';
    try{
      const p=this.rtc=new RTCPeerConnection({iceServers:[]});
      this.direct=p.createDataChannel('wishes',{ordered:true});
      this.direct.binaryType='arraybuffer';
      this.localReady=new Promise(resolve=>{
        this.direct.onopen=()=>resolve(true);
        p.onconnectionstatechange=()=>{if(p.connectionState==='failed')resolve(false)}
      });
      await p.setLocalDescription(await p.createOffer());
      if(p.iceGatheringState!=='complete')await Promise.race([
        delay(850),new Promise(resolve=>{p.onicegatheringstatechange=()=>{
          if(p.iceGatheringState==='complete')resolve()
        }})]);
      return p.localDescription.sdp
    }catch{return ''}
  }
  async connect(){
    try{
      this.offer=Promise.race([this.localOffer(),delay(1350,'')]);
      this.key=await crypto.subtle.importKey('raw',invitation.raw,'AES-GCM',false,['encrypt','decrypt']);
      if(this.closed)return;
      const ws=this.ws=new WebSocket(invitation.url);
      ws.binaryType='arraybuffer';
      ws.onmessage=e=>{
        this.incoming=this.incoming.then(()=>this.parse(e.data)).catch(()=>this.fail())
      };
      ws.onerror=ws.onclose=()=>this.fail()
    }catch{this.fail()}
  }
  params(iv,fromServer){
    const seq=new Uint8Array(5);
    seq[0]=fromServer?1:0;
    new DataView(seq.buffer).setUint32(1,fromServer?this.rx++:this.tx++);
    return {name:'AES-GCM',iv,additionalData:joinBytes(this.context,seq)}
  }
  emit(bytes){
    this.outgoing=this.outgoing.then(async()=>{
      if(this.closed)return;
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const ct=await crypto.subtle.encrypt(this.params(iv,false),this.key,bytes);
      if(!this.closed)this.ws.send(joinBytes(iv,new Uint8Array(ct)))
    }).catch(()=>this.fail());
    return this.outgoing
  }
  send(data){
    if(this.readyState!=='open')return;
    if(this.local){
      try{this.direct.send(data)}catch{this.fail()}
    }else{
      const text=typeof data==='string';
      this.emit(joinBytes(new Uint8Array([text?84:66]),text?utf8.encode(data):new Uint8Array(data)))
    }
  }
  async parse(frame){
    if(this.closed)return;
    const bytes=new Uint8Array(frame);
    if(!this.context){
      if(bytes.length!==32)throw Error();
      this.context=bytes;
      const salt=crypto.getRandomValues(new Uint8Array(16));
      const session=Array.from(salt,c=>c.toString(16).padStart(2,'0')).join('');
      await this.emit(utf8.encode(JSON.stringify({v:2,session,offer:await this.offer})));
      this.context=joinBytes(bytes,salt);
      return
    }
    if(bytes.length>24576||bytes.length<29)throw Error();
    const payload=new Uint8Array(await crypto.subtle.decrypt(this.params(bytes.slice(0,12),true),this.key,bytes.subarray(12)));
    if(this.closed)return;
    if(this.readyState==='open'){
      if(!this.local)this.onmessage?.({data:payload[0]===84?readText.decode(payload.subarray(1)):payload.slice(1).buffer});
      return
    }
    const r=JSON.parse(readText.decode(payload));
    if(r.busy){this.fail('另一通電話還在進行，掛斷後就能再撥喔。');return}
    if(typeof r.answer==='string'){
      let connected=false;
      if(r.answer&&this.rtc){
        try{
          await this.rtc.setRemoteDescription({type:'answer',sdp:r.answer});
          connected=await Promise.race([this.localReady,delay(2000,false)])
        }catch{}
      }
      if(this.closed)return;
      await this.emit(utf8.encode(connected?'local':'remote'));return
    }
    if(typeof r.local!=='boolean')throw Error();
    this.local=r.local;
    if(this.local){
      if(this.direct?.readyState!=='open')throw Error();
      this.direct.onmessage=e=>this.onmessage?.(e);
      this.direct.onclose=()=>this.fail()
    }else{
      this.rtc?.close();this.rtc=null;this.direct=null
    }
    this.heartbeat=setInterval(()=>this.emit(utf8.encode('keep')),16000);
    clearTimeout(this.deadline);
    this.readyState='open';this.onopen?.()
  }
}
