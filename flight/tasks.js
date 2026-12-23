"use strict";
const Tasks = (() => {
  function integer(a,b){return a+Math.floor(Math.random()*(b-a+1))}
  function shuffle(items){
    const list=items.slice();
    for(let j=list.length-1;j>0;j--){
      const i=integer(0,j);
      [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
  }
  function deck(mode){
    const used=new Set(), rounds=[], mix=[];
    for(let n=0;n<5;n++)mix.push(...shuffle(['add','sub']));
    for(let i=0;i<10;i++){
      const add=(mode==='mix'?mix[i]:mode)==='add';
      const pool=[];
      if(add){
        // 先練一位數，後段加入需要湊十的題目。
        const [min,max]=i<2?[2,10]:i<4?[11,20]:i<6?[17,32]:[29,50];
        for(let sum=min;sum<=max;sum++){
          for(let a=1;a<=sum/2;a++){
            const b=sum-a,key='+'+a+','+b;
            if(used.has(key) || i>=8 && a%10+b%10<10)continue;
            pool.push({a,b,add,key,value:sum});
          }
        }
      }else{
        for(let a=i<2?1:6;a<=(i<2?6:10);a++){
          for(let b=1;b<=a;b++){
            const key='-'+a+','+b;
            if(used.has(key)|| (i>=8&&a!==10))continue;
            pool.push({a,b,add,key,value:a-b});
          }
        }
      }
      const candidates=pool.filter(q=>q.value!==rounds.at(-1)?.value);
      const source=candidates.length?candidates:pool;
      const q=source[integer(0,source.length-1)];
      if(q.add && Math.random()<.7)[q.a,q.b]=[q.b,q.a];
      used.add(q.key);
      rounds.push(q);
    }
    return rounds;
  }
  function options(q){
    const min=q.add?1:0,max=q.add?50:10;
    const choices=[q.value];
    const offsets=q.add&&q.value>12?[1,-1,2,-2,3,-3,5,-5,-10,10]:[1,-1,2,-2,3,-3];
    for(const offset of shuffle(offsets)){
      const n=q.value+offset;
      if(n<min || n>max)continue;
      choices.push(n);
      if(choices.length===3)break;
    }
    return shuffle(choices);
  }
  return {deck,options,shuffle};
})();
if(typeof module!=="undefined")module.exports=Tasks;
