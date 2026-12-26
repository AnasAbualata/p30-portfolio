import {shaders} from './studio.js'
const find=id=>document.getElementById(id)
const viewer=find('model'),canvas=viewer.querySelector('canvas'),slider=find('spread')
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const ease=t=>(t=clamp(t,0,1),t*t*(3-2*t))
const fail=err=>{console.error(err);find('loading').hidden=true;find('fail').hidden=false;find('fail').querySelector('button').disabled=false}
import {labels} from './details.js'
const intro=find('intro'),motion=find('motion')
let playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
function playback(){
 motion.textContent=playing?'Ⅱ':'▶'
 motion.setAttribute('aria-label',playing?'Pause animation':'Play animation')
 if(playing)intro.play().catch(()=>{playing=false;playback()})
 else intro.pause()
}
motion.onclick=()=>{playing=!playing;playback()}
playback()
new IntersectionObserver(([entry])=>{if(entry.isIntersecting)playback();else intro.pause()}).observe(intro)

async function start(){
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,premultipliedAlpha:false})
 if(!gl)throw Error('WebGL 2')
 canvas.onwebglcontextlost=fail
 const program=gl.createProgram()
 shaders.forEach((src,i)=>{
  const shader=gl.createShader(i?gl.FRAGMENT_SHADER:gl.VERTEX_SHADER)
  gl.shaderSource(shader,src);gl.compileShader(shader)
  if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader))
  gl.attachShader(program,shader)
 })
 gl.linkProgram(program)
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program))
 gl.useProgram(program)
 const loc=name=>gl.getUniformLocation(program,name)
 const images=[0,1].map(i=>{const im=new Image();im.src='tex'+i+'.png';return im})
 const [[parts,paint,metal],buffer]=await Promise.all([
  fetch('groups.json').then(r=>r.json()),
  fetch('phone.bin').then(r=>new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
  ...images.map(im=>im.decode())
 ])
 images.forEach((im,i)=>{
  gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,im)
  for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE)
  gl.generateMipmap(gl.TEXTURE_2D);gl.uniform1i(loc(i?'oled':'crystal'),i)
 })
 gl.uniform4fv(loc('paint[0]'),paint); gl.uniform2fv(loc('metal[0]'),metal)
 gl.uniform1f(loc('time'),5.7);gl.uniform1f(loc('lum'),1.12)
 let offset=0
 for(const part of parts){
  const [,,,nv,ni]=part
  part.vao=gl.createVertexArray();gl.bindVertexArray(part.vao)
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER,new Int16Array(buffer,offset,nv*9),gl.STATIC_DRAW)
  offset+=nv*18+2*(nv%2)
  for(const [n,count,at] of [['pos',3,0],['norm',3,6],['matid',1,12],['tex',2,14]]){
   const a=gl.getAttribLocation(program,n)
   gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,count,gl.SHORT,false,18,at)
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer())
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint32Array(buffer,offset,ni),gl.STATIC_DRAW)
  offset+=ni*4
 }
 if(offset!==buffer.byteLength)throw Error('Model length')
 gl.enable(gl.DEPTH_TEST);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA)
 const shift=loc('shift'),rot=loc('R'),span=loc('span'),aspect=loc('aspect'),center=loc('center')
 const anchor=loc("anchor");let px=0,py=0;let yaw=-.45,pitch=-.14,zoom=1,f=0,frame=0,animation=0
 const catalog=find('catalog'),caption=find('caption'),trace=find('trace'),back=find('back'),light=find('light'),travel=find('travel')
 const pen=light.getContext('2d'),pick=loc('pick'),rail=viewer.querySelector('.rail')
 const optical=k=>k>=60&&k<=68
 const idOf=p=>optical(p[0])?59:p[0]
 const ids=[...new Set(parts.map(idOf))].sort((a,b)=>a-b)
 const subids=[...new Set(parts.filter(p=>optical(p[0])).map(p=>p[5]))].sort((a,b)=>a-b)
 const ar=()=>document.documentElement.lang==='ar'
 const tr=(en,arabic)=>ar()?arabic:en
 let selected=0,scope=false,rays=false,beamFrame=0,stored,scopePose,box,origin
 const pose=()=>[yaw,pitch,zoom,px,py,f]
 function restore(p){[yaw,pitch,zoom,px,py,f]=p;slider.value=f*100}
 function home(){restore(scope?[.06,-1.22,1,0,0,0]:[-.45,-.14,1,0,0,0])}
 function info(){
  const k=selected|| (scope?59:0)
  const options=scope?subids:ids
  catalog.replaceChildren(new Option(scope?tr('Camera parts','أجزاء الكاميرا'):tr('Choose a component','اختر قطعة'),0),...options.map(i=>new Option(labels[i].split('|')[+ar()],i)))
  catalog.value=selected
  back.hidden=!k;back.textContent=scope&&selected?tr('Camera','الكاميرا'):tr('Whole phone','الهاتف كاملًا')
  find('scope').hidden=scope;trace.hidden=!scope||!!selected
  trace.textContent=rays?tr('Explore lenses','استكشف العدسات'):tr('Trace light','تتبّع الضوء')
  caption.hidden=!k
  if(k){
   const t=labels[k].split('|')
   Array.from(caption.children).forEach((el,i)=>el.textContent=t[i*2+Number(ar())])
  }
  rail.hidden=!!selected||rays
  viewer.classList.toggle('scope',scope)
  viewer.classList.toggle('focused',!!k)
  find('beam').hidden=!rays
  if(rays)beamText()
  refresh()
 }
 function choose(k){
  cancelAnimationFrame(animation)
  if(!scope&&!selected)stored=pose()
  if(k===59&&!scope){
   scope=true;selected=0;home()
  }else if(k){
   if(scope&&!selected)scopePose=[pose(),rays,travel.value]
   rays=false;stop()
   selected=k
   const group=parts.filter(p=>scope?p[5]===k:idOf(p)===k)
   const lo=[0,1,2].map(i=>Math.min(...group.map(p=>p[6][i])))
   const hi=[0,1,2].map(i=>Math.max(...group.map(p=>p[7][i])))
   origin=lo.map((v,i)=>(v+hi[i])/2);box=hi.map((v,i)=>v-lo[i])
   restore([scope?-.65:[20,21,22,41,42,43].includes(k)?2.86:-.36,scope?-1.05:-.22,1,0,0,0])
  }else if(scope&&selected){
   selected=0;restore(scopePose[0]);rays=scopePose[1];travel.value=scopePose[2]
  }else{
   stop();scope=rays=false;selected=0;restore(stored)
  }
  info()
 }
 catalog.onchange=()=>choose(+catalog.value)
 back.onclick=()=>choose(0)
 find('scope').onclick=()=>choose(59)
 function deepLink(){
  if(location.hash!=='#periscope')return
  if(scope&&selected)choose(0)
  if(!scope)choose(59)
  if(!rays)trace.click()
  viewer.scrollIntoView({behavior:'instant'})
 }
 window.addEventListener('hashchange',deepLink)
 new MutationObserver(info).observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
 function beamText(){
  const t=+travel.value
  find('runBeam').textContent=beamFrame?tr('Pause','إيقاف مؤقت'):t===1000?tr('Replay','إعادة'):tr('Play','تشغيل')
  find('step').textContent=(t<340?tr('Incoming parallel rays','أشعة متوازية تدخل المنشور'):t<610?tr('Prism · reflected through 90°','المنشور · يغيّر اتجاه الضوء 90°'):t<1000?tr('Lens group · focusing','العدسات · تجميع الأشعة'):tr('Focus on the sensor','تلتقي الأشعة على المستشعر'))+tr(' — simplified equivalent lens model',' — تمثيل مبسّط بعدسة مكافئة')
 }
 function stop(){cancelAnimationFrame(beamFrame);beamFrame=0}
 function play(){
  if(beamFrame){stop();beamText();return}
  if(+travel.value===1000)travel.value=0
  const start=performance.now()-travel.value*6
  function tick(now){
   travel.value=clamp((now-start)/6,0,1000)
   beamFrame=+travel.value<1000?requestAnimationFrame(tick):0
   beamText();refresh()
  }
  beamFrame=requestAnimationFrame(tick)
 }
 find('runBeam').onclick=play
 travel.oninput=()=>{stop();beamText();refresh()}
 trace.onclick=()=>{
  cancelAnimationFrame(animation);stop();rays=!rays;home()
  if(rays){
   pitch=-1.43;yaw=.015;travel.value=matchMedia('(prefers-reduced-motion:reduce)').matches?1000:0
   if(!+travel.value)play()
  }
  info()
 }
 function drawBeam(matrix,mid,width){
  const w=light.width,h=light.height
  const project=(x,y,z)=>{
   const point=[x-mid[0],y-mid[1],z-mid[2]]
   const dot=i=>point.reduce((v,p,j)=>v+p*matrix[3*j+i],0)
   return [(px+.5)*w+dot(0)*w/width,(.5-py)*h-dot(1)*w/width]
  }
  const t=travel.value/1000
  pen.lineCap='round';pen.lineJoin='round'
  pen.shadowColor='#ffae29';pen.shadowBlur=9
  for(const d of [-1.06,0,1.06]){
   const a=project(-21.95+d,41.14,12),b=project(-21.95+d,41.14,.12-d)
   const c=project(-14.62,41.14,.12-d),end=project(-6.33,41.14,.12)
   let head=a
   pen.beginPath();pen.moveTo(...a)
   for(const [p,q,l,r] of [[a,b,0,.34],[b,c,.34,.61],[c,end,.61,1]]){
    if(t<l)break
    head=p.map((x,j)=>x+(q[j]-x)*clamp((t-l)/(r-l),0,1));pen.lineTo(...head)
   }
   pen.strokeStyle='#ffb63c99';pen.lineWidth=5;pen.stroke()
   pen.strokeStyle='#fff7c2';pen.lineWidth=1.7;pen.stroke()
   pen.beginPath();pen.arc(...head,3.6,0,Math.PI*2);pen.fillStyle='#fff8d8';pen.fill()
  }
 }
 function probe(e){
  if(selected||(!scope&&f<.04))return
  const rect=canvas.getBoundingClientRect()
  const x=Math.floor((e.clientX-rect.left)*canvas.width/rect.width)
  const y=canvas.height-1-Math.floor((e.clientY-rect.top)*canvas.height/rect.height)
  if(x<0||y<0||x>=canvas.width||y>=canvas.height)return
  const pixel=new Uint8Array(4)
  render(true);gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  const k=pixel[0]
  if((scope?subids:ids).includes(k))choose(k)
  render()
 }

 function render(test=false){
  const picking=test===true
  frame=0
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const dpi=Math.min(1.7,devicePixelRatio,1800/w)
  if(canvas.width!==Math.round(w*dpi)||canvas.height!==Math.round(h*dpi)){
   canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi)
  }
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.depthMask(true);gl.disable(gl.BLEND);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const a=yaw-(scope?0:.67*ease(f/.8)),c=Math.cos(a),s=Math.sin(a),u=Math.cos(pitch),v=Math.sin(pitch)
  const matrix=[c,-s*v,s*u,0,u,v,-s,-c*v,c*u]
  gl.uniformMatrix3fv(rot,false,matrix)
  gl.uniform2f(anchor,px,py);gl.uniform1f(aspect,w/h)
  const lid=ease(f/.43),split=ease((f-.31)/.69)
  let mid=[0,-5*f,13*f],width=Math.max((201+45*f)*w/h,136+107*ease(f/.8))
  if(scope){
   mid=[-13.9,41.14,rays?4:7*lid];width=Math.max(33+14*split,(rays?20:17+11*lid)*w/h)
  }
  if(selected){
   mid=origin
   const dim=i=>box.reduce((sum,d,j)=>sum+d*Math.abs(matrix[3*j+i]),0)
   width=Math.max(dim(0),dim(1)*w/h,Math.hypot(...box)*.45)*1.31
  }
  width/=zoom
  gl.uniform1f(span,width);gl.uniform3fv(center,mid)
  if(light.width!==canvas.width||light.height!==canvas.height){light.width=canvas.width;light.height=canvas.height}
  pen.clearRect(0,0,light.width,light.height)
  if(rays&&!picking)drawBeam(matrix,mid,width)
  gl.uniform1f(pick,0)
  let glass=false
  for(const part of parts){
   const [k,transparent,[x,y,z],,count]=part
   const sub=part[5]
   if(scope&&!optical(k))continue
   if(selected&&(scope?sub:idOf(part))!==selected)continue
   if(rays&&(sub===68||sub===91))continue
   if(picking)gl.uniform1f(pick,scope?sub:idOf(part))
   if(transparent&&!glass&&!picking){glass=true;gl.enable(gl.BLEND);gl.depthMask(false)}
   const [b,e]=k===80?[.035,.67]:[73,74,75,76].includes(k)?[.14,.75]:[57,58].includes(k)?[.21,.78]:[20,21,22,30,31].includes(k)?[.19,.86]:[.28,.93]
   const t=ease((f-b)/(e-b)),side=(k>=50&&k<=52||k>=60&&k<=68)?ease((t-.26)/.74):t
   if(scope||selected){
    let dx=0,dy=0,dz=0
    if(!selected){
     if(sub===68)dz=15*lid
     else if(sub===91){dy=-5*lid;dz=-4*lid}
     else if(sub!==60){
      dz=6*split
      dx=split*(sub===61?-6:sub===63?6.5:sub<=85?(sub-83)*1.55:(sub-87.5)*1.55)
     }
    }
    gl.uniform3f(shift,dx,dy,dz)
   }else gl.uniform3f(shift,x*side,y*side,z*t)
   gl.bindVertexArray(part.vao);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0)
  }
 }
 function refresh(){if(!frame)frame=requestAnimationFrame(render)}
 function scale(r,x=0,y=0){const old=zoom;zoom=clamp(zoom*r,.5,5);px=x+(px-x)*zoom/old;py=y+(py-y)*zoom/old;refresh()}
 function pan(dx,dy){px=clamp(px+dx/canvas.clientWidth,-zoom/2,zoom/2);py=clamp(py-dy/canvas.clientHeight,-zoom/2,zoom/2);refresh()}
 canvas.oncontextmenu=e=>e.preventDefault()
 function rotate(x,y){yaw-=x;pitch=clamp(pitch+y,-1.56,1.56);refresh()}
 function move(target){
  cancelAnimationFrame(animation)
  const from=f,begin=performance.now(),duration=matchMedia('(prefers-reduced-motion:reduce)').matches?0:1500*Math.abs(target-f)
  function tick(now){
   const t=duration?clamp((now-begin)/duration,0,1):1
   f=from+(target-from)*t;slider.value=Math.round(f*100);refresh()
   if(t<1)animation=requestAnimationFrame(tick)
  }
  tick(begin)
 }
 slider.oninput=()=>{cancelAnimationFrame(animation);f=slider.valueAsNumber/100;refresh()}
 find('openModel').onclick=()=>move(1);find('closeModel').onclick=()=>move(0)
 find('reset').onclick=()=>{if(selected){zoom=1;px=py=0;yaw=scope?-.65:-.36;pitch=scope?-1.05:-.22;refresh()}else{home();refresh()}}
 find('plus').onclick=()=>scale(1.25);find('minus').onclick=()=>scale(.8)
 let tap=null;const pointers=new Map()
 const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)}
 canvas.onpointerdown=e=>{tap=(!pointers.size&&!e.button&&!e.shiftKey)?e:null;canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)}
 canvas.onpointermove=e=>{
  if(tap&&Math.hypot(tap.x-e.x,tap.y-e.y)>6)tap=null
  const prev=pointers.get(e.pointerId)
  if(!prev)return
  const before=pointers.size===2?distance():0
  pointers.set(e.pointerId,e)
  if(pointers.size===1&&(e.shiftKey||e.buttons===2))pan(e.x-prev.x,e.y-prev.y)
  else if(pointers.size===1)rotate((e.x-prev.x)*.011,(e.y-prev.y)*.011)
  else if(before>2){scale(distance()/before);pan((e.x-prev.x)/2,(e.y-prev.y)/2)}
 }
 canvas.onlostpointercapture=canvas.onpointercancel=e=>{tap=null;pointers.delete(e.pointerId)}
 canvas.onpointerup=e=>{pointers.delete(e.pointerId);if(tap&&tap.pointerId===e.pointerId)probe(e);tap=null}
 canvas.addEventListener('wheel',e=>{e.preventDefault();scale(Math.exp(clamp(-e.deltaY*.0016,-.4,.4)),e.offsetX/canvas.clientWidth-.5,.5-e.offsetY/canvas.clientHeight)},{passive:false})
 canvas.onkeydown=e=>{
  const keys={ArrowRight:()=>rotate(.18,0),ArrowLeft:()=>rotate(-.18,0),ArrowUp:()=>rotate(0,-.15),ArrowDown:()=>rotate(0,.15),'+':()=>scale(1.25),'-':()=>scale(.8)}
  if(keys[e.key]){e.preventDefault();keys[e.key]()}
 }
 render()
 if(gl.getError())throw Error('Draw failed')
 new ResizeObserver(refresh).observe(canvas)
 find('loading').hidden=true
 viewer.querySelectorAll('button:not(#expand),input').forEach(b=>b.disabled=false);catalog.disabled=false;info();viewer.dataset.ready='true';deepLink()
}
find('expand').onclick=()=>{const large=viewer.classList.toggle('large');find('expand').textContent=large?'×':'⛶';find('expand').setAttribute('aria-label',large?'Exit full screen':'Full screen')}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer.classList.contains('large'))find('expand').click()})
const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();start().catch(fail)}},{rootMargin:'150px'})
viewer.querySelectorAll('button:not(#expand),input').forEach(b=>b.disabled=true);if(location.hash==='#periscope'){viewer.scrollIntoView({behavior:'instant'})}
observer.observe(viewer)
