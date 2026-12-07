import test from 'node:test';
import assert from 'node:assert/strict';
import { advancePlayerHorizontal, advancePlayerGravity, resolvePlayerJump } from '../src/game/simulation/playerMotion.ts';
const dt=1/60;
test('ground movement preserves existing acceleration and speed',()=>{
 const r=advancePlayerHorizontal({x:100,velocity:0,direction:1,grounded:true,deltaSeconds:dt,groundSpeed:325,airSpeed:303,minX:0,maxX:1000});
 assert.equal(r.velocity,97.5);assert.equal(r.x,101.625);
});
test('air movement uses air speed and preserves acceleration',()=>{
 const r=advancePlayerHorizontal({x:100,velocity:0,direction:-1,grounded:false,deltaSeconds:dt,groundSpeed:325,airSpeed:303,minX:0,maxX:1000});
 assert.ok(Math.abs(r.velocity+90.9)<1e-10);assert.ok(Math.abs(r.x-98.485)<1e-10);
});
test('release uses existing friction interpolation',()=>{
 const r=advancePlayerHorizontal({x:100,velocity:150,direction:0,grounded:true,deltaSeconds:dt,groundSpeed:325,airSpeed:303,minX:0,maxX:1000});
 assert.equal(r.velocity,90);assert.equal(r.x,101.5);
});
test('route bounds clamp position but preserve velocity',()=>{
 const r=advancePlayerHorizontal({x:99,velocity:150,direction:1,grounded:true,deltaSeconds:dt,groundSpeed:325,airSpeed:303,minX:0,maxX:100});
 assert.equal(r.x,100);assert.equal(r.velocity,202.5);
});
test('ground and coyote jumps preserve their impulses',()=>{
 const ground=resolvePlayerJump({jumpBuffer:.1,grounded:true,coyote:0,airJump:true},dt,false);
 const climb=resolvePlayerJump({jumpBuffer:.1,grounded:true,coyote:0,airJump:true},dt,true);
 const coyote=resolvePlayerJump({jumpBuffer:.1,grounded:false,coyote:.05,airJump:false},dt,false);
 assert.equal(ground.velocity,-510);assert.equal(climb.velocity,-655);assert.equal(coyote.velocity,-510);
 assert.equal(ground.second,false);assert.equal(ground.airJump,true);
});
test('double jump is consumed and uses its distinct impulse',()=>{
 const r=resolvePlayerJump({jumpBuffer:.1,grounded:false,coyote:0,airJump:true},dt,false);
 assert.equal(r.velocity,-585);assert.equal(r.second,true);assert.equal(r.airJump,false);assert.equal(r.grounded,false);
});
test('jump buffer expires when no jump is available',()=>{
 const r=resolvePlayerJump({jumpBuffer:.01,grounded:false,coyote:0,airJump:false},dt,false);
 assert.equal(r.jumped,false);assert.equal(r.jumpBuffer,.01-dt);assert.equal(r.coyote,0);
});
test('gravity preserves semi-implicit Euler integration',()=>{
 const r=advancePlayerGravity(400,-510,dt);
 assert.equal(r.previousY,400);assert.ok(Math.abs(r.velocity-(-487.3333333333333))<1e-10);
 assert.ok(Math.abs(r.y-391.8777777777778)<1e-10);
});
