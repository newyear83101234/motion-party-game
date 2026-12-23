import * as T from 'three';

// 所有模型共用材質與幾何，遊戲進行中只更新位置、角度和可見度。
export function setup(canvas){
  const context=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:true});
  if(!context)return null;
  const renderer=new T.WebGLRenderer({canvas,context,alpha:true,antialias:true});
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.1,5000);
  camera.position.z=2400;
  renderer.setClearColor(0,0);
  scene.add(new T.HemisphereLight(0xfff9f0,0xbad5ff,1.87));
  const sun=new T.DirectionalLight(0xffefd9,2.01);sun.position.set(-4,7,4);scene.add(sun);
  const rim=new T.DirectionalLight(0xfffcfa,2.4);rim.position.set(4,3,-4);scene.add(rim);
  const sphere=new T.SphereGeometry(1,24,16);
  const taper=new T.CylinderGeometry(.86,.7,1,24);
  const mat=new Map();
  function paint(color){
    if(typeof color!=='string')return color;
    if(!mat.has(color))mat.set(color,new T.MeshPhongMaterial({color,shininess:42,specular:0x303039}));
    return mat.get(color);
  }
  function add(parent,obj,x=0,y=0,z=0){
    parent.add(obj);obj.position.set(x,y,z);return obj;
  }
  function group(parent,x=0,y=0,z=0){return add(parent,new T.Group(),x,y,z)}
  function mesh(parent,g,c,x,y,z,w=1,h=w,d=w){
    const obj=add(parent,new T.Mesh(g,paint(c)),x,y,z);
    obj.scale.set(w,h,d);return obj;
  }
  const ball=(p,c,...args)=>mesh(p,sphere,c,...args);
  const ring=(p,c,r,b,x,y,z)=>mesh(p,new T.TorusGeometry(r,b,8,36),c,x,y,z);
  const red='#ec2829', gold='#ffb41c',ivory='#fff8df',brown='#6d321b',dark='#271e33';
  function balloon(colors){
    const out=group(scene), shell=group(out);
    const pts=[],normal=[],rgb=[],faces=[];
    const curve=[[.005,1],[.23,.98],[.5,.91],[.73,.78],[.90,.60],[.985,.37],[1,.12],[.96,-.15],[.85,-.41],[.67,-.65],[.43,-.9],[.235,-1.12],[.2,-1.19]];
    const profile=[];
    for(let i=0;i<curve.length-1;i++){
      const a=curve[Math.max(i-1,0)],b=curve[i],c=curve[i+1],d=curve[Math.min(i+2,curve.length-1)];
      profile.push(b,b.map((n,j)=>(9*n+9*c[j]-a[j]-d[j])/16));
    }
    profile.push(curve[curve.length-1]);
    const swatches=colors.map(c=>new T.Color(c));
    const strips=12,res=8;
    for(let k=0;k<strips;k++){
      const offset=pts.length/3;
      for(let j=0;j<profile.length;j++){
        const [r,y]=profile[j],prev=profile[Math.max(0,j-1)],next=profile[Math.min(profile.length-1,j+1)];
        for(let i=0;i<=res;i++){
          const u=i/res,theta=(k+u-.5)*Math.PI*2/strips;
          const a=Math.sin(theta),b=Math.cos(theta),puff=Math.sin(u*Math.PI);
          const rad=r*(.934+.066*puff);
          pts.push(rad*a,y,rad*b);
          const slope=-.32*Math.cos(Math.PI*u);
          const v=new T.Vector3(a+slope*b,(next[0]-prev[0])/(prev[1]-next[1]),b-slope*a).normalize();
          normal.push(v.x,v.y,v.z);
          const col=swatches[k%2],shade=.78+.22*puff;
          rgb.push(col.r*shade,col.g*shade,col.b*shade);
          if(j>0&&i>0){
            const n=offset+j*(res+1)+i;
            faces.push(n-res-2,n-1,n,n-res-2,n,n-res-1);
          }
        }
      }
    }
    const g=new T.BufferGeometry();
    for(const [name,array] of [['position',pts],['normal',normal],['color',rgb]])g.setAttribute(name,new T.Float32BufferAttribute(array,3));
    g.setIndex(faces);
    const material=new T.MeshPhongMaterial({vertexColors:true,shininess:32,specular:0x242021});
    const body=mesh(shell,g,material,0,0,0);
    ball(shell,colors[0],0,1,0,.19,.06,.19);
    const label=ball(out,'#fff9e8',0,.005,.864,.638,.637,.204);
    ring(out,'#ffbf43',.632,.023,0,.005,.893);
    for(const side of [-1,1]){
      const r=ball(out,brown,side*.178,-1.295,0,.015,.206,.015);
      r.rotation.z=side*.073;
    }
    ball(out,'#9c4c27',0,-1.143,0,.237,.065,.237);
    ring(out,gold,.222,.033,0,-1.094,0).rotation.x=Math.PI/2;
    mesh(out,taper,'#c56625',0,-1.532,0,.245,.238,.245);
    for(const y of [-1.62,-1.55,-1.48,-1.412]){
      ring(out,y===-1.412?'#8c431e':'#f2a336',.194+(y+1.5)*.2,.025,0,y,0).rotation.x=Math.PI/2;
    }
    ball(out,gold,0,-1.49,.218,.058);
    const def=body.material;
    const dim=paint('#9faec2');
    return {out,shell,updateDim(val){
      body.material=val?dim:def;label.material=paint(val?'#c6d4e1':'#fff9e8');
    }};
  }
  const balloons=[['#ff3d48','#ff8173'],['#ff9217','#ffd23c'],['#01bac3','#46e9b6']].map(balloon);

  // 機身座標 +Z 為機頭。螺旋槳、貓頭與機翼分開轉動。
  const aircraft=group(scene),air=group(aircraft),cat=group(air,0,.425,-.13);
  ball(air,red,0,-.05,-.25,.358,.35,.99);
  ball(air,red,0,.21,-1.02,.077,.37,.226).rotation.x=-.35;
  ball(air,ivory,0,.32,-1.05,.08,.058,.213).rotation.x=-.35;
  ball(air,red,0,.02,-.975,.57,.055,.213);
  const wing=ball(air,red,0,-.063,.1,1.39,.094,.32);
  wing.rotation.x=.07;
  for(const s of [-1,1]){
    ball(air,ivory,s*1.02,-.063,.105,.097,.075,.23).rotation.x=.07;
    ball(air,gold,s*1.305,-.063,.1,.109,.05,.127);
    ball(air,'#4d4050',s*.245,-.38,.16,.024,.166,.024).rotation.z=.24*s;
    ball(air,dark,s*.27,-.533,.16,.068,.138,.133);
    ball(air,red,s*.27,-.475,.17,.105,.105,.17);
    ball(air,ivory,s*.267,.216,.12,.092,.078,.10);
  }
  ball(air,ivory,0,-.045,.394,.3,.29,.145);
  ball(air,red,0,-.045,.448,.277,.27,.18);
  ring(air,gold,.237,.028,0,-.046,.541);
  ball(air,dark,0,-.045,.592,.197,.195,.089);
  const prop=group(air,0,-.046,.68);
  for(let n=0;n<3;n++){
    const blade=group(prop);blade.rotation.z=n*2.0944;
    ball(blade,'#485168',0,.277,0,.066,.26,.027).rotation.y=-.33;
    ball(blade,gold,0,.479,0,.048,.062,.024);
  }
  ball(prop,gold,0,0,.045,.133,.133,.133);
  ball(cat,'#ff9e35',0,.038,0,.344,.302,.296);
  for(const s of [-1,1]){
    const ear=group(cat,.213*s,.237,-.024);ear.rotation.z=-.42*s;
    const cone=new T.ConeGeometry(.143,.294,16);
    mesh(ear,cone,'#eb781c',0,.057,0,1,1,.66);
    mesh(ear,cone,'#ff9895',0,.065,.036,.67,.74,.62);
    ball(cat,ivory,s*.092,-.04,.151,.194,.18,.144);
    ball(cat,dark,s*.145,.04,.248,.04,.058,.03);
    ball(cat,'#ffffff',s*.145-.009,.064,.277,.012);
    ball(cat,'#f7836e',s*.213,-.024,.212,.041,.019,.016);
    const lens=group(cat,s*.11,.235,.186);lens.rotation.x=-.535;
    lens.rotation.y=s*.23;
    ball(lens,brown,0,0,0,.127,.101,.047);
    ball(lens,gold,0,0,.013,.113,.093,.049);
    ball(lens,'#1687b5',0,0,.03,.09,.075,.043);
    ball(lens,'#abe7ff',-.022,.014,.069,.04,.016,.008).rotation.z=.52;
    ball(cat,brown,s*.256,.172,.076,.044,.054,.147).rotation.y=s*-.44;
  }
  ball(cat,'#5c2a1a',0,.005,.303,.027,.017,.012);
  ball(cat,'#8f2b26',0,-.061,.282,.047,.035,.019);
  ball(cat,'#ff8164',0,-.075,.301,.023,.01,.007);
  ball(cat,brown,0,.228,.209,.074,.023,.042);
  ball(air,gold,0,.224,-.155,.31,.067,.294);
  const scarf=ball(air,gold,-.27,.242,-.51,.081,.04,.39);scarf.rotation.y=.57;
  const band=new T.TorusGeometry(.46,.008,6,42);
  const haze=new T.MeshBasicMaterial({color:0xfffdde,transparent:true,opacity:.24,depthWrite:false});
  mesh(prop,band,haze,0,0,0);
  let width=1,height=1;
  return {
    resize(w,h){
      if(!w||!h)return;
      width=w;height=h;
      renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.8,Math.sqrt(2400000/(w*h))));
      renderer.setSize(width,height,false);
      Object.assign(camera,{left:-width/2,right:width/2,top:height/2,bottom:-height/2});
      camera.updateProjectionMatrix();
    },
    draw(points,pose,t){
      for(const [i,q] of points.entries()){
        const b=balloons[i];
        b.out.visible=q.size>.001;
        if(!b.out.visible)continue;
        b.out.position.set(q.x-width/2,height/2-q.y,0);b.out.scale.setScalar(q.w*.5*q.size);
        b.shell.rotation.y=.22*Math.sin(t*.95+i*1.5);
        b.out.rotation.z=.04*Math.sin(t*1.8+i*2.3);
        b.updateDim(q.dim);
      }
      aircraft.position.set(pose.x-width/2,height/2-pose.y,520);
      aircraft.scale.setScalar(pose.w/2.75);
      const turn=pose.progress>0?Math.sin(Math.PI*pose.progress):0;
      air.rotation.order='ZXY';
      air.rotation.y=.36+.14*Math.sin(t*1.35)+turn*(pose.bank<0?-2.95:2.95);
      air.rotation.x=.23+Math.sin(t*2.7)*.045+turn*.21;
      air.rotation.z=.058*Math.sin(t*1.86)-pose.bank;
      cat.rotation.y=-.24+Math.sin(t*1.35)*.062;
      cat.rotation.z=.072*Math.sin(t*1.42);
      prop.rotation.z=-t*(pose.boost?33:16);
      scarf.rotation.x=.21*Math.sin(t*9);
      renderer.render(scene,camera);
    }
  };
}
