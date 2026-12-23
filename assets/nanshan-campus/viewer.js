(() => {
'use strict';
const base = new URL('.', document.currentScript.src);
const en = !location.pathname.includes('/zh/');
const roam = document.querySelector('#campus-roam');
const video = document.querySelector('#campus-film');
if (!video.canPlayType('video/webm; codecs="vp9"')) {
  fetch(new URL('index.html',base)).then(res=>res.text()).then(html=>{
    const doc = new DOMParser().parseFromString(html,'text/html');
    video.src = JSON.parse(doc.querySelector('#scene').textContent).previews.film;
  });
}
const r = {
  "first": "F13",
  "plan": {
    "stations": {
      "F01": {
        "eye": [
          -280.0,
          280.0,
          82.26
        ],
        "label": "山林上空",
        "agl": 64,
        "yaw": 40,
        "pitch": -40
      },
      "F02": {
        "eye": [
          -765,
          195,
          66.24
        ],
        "label": "西岸教学楼",
        "agl": 64,
        "yaw": 315,
        "pitch": -40
      },
      "F03": {
        "eye": [
          66,
          41,
          64
        ],
        "label": "体育场",
        "agl": 64,
        "yaw": 165,
        "pitch": -40
      },
      "F04": {
        "eye": [
          -738.0,
          -86.0,
          64
        ],
        "label": "校园主轴",
        "agl": 64,
        "yaw": 258.4,
        "pitch": -40
      },
      "F05": {
        "eye": [
          -40.0,
          440.0,
          64
        ],
        "label": "北岸楼群",
        "agl": 64,
        "yaw": 184.7,
        "pitch": -40
      },
      "F06": {
        "eye": [
          -520.0,
          440.0,
          32
        ],
        "label": "图书馆东侧",
        "agl": 32,
        "yaw": 355.2,
        "pitch": -30
      },
      "F07": {
        "eye": [
          -950,
          453,
          32
        ],
        "label": "河道西段",
        "agl": 32,
        "yaw": 270.0,
        "pitch": -30
      },
      "F08": {
        "eye": [
          -108.0,
          308.0,
          32
        ],
        "label": "体育馆北",
        "agl": 32,
        "yaw": 70,
        "pitch": -30
      },
      "F09": {
        "eye": [
          -542,
          461,
          30.0
        ],
        "label": "河心东望",
        "agl": 32,
        "yaw": 163,
        "pitch": -30
      },
      "F10": {
        "eye": [
          -520.0,
          200.0,
          32
        ],
        "label": "山林西侧",
        "agl": 32,
        "yaw": 254.5,
        "pitch": -30
      },
      "F11": {
        "eye": [
          -640,
          40,
          32
        ],
        "label": "南侧广场",
        "agl": 32,
        "yaw": 350,
        "pitch": -30
      },
      "F12": {
        "eye": [
          80.0,
          280.0,
          32
        ],
        "label": "场馆东侧",
        "agl": 32,
        "yaw": 198.4,
        "pitch": -30
      },
      "F13": {
        "eye": [
          -940,
          354,
          32
        ],
        "label": "图书馆南岸",
        "agl": 32,
        "yaw": 333,
        "pitch": -30
      },
      "F14": {
        "eye": [
          -284,
          428,
          32
        ],
        "label": "河湾",
        "agl": 32,
        "yaw": 265,
        "pitch": -30
      },
      "F15": {
        "eye": [
          200.0,
          360.0,
          32
        ],
        "label": "河道东段",
        "agl": 32,
        "yaw": 194.0,
        "pitch": -30
      },
      "F16": {
        "eye": [
          -1030,
          332,
          14.01
        ],
        "label": "西岸河面",
        "agl": 16,
        "yaw": 356,
        "pitch": -20
      },
      "F17": {
        "eye": [
          35,
          68,
          16
        ],
        "label": "田径场内",
        "agl": 16,
        "yaw": 90,
        "pitch": -20
      },
      "F18": {
        "eye": [
          -837,
          408,
          16
        ],
        "label": "图书馆北岸",
        "agl": 16,
        "yaw": 330,
        "pitch": -20
      },
      "F19": {
        "eye": [
          -400.0,
          440.0,
          16
        ],
        "label": "河湾东侧",
        "agl": 16,
        "yaw": 350.2,
        "pitch": -20
      },
      "F20": {
        "eye": [
          -204,
          460,
          16
        ],
        "label": "彩虹桥",
        "agl": 16,
        "yaw": 180,
        "pitch": -20
      }
    },
    "bounds": [
      -1180,
      -400,
      500,
      720
    ]
  }
};
const p = {};
for(const key of ['blender','ue']) {
  p[key+'/ortho']=new URL(key+'-ortho.webp',base).href;
  for(const id of Object.keys(r.plan.stations))
    p[key+'/pano/'+id]=new URL(key+'-pano-'+id+'.webp',base).href;
}
const labels = ['Wooded hills','West bank classrooms','Stadium','Campus axis','North bank','East of the library','Western channel','North of the gym','Midstream','Western hillside','South plaza','East of the stadium','Library, south bank','River bend','Eastern channel','West bank','Running track','Library, north bank','East of the bend','Rainbow Bridge'];
if(en) Object.values(r.plan.stations).forEach((v,i)=>v.label=labels[i]);
  const rad = Math.PI / 180;
  const wrap = angle => (angle % 360 + 360) % 360;

  // Camera rays in a right-handed panorama with east = 0°, south = +90°.
  function renderEquirect(canvas, source, yaw, pitch, hfov) {
    const {width, height} = canvas;
    const context = canvas.getContext("2d");
    const output = context.createImageData(width, height);
    const angle = yaw * rad, tilt = pitch * rad;
    const c = Math.cos(tilt), s = Math.sin(tilt);
    const bound = Math.tan(hfov * rad / 2);
    for (let y = 0; y < height; y++) {
      const up = (height - (2 * y + 1)) / width * bound;
      for (let x = 0; x < width; x++) {
        const right = ((2 * x + 1) / width - 1) * bound;
        const forward = c - up * s;
        const longitude = angle + Math.atan2(right, forward);
        const latitude = Math.atan2(s + up * c, Math.hypot(right, forward));
        const u = Math.floor(wrap(longitude / rad + 180) / 360 * source.width);
        const v = Math.min(source.height - 1, Math.floor((0.5 - latitude / Math.PI) * source.height));
        const from = 4 * (v * source.width + u);
        const to = 4 * (y * width + x);
        output.data[to] = source.data[from];
        output.data[to + 1] = source.data[from + 1];
        output.data[to + 2] = source.data[from + 2];
        output.data[to + 3] = source.data[from + 3];
      }
    }
    context.putImageData(output, 0, 0);
  }
function add(parent,tag,text,cls){
  const el=document.createElement(tag);
  if(text!=null) el.textContent=text;
  if(cls) el.className=cls;
  parent.append(el);
  return el;
}
function photo(parent,key,label){
  if(!p[key]) throw new Error('Missing image');
  const im=add(parent,'img');
  im.alt=label;
  im.src=p[key];
  return im;
}
const engines=['blender','ue'],names={blender:'Blender',ue:'UE5'};
function controls(parent,labels,change,cls='controls',btnCls=''){
  const row=add(parent,'div',null,cls);
  const buttons=labels.map((label,i)=>{
    const b=add(row,'button',label,btnCls||null);
    b.type='button';
    b.onclick=()=>select(i);
    return b;
  });
  function select(i){
    buttons.forEach((el,j)=>el.setAttribute('aria-pressed',i===j));
    change(i);
  }
  return select;
}
function wipe(parent,a,b,title){
  parent.replaceChildren();
  if(!p[a]||!p[b]){
    throw new Error('Missing orthographic pair');
  }
  const box=add(parent,'div',null,'wipe');
  photo(box,a,a);
  const right=photo(box,b,b);
  const line=add(box,'span',null,'line');
  const slider=add(box,'input');
  slider.type='range';
  slider.step='0.1';
  slider.value=50;
  slider.setAttribute('aria-label',title);
  slider.oninput=()=>{
    right.style.clipPath='inset(0 0 0 '+slider.value+'%)';
    line.style.left=slider.value+'%';
  };
  slider.oninput();
}
wipe(document.querySelector('#campus-split'),'blender/ortho','ue/ortho','Blender / UE5');
const stations=r.plan.stations;
let station='F01',engine='blender',yaw,pitch,hfov=75,texture,generation=0;
const tools=add(roam,'div',null,'panorama-tools');
const heights=[0,16,32,64];
function choices(label,labels,change){
  const choose=controls(tools,labels,change,'ew-pills','ew-pill');
  const group=tools.lastElementChild;
  group.setAttribute('role','group');
  group.setAttribute('aria-label',label);
  return choose;
}
const switchEngine=choices(en?'Engine':'引擎',engines.map(k=>names[k]),i=>{
  engine=engines[i];
  if(yaw!==undefined) load();
});
const filterHeight=choices(en?'Height':'离地高度',heights.map(h=>h?h+' m':(en?'All heights':'全部高度')),i=>{
  const height=heights[i];
  const active=[];
  for(const [key,v] of Object.entries(stations)){
    const shown=!height||v.agl===height;
    pins[key].hidden=points[key].hidden=!shown;
    if(shown) active.push(key);
  }
  if(!active.includes(station)) goto(active[0]);
});
const group=add(roam,'div',null,'roam');
const map=add(group,'div',null,'map');
const [x0,y0,x1,y1]=r.plan.bounds;
map.style.aspectRatio=(x1-x0)+' / '+(y1-y0);
photo(map,'blender/ortho',(en?'Viewpoints':'观察点分布'));
const ns='http://www.w3.org/2000/svg';
const svg=document.createElementNS(ns,'svg'), sector=document.createElementNS(ns,'path');
map.append(svg);
svg.append(sector);
sector.id='map-fov';
sector.setAttribute('fill','rgba(255, 99, 31, 0.36)');
sector.setAttribute('stroke','white');
const pins={};
const canvas=add(group,'canvas');
canvas.width=864;
canvas.height=486;
canvas.setAttribute('aria-label',(en?'Drag to look around':'拖动改变视角'));
const row=add(roam,'div',null,'controls panorama-status');
const currentPoint=add(row,'span');
currentPoint.setAttribute('aria-live','polite');
const picker=add(roam,'div',null,'controls panorama-points'+(en?' english':''));
picker.setAttribute('role','group');
picker.setAttribute('aria-label',en?'Viewpoints':'观察点');
const points={};
for(const [key,v] of Object.entries(stations)){
  const pin=pins[key]=add(map,'button',key.slice(1),'pin');
  pin.title=key.slice(1)+'　'+v.label+' · '+v.agl+' m';pin.setAttribute('aria-label',pin.title);
  pin.style.left=100*(v.eye[0]-x0)/(x1-x0)+'%';
  pin.style.top=100*(y1-v.eye[1])/(y1-y0)+'%';
  pin.onclick=()=>goto(key);
  const point=points[key]=add(picker,'button');
  add(point,'span',key.slice(1));
  point.append(v.label);
  point.setAttribute('aria-label',pin.title);
  point.onclick=pin.onclick;
}
const info=add(row,'span',null,'note');
function draw(){
  const v=stations[station], w=map.clientWidth,h=map.clientHeight;
  const x=w*(v.eye[0]-x0)/(x1-x0),y=h*(y1-v.eye[1])/(y1-y0);
  let path='M '+x+' '+y;
  for(let i=0;i<=20;i++){
    const a=(yaw+hfov*(i/20-.5))*Math.PI/180;
    path+=' L '+(x+60*Math.cos(a))+' '+(y+60*Math.sin(a));
  }
  sector.setAttribute('d',path+' Z');
  info.textContent=texture?(en?'Yaw ':'朝向 ')+Math.round((yaw%360+360)%360)+(en?'°  Pitch ':'°　俯仰 ')+Math.round(pitch)+(en?'°  FOV ':'°　视场 ')+hfov+'°':(en?'Loading…':'全景待载入');
  if(texture) renderEquirect(canvas,texture,yaw,pitch,hfov);
}
function load(){
  const current=++generation;
  texture=null;
  canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height);
  draw();
  const src=p[engine+'/pano/'+station];
  if(!src) throw new Error('Missing panorama');
  const im=new Image();
  im.onload=()=>{
    if(current!==generation) return;
    const temp=document.createElement('canvas');
    temp.width=im.width; temp.height=im.height;
    const ctx=temp.getContext('2d');
    ctx.drawImage(im,0,0);
    texture=ctx.getImageData(0,0,im.width,im.height);
    draw();
  };
  im.src=src;
}
function goto(key,view=stations[key]){
  station=key;
  currentPoint.textContent=pins[key].title;
  for(const [id,b] of Object.entries(points)) b.setAttribute('aria-pressed',id===key);
  yaw=view.yaw; pitch=view.pitch; hfov=view.hfov||75;
  for(const [id,b] of Object.entries(pins)) b.setAttribute('aria-pressed',id===key);
  load();
}
let drag=null;
canvas.onpointerdown=e=>{
  canvas.setPointerCapture(e.pointerId);
  drag=[e.clientX,e.clientY,yaw,pitch];
};
canvas.onpointermove=e=>{
  if(!drag)return;
  yaw=drag[2]-(e.clientX-drag[0])*hfov/canvas.clientWidth;
  pitch=Math.min(89,Math.max(-89,drag[3]+(e.clientY-drag[1])*hfov/canvas.clientWidth));
  draw();
};
canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=()=>{drag=null};
canvas.onwheel=e=>{
  if(!e.ctrlKey && !e.metaKey)return;
  e.preventDefault(); hfov=Math.min(115,Math.max(35,hfov+Math.sign(e.deltaY)*5)); draw();
};
new ResizeObserver(draw).observe(map);
switchEngine(1);
filterHeight(0);
goto(r.first);

})();
