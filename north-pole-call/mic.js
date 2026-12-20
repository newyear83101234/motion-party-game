class Listening extends AudioWorkletProcessor{
  constructor(){
    super();this.part=new Float32Array(2048);this.used=0;
    this.port.onmessage=e=>{this.live=e.data;this.used=0}
  }
  process(inputs){
    const src=inputs[0][0];
    if(this.live&&src){
      for(let i=0;i<src.length;i++){
        this.part[this.used++]=src[i];
        if(this.used===this.part.length){this.port.postMessage(this.part);this.used=0}
      }
    }
    return true;
  }
}
registerProcessor('listening',Listening);
