import { Container, type Application } from 'pixi.js';
import { W, H } from './cityArt.ts';
export interface Stage {
 root: Container; width: number; designHeight(): number; scale(): number;
 onResize(cb:()=>void):()=>void; destroy():void;
}
export function createStage(app:Application):Stage {
 const root=new Container(); app.stage.addChild(root);
 const callbacks=new Set<()=>void>();
 const layout=()=>{
  const s=Math.min(app.screen.width/W,app.screen.height/H);
  root.scale.set(s);root.position.set((app.screen.width-W*s)/2,(app.screen.height-H*s)/2);
  callbacks.forEach(cb=>cb());
 };
 app.renderer.on('resize',layout);layout();
 return {root,width:W,designHeight:()=>H,scale:()=>root.scale.x,onResize(cb){callbacks.add(cb);return ()=>callbacks.delete(cb);},destroy(){app.renderer.off('resize',layout);callbacks.clear();root.destroy({children:true});}};
}