import * as T from "./vendor/three.module.min.js";
import {RoomEnvironment} from "./vendor/RoomEnvironment.mjs";
import {model} from "./models.mjs";

function release(root){
  const resources=new Set();
  root.traverse(o=>{
    if(o.geometry) resources.add(o.geometry);
    if(o.material){
      resources.add(o.material);
      if(o.material.map)resources.add(o.material.map);
    }
  });
  for(const r of resources)r.dispose();
}

export function studio(host,onLoss){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:"low-power"});
  const canvas=renderer.domElement;
  canvas.setAttribute("aria-hidden","true");
  canvas.addEventListener("webglcontextlost",onLoss);
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(29,2,.1,90);
  const generator=new T.PMREMGenerator(renderer);
  const room=new RoomEnvironment(),env=generator.fromScene(room,.035);
  scene.environment=env.texture;
  scene.environmentIntensity=1.1;
  generator.dispose();room.dispose();
  const key=new T.DirectionalLight(0xfff7ec,2.4);
  key.position.set(-5,7,5);
  const edge=new T.DirectionalLight(0x87baff,4);
  edge.position.set(2,3,-4);
  const rim=new T.PointLight(0x47c4ff,25);
  rim.position.set(3,2,3);
  scene.add(key,edge,rim);
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.02;
  let object,w=0,h=0;
  function resize(){
    w=host.clientWidth;h=host.clientHeight;
    if(!w||!h)return;
    renderer.setPixelRatio(Math.min(1.75,window.devicePixelRatio,1650/w));
    renderer.setSize(w,h,false);
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
  }
  resize();
  host.append(canvas);
  function discard(){
    if(!object)return;
    scene.remove(object.root);
    release(object.root);
    object=null;
  }
  return {
    select(category){
      discard();
      object=model(category);
      edge.color.set(category.edge);
      rim.color.set(category.rim);
      scene.add(object.root);
    },
    resize,
    paint(t){
      if(!object||!w||!h)return;
      const {root,angle=.22,turn=.42,tilt=.22,span=5.4,height=4.25}=object;
      const phase=2*Math.PI*t;
      const distance=Math.max(height,span/camera.aspect)/(2*Math.tan(camera.fov*Math.PI/360));
      const yaw=angle+turn*Math.sin(phase-.6);
      const pitch=tilt+.06*Math.cos(phase);
      camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)).multiplyScalar(distance*(1+.041*Math.cos(phase)));
      camera.lookAt(0,0,0);
      root.position.y=.035*Math.sin(phase);
      object.tick(phase,t);
      renderer.render(scene,camera);
    },
    dispose(){
      discard();env.dispose();
      canvas.removeEventListener("webglcontextlost",onLoss);
      renderer.dispose();renderer.forceContextLoss();canvas.remove();
    }
  };
}
