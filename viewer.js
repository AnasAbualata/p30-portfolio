import {shaders} from './gpu.js'
const find=id=>document.getElementById(id)
const viewer=find('model'),canvas=viewer.querySelector('canvas'),slider=find('spread')
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const ease=t=>(t=clamp(t,0,1),t*t*(3-2*t))
const fail=err=>{console.error(err);find('loading').hidden=true;find('fail').hidden=false;find('fail').querySelector('button').disabled=false}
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
  fetch('parts.json').then(r=>r.json()),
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
 function render(){
  frame=0
  const w=canvas.clientWidth,h=canvas.clientHeight
  if(!w||!h)return
  const dpi=Math.min(1.7,devicePixelRatio,1800/w)
  if(canvas.width!==Math.round(w*dpi)||canvas.height!==Math.round(h*dpi)){
   canvas.width=Math.round(w*dpi);canvas.height=Math.round(h*dpi)
  }
  gl.viewport(0,0,canvas.width,canvas.height)
  gl.depthMask(true);gl.disable(gl.BLEND);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
  const a=yaw-.67*ease(f/.8),c=Math.cos(a),s=Math.sin(a),u=Math.cos(pitch),v=Math.sin(pitch)
  gl.uniformMatrix3fv(rot,false,[c,-s*v,s*u,0,u,v,-s,-c*v,c*u])
  gl.uniform2f(anchor,px,py);gl.uniform1f(aspect,w/h)
  gl.uniform1f(span,Math.max((201+45*f)*w/h,136+107*ease(f/.8))/zoom)
  gl.uniform3f(center,0,-5*f,13*f)
  let glass=false
  for(const part of parts){
   const [k,transparent,[x,y,z],,count]=part
   if(transparent&&!glass){glass=true;gl.enable(gl.BLEND);gl.depthMask(false)}
   const [b,e]=k===80?[.035,.67]:[73,74,75,76].includes(k)?[.14,.75]:[57,58].includes(k)?[.21,.78]:[20,21,22,30,31].includes(k)?[.19,.86]:[.28,.93]
   const t=ease((f-b)/(e-b)),side=(k>=50&&k<=52||k>=60&&k<=68)?ease((t-.26)/.74):t
   gl.uniform3f(shift,x*side,y*side,z*t)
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
 find('reset').onclick=()=>{px=py=0;zoom=1;yaw=-.45;pitch=-.14;move(0)}
 find('plus').onclick=()=>scale(1.25);find('minus').onclick=()=>scale(.8)
 const pointers=new Map()
 const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)}
 canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)}
 canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId)
  if(!prev)return
  const before=pointers.size===2?distance():0
  pointers.set(e.pointerId,e)
  if(pointers.size===1&&(e.shiftKey||e.buttons===2))pan(e.x-prev.x,e.y-prev.y)
  else if(pointers.size===1)rotate((e.x-prev.x)*.011,(e.y-prev.y)*.011)
  else if(before>2){scale(distance()/before);pan((e.x-prev.x)/2,(e.y-prev.y)/2)}
 }
 canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>pointers.delete(e.pointerId)
 canvas.addEventListener('wheel',e=>{e.preventDefault();scale(Math.exp(clamp(-e.deltaY*.0016,-.4,.4)),e.offsetX/canvas.clientWidth-.5,.5-e.offsetY/canvas.clientHeight)},{passive:false})
 canvas.onkeydown=e=>{
  const keys={ArrowRight:()=>rotate(.18,0),ArrowLeft:()=>rotate(-.18,0),ArrowUp:()=>rotate(0,-.15),ArrowDown:()=>rotate(0,.15),'+':()=>scale(1.25),'-':()=>scale(.8)}
  if(keys[e.key]){e.preventDefault();keys[e.key]()}
 }
 render()
 if(gl.getError())throw Error('Draw failed')
 new ResizeObserver(refresh).observe(canvas)
 find('loading').hidden=true
 viewer.querySelectorAll('button:not(#expand),input').forEach(b=>b.disabled=false);viewer.dataset.ready='true'
}
find('expand').onclick=()=>{const large=viewer.classList.toggle('large');find('expand').textContent=large?'×':'⛶';find('expand').setAttribute('aria-label',large?'Exit full screen':'Full screen')}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&viewer.classList.contains('large'))find('expand').click()})
const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){observer.disconnect();start().catch(fail)}},{rootMargin:'150px'})
viewer.querySelectorAll('button:not(#expand),input').forEach(b=>b.disabled=true);observer.observe(viewer)
