/* Ragdoll Fun — keyboard control: walk / run with the arrow keys and Shift, jump with Space or Arrow Up.
 * update() runs before every physics sub-step and only sets env fields and impulses (deterministic given the key state). */
(function (root) {
  'use strict';
  const BR = (root.BR = root.BR || {});
  const WALK = 2.2, RUN = 5;            // m/s, foot drive speed
  const JUMP_UP = 5.8;                  // m/s, take-off speed
  const STRIDE_HZ = [1.5, 2.4];         // leg swings per second: walk, run
  const LEG_STAND = 0.985, LEG_SWING = 0.85, LIFT = 12, PUSH = 0; // leg strut and swing-leg lift / push
  const JUMP_BUFFER = 0.12;             // s, a jump pressed just before landing still counts

  const keys = { left: false, right: false, run: false };
  const S = { phase: 0, jumpBuffer: 0 };

  function setKey(e, down) {
    const k = e.key;
    if (k === 'ArrowLeft') keys.left = down;
    else if (k === 'ArrowRight') keys.right = down;
    else if (k === 'Shift') keys.run = down;
    else if ((k === ' ' || k === 'ArrowUp') && down && !e.repeat) BR.control.jump();
    else return;
    if (k !== 'Shift') e.preventDefault(); // no page scroll, no button activation by Space
  }
  root.addEventListener('keydown', function (e) { setKey(e, true); });
  root.addEventListener('keyup', function (e) { setKey(e, false); });
  root.addEventListener('blur', function () { keys.left = keys.right = keys.run = false; });

  BR.control = {
    keys,
    /** Request a jump; it happens as soon as a foot is on the ground (within a short buffer). */
    jump: function () { S.jumpBuffer = JUMP_BUFFER; },
    /** Steer the ragdoll for one sub-step h. Standing mode is on while the rope is detached. */
    update: function (d, env, h) {
      const stand = !(env.rope && env.rope.on);
      env.stand = stand; env.upright = stand ? 1 : 0;
      S.jumpBuffer = Math.max(0, S.jumpBuffer - h);
      if (!stand) { env.walkV = 0; env.legMin[0] = env.legMin[1] = 1; env.legLift[0] = env.legLift[1] = env.legPush[0] = env.legPush[1] = 0; S.phase = 0; return; }
      const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), grounded = d.onGround;
      const speed = keys.run ? RUN : WALK;
      if (dir !== 0 && grounded && d.face !== dir) d.flip(d.com().x); // turn around on the ground
      env.walkV = grounded ? dir * speed : 0;
      if (dir !== 0 && grounded) {
        S.phase += h * 2 * Math.PI * STRIDE_HZ[keys.run ? 1 : 0];
        const a = Math.sin(S.phase) > 0; // leg A swings, else leg B
        env.legMin[0] = a ? LEG_SWING : LEG_STAND; env.legMin[1] = a ? LEG_STAND : LEG_SWING;
        env.legLift[0] = a ? LIFT : 0; env.legLift[1] = a ? 0 : LIFT;
        env.legPush[0] = a ? dir * PUSH : 0; env.legPush[1] = a ? 0 : dir * PUSH;
      } else {
        S.phase = 0;
        env.legMin[0] = env.legMin[1] = LEG_STAND;
        env.legLift[0] = env.legLift[1] = env.legPush[0] = env.legPush[1] = 0;
      }
      if (S.jumpBuffer > 0 && grounded) {
        d.kick(dir * (keys.run ? RUN * 1.1 : WALK * 1.7), -JUMP_UP); d.groundAge = 1; S.jumpBuffer = 0;
      }
    },
  };
})(typeof window !== 'undefined' ? window : globalThis);
