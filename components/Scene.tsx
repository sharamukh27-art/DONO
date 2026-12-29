"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { live, lightOf } from "@/lib/live";
import { flinch } from "@/lib/loop";
import { COBALT, CORAL, ROOMS, wallColours } from "@/lib/steps";

// Every room is the same 10 x 10 x 26 box. The camera always stops the same distance from
// the next wall, so when a walk ends the scene can start again with no visible seam.
const W = 10, H = 10, L = 26, D = 11, EYE = 1.75;
const DW = 1.34, DH = 3.7, T = 0.34, GAP = 0.09;
const MID = new THREE.Vector3(0, H / 2, 0);

function plaster() {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#cdcdcd"; g.fillRect(0, 0, 512, 512);
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 1500; i++) { // broad trowel strokes, wrapped so the tile has no edge
    const x = rnd() * 512, y = rnd() * 512, r = 14 + rnd() * 60, a = (rnd() - 0.5) * 0.7;
    g.fillStyle = `rgba(${rnd() > 0.5 ? "255,255,255" : "0,0,0"},${0.012 + rnd() * 0.02})`;
    for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.3, a, 0, 7); g.fill(); }
  }
  const d = g.getImageData(0, 0, 512, 512);
  for (let i = 0; i < d.data.length; i += 4) { const n = (rnd() - 0.5) * 16; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  g.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function glowTexture() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!, r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.12, "rgba(255,255,255,.75)"); r.addColorStop(0.35, "rgba(255,255,255,.22)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
/** Box whose texture is mapped by size in metres, so plaster grain matches across pieces. */
function box(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, n = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const x = Math.abs(n.getX(i)) > 0.5, y = Math.abs(n.getY(i)) > 0.5;
    uv.setXY(i, uv.getX(i) * (x ? d : w) * 0.16, uv.getY(i) * (y ? d : h) * 0.16);
  }
  return g;
}
const shade = (c: string, l: number) => { const k = new THREE.Color(c), h = { h: 0, s: 0, l: 0 }; k.getHSL(h); return k.setHSL(h.h, h.s, Math.min(0.97, Math.max(0.02, h.l * l))); };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function useParts() {
  const parts = useMemo(() => {
    const bump = plaster(), glow = glowTexture();
    const wall = () => new THREE.MeshStandardMaterial({ roughness: 0.94, bumpMap: bump, bumpScale: 1.6, map: bump });
    const add = (c: string) => new THREE.SpriteMaterial({ map: glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    const floorGlow = (c: string) => new THREE.MeshBasicMaterial({ map: glow, color: c, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 });
    return {
      near: wall(), nearDoor: wall(), far: wall(), farDoor: wall(), dark: new THREE.MeshBasicMaterial({ color: "#0a0706" }),
      knob: new THREE.MeshStandardMaterial({ color: "#d9b36a", metalness: 0.9, roughness: 0.3 }),
      a: add(COBALT), b: add(CORAL), both: add("#ffffff"), haze: add("#ffffff"), ua: floorGlow(COBALT), ub: floorGlow(CORAL),
      dust: new THREE.PointsMaterial({ map: glow, size: 0.05, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }),
      side: box((W - DW) / 2, H, T), top: box(DW, H - DH, T), door: box(DW - 0.03, DH - GAP - 0.02, 0.09),
      floor: box(W, 0.1, L), wallX: box(0.1, H, L), bump, glow,
    };
  }, []);
  useEffect(() => () => { Object.values(parts).forEach((p) => p.dispose()); }, [parts]);
  return parts;
}
type Parts = ReturnType<typeof useParts>;

function Shell({ p, z, which }: { p: Parts; z: number; which: "near" | "far" }) {
  const m = p[which];
  return (
    <group position-z={z}>
      <mesh geometry={p.floor} material={m} position-y={-0.05} receiveShadow />
      <mesh geometry={p.floor} material={m} position-y={H + 0.05} />
      <mesh geometry={p.wallX} material={m} position={[-W / 2 - 0.05, H / 2, 0]} receiveShadow />
      <mesh geometry={p.wallX} material={m} position={[W / 2 + 0.05, H / 2, 0]} receiveShadow />
    </group>
  );
}
function DoorLeaf({ p, far, knob }: { p: Parts; far?: boolean; knob?: React.Ref<THREE.Mesh> }) {
  return (
    <group position={[DW / 2, DH / 2 + GAP / 2, 0]}>
      <mesh geometry={p.door} material={far ? p.farDoor : p.nearDoor} castShadow={!far} receiveShadow />
      <mesh ref={knob} position={[DW / 2 - 0.16, -0.1, 0.08]} material={p.knob}><sphereGeometry args={[0.045, 16, 12]} /></mesh>
    </group>
  );
}

function World() {
  const p = useParts();
  const { gl, scene } = useThree();
  const g = useRef<Record<string, THREE.Object3D>>({});
  const set = (k: string) => (o: THREE.Object3D | null) => { if (o) g.current[k] = o; };
  const spot = useRef<THREE.SpotLight>(null!), key = useRef<THREE.DirectionalLight>(null!);
  const painted = useRef(0), slow = useRef(0);
  const dust = useMemo(() => {
    const n = 260, a = new Float32Array(n * 3), geo = new THREE.BufferGeometry();
    for (let i = 0; i < n; i++) { a[i * 3] = (Math.random() - 0.5) * 7; a[i * 3 + 1] = Math.random() * 5; a[i * 3 + 2] = -Math.random() * 11; }
    geo.setAttribute("position", new THREE.BufferAttribute(a, 3));
    return geo;
  }, []);
  useEffect(() => () => dust.dispose(), [dust]);
  useEffect(() => { spot.current.target.position.set(0, 0.2, 5); scene.add(spot.current.target); }, [scene]);

  useFrame((state, dt) => {
    const o = g.current, cam = state.camera as THREE.PerspectiveCamera, now = performance.now(), sec = now / 1000;
    // Fewer pixels if the phone is struggling.
    slow.current = dt > 0.04 ? slow.current + 1 : Math.max(0, slow.current - 0.5);
    if (slow.current > 45 && gl.getPixelRatio() > 0.8) { gl.setPixelRatio(gl.getPixelRatio() - 0.2); slow.current = 0; }

    const w = live.wall;
    if (painted.current !== w) {
      painted.current = w;
      const [a, b] = wallColours(w);
      p.near.color.copy(shade(a, 1.18)); p.nearDoor.color.copy(shade(a, 0.98));
      p.far.color.copy(shade(b, 1.18)); p.farDoor.color.copy(shade(b, 0.98));
      spot.current.color.copy(shade(b, 1)).lerp(new THREE.Color("#fff2dc"), 0.42);
      p.haze.color.copy(shade(b, 1.1)).lerp(new THREE.Color("#fff2dc"), 0.35);
      scene.background = shade(a, 0.5);
      o.knob.visible = w !== 6 && w !== 7;
    }

    o.world.visible = live.ring <= 0; o.ring.visible = live.ring > 0;
    if (live.ring > 0) {
      const r = live.ring, tall = Math.max(1, 0.85 / cam.aspect);
      cam.fov = 35; cam.up.set(0, 1, 0);
      cam.position.set(0, (15 + 9 * smooth(0, 1, r)) * tall, (9 + 6 * smooth(0, 1, r)) * tall);
      cam.lookAt(0, 0, 0);
      o.ring.rotation.y = sec * 0.12 + r * 1.6;
      o.ring.scale.setScalar(Math.max(0.001, 1 - live.shrink));
      const a1 = sec * 0.9;
      o.ra.position.set(Math.cos(a1) * 4, 0.5, Math.sin(a1) * 4); o.rb.position.set(Math.cos(a1 + 0.16) * 4, 0.5, Math.sin(a1 + 0.16) * 4);
      cam.updateProjectionMatrix();
      return;
    }

    const open = live.door, t = live.through, e = t * t * (3 - 2 * t), calm = live.calm;
    // the door
    const shake = calm ? 0 : live.strain * Math.sin(sec * 61) * 0.012;
    o.hinge.rotation.y = open * 0.62 + shake + smooth(0, 0.35, t) * 1.05;
    const flick = live.strain > 0.05 && !calm ? 0.72 + 0.28 * Math.sin(sec * 37) * Math.sin(sec * 13) : 1;
    spot.current.intensity = (150 + 210 * live.sync + 260 * smooth(0, 0.3, t)) * flick * (1 - smooth(0.55, 0.95, t)) * (1 - 0.88 * live.rest);
    p.haze.opacity = Math.min(0.85, open * 0.5 + live.sync * open * 0.25) * flick * (1 - smooth(0.12, 0.4, t));
    o.haze.scale.set(1.3 + open * 2.4, 5.4 + open * 1.2, 1);

    // where the camera stands
    const z0 = D + (live.landing ? 5.5 * (1 - live.land) : 0) - open * 1.5, z1 = -L + D;
    let z = z0 + (z1 - z0) * e, fov = 35, roll = 0, farZ = -L;
    const kind = calm ? 0 : w;
    o.left.rotation.y = o.right.rotation.y = o.top.rotation.x = 0;
    o.farDoor.scale.setScalar(1); o.farDoor.position.z = 0;
    if (kind === 1) fov = 35 + 40 * Math.sin(Math.PI * t) ** 1.4;                       // A: the lens stretches
    if (kind === 2 && t > 0) {                                                       // B: the far door comes to you
      const a = smooth(0, 0.42, t), b = smooth(0.3, 1, t);
      z = z0 + (-2 - z0) * a; farZ = -L + (L - 2 - D) * b;
      const grow = Math.sin(Math.PI * b);
      o.farDoor.scale.setScalar(1 + 1.6 * grow); o.farDoor.position.z = Math.min(1, grow * 6) * 0.3; // stand clear of the wall while larger
    }
    if (kind === 3) {                                                               // C: the wall folds like paper
      const f = smooth(0, 0.55, t) * 1.5;
      o.left.rotation.y = f; o.right.rotation.y = -f; o.top.rotation.x = f;
      const c = smooth(0.18, 1, t); z = z0 + (z1 - z0) * c;
    }
    if (kind === 4) roll = smooth(0.22, 0.86, t) * (Math.PI / 2);                      // D: the floor becomes a wall
    o.far.position.z = farZ;
    o.far.rotation.z = kind === 4 ? Math.PI / 2 : 0;
    live.flash = kind === 5 ? Math.sin(Math.PI * Math.min(1, t * 1.02)) ** 2.2 : 0;  // E: white-out

    // lights before the camera, so they can hang from it
    const px = calm ? 0 : live.me.x * 0.22, py = calm ? 0 : -live.me.y * 0.07;
    const v = new THREE.Vector3(px * (1 - e), EYE + py, z).sub(MID).applyAxisAngle(new THREE.Vector3(0, 0, 1), roll).add(MID);
    v.z = z;
    const lift = live.lift;
    cam.position.copy(v); cam.position.y += lift * lift * 7;
    cam.up.set(-Math.sin(roll), Math.cos(roll), 0);
    // In portrait, look a little higher so the whole door stays in frame.
    const look = new THREE.Vector3(0, 1.92 - lift * 6, 0).sub(MID).applyAxisAngle(new THREE.Vector3(0, 0, 1), roll).add(MID);
    cam.lookAt(look.x, look.y, z - D);
    cam.fov = fov; cam.updateProjectionMatrix(); cam.updateMatrixWorld();

    // the two people
    const vis = !live.hideLights && !live.landing;
    const squeeze = 1 - 0.75 * Math.sin(Math.PI * Math.min(1, t * 1.6));
    const f = flinch(now - live.flinchAt);
    const put = (obj: THREE.Object3D, s: "A" | "B", on: boolean) => {
      const l = lightOf(s), dir = s === "A" ? -1 : 1, narrow = Math.min(1.7, cam.aspect * 2.1);
      obj.visible = vis && on;
      obj.position.set((l.x + f * dir) * narrow * squeeze, -1.05 - l.y * 0.5 + f * 0.4 + Math.sin(sec * 1.3 + dir) * 0.03, -7.6).applyMatrix4(cam.matrixWorld);
    };
    put(o.a, "A", live.slot === "A" || live.present); put(o.b, "B", live.slot === "B" || live.present);
    const near = o.a.visible && o.b.visible ? Math.max(0, 1 - o.a.position.distanceTo(o.b.position) / 0.7) : 0;
    o.both.position.lerpVectors(o.a.position, o.b.position, 0.5); p.both.opacity = near; o.both.visible = near > 0.01;

    // whoever is behind the door
    const u = live.under;
    for (const [k, i, m] of [["ua", 0, p.ua], ["ub", 2, p.ub]] as const) {
      o[k].visible = !!u && t < 0.05;
      if (u) { o[k].position.x = Math.max(-1.6, Math.min(1.6, u[i] * 0.62)); m.opacity = Math.max(0, 0.95 - Math.abs(u[i]) * 0.45) * (0.8 + u[i + 1] * 0.5); }
    }
    // dust drifts, and jumps when something knocks
    const kn = now - live.knockAt;
    o.dust.position.set(Math.sin(sec * 0.08) * 0.5, (Math.sin(sec * 0.13) * 0.25) - (kn < 1500 && !calm ? Math.sin((kn / 1500) * Math.PI) * 0.25 : 0), z);
    o.dust.rotation.z = roll;
    o.wallKnock.position.z = kn < 160 && !calm ? -Math.sin((kn / 160) * Math.PI) * 0.03 : 0;
  });

  const sx = (W - DW) / 2;
  return (
    <>
      <hemisphereLight args={["#fff6e8", "#8a7668", 2.1]} />
      <directionalLight ref={key} position={[-6, 9, 12]} intensity={1.5} color="#ffe9cf" />
      <spotLight ref={spot} position={[0.25, 3.1, -5.2]} angle={0.62} penumbra={0.35} decay={1.4} distance={30} castShadow
        shadow-mapSize={[1024, 1024]} shadow-bias={-0.0006} shadow-normalBias={0.03} shadow-camera-near={0.5} shadow-camera-far={26} />
      <group ref={set("world")}>
        <Shell p={p} which="near" z={L / 2} />
        <Shell p={p} which="far" z={-L / 2} />
        <group ref={set("wallKnock")}>
          <group ref={set("left")} position={[-W / 2, 0, 0]}>
            <mesh geometry={p.side} material={p.near} position={[sx / 2, H / 2, -T / 2]} castShadow receiveShadow />
            <group ref={set("hinge")} position={[sx + 0.015, 0, -0.08]}>
              <DoorLeaf p={p} knob={set("knob") as React.Ref<THREE.Mesh>} />
            </group>
          </group>
          <group ref={set("right")} position={[W / 2, 0, 0]}>
            <mesh geometry={p.side} material={p.near} position={[-sx / 2, H / 2, -T / 2]} castShadow receiveShadow />
          </group>
          <group ref={set("top")} position={[0, H, 0]}>
            <mesh geometry={p.top} material={p.near} position={[0, -(H - DH) / 2, -T / 2]} castShadow receiveShadow />
          </group>
        </group>
        <group ref={set("far")} position={[0, 0, -L]}>
          <group position={[0, 0, 0]}><FarWall p={p} doorRef={set("farDoor")} /></group>
        </group>
        <sprite ref={set("haze")} material={p.haze} position={[0, 1.9, -0.6]} />
        <mesh ref={set("ua")} material={p.ua} rotation-x={-Math.PI / 2} position={[0, 0.012, 0.18]}><planeGeometry args={[1.1, 1.5]} /></mesh>
        <mesh ref={set("ub")} material={p.ub} rotation-x={-Math.PI / 2} position={[0, 0.014, 0.18]}><planeGeometry args={[1.1, 1.5]} /></mesh>
        <points ref={set("dust")} geometry={dust} material={p.dust} />
        <sprite ref={set("a")} material={p.a} scale={0.95} />
        <sprite ref={set("b")} material={p.b} scale={0.95} />
        <sprite ref={set("both")} material={p.both} scale={0.8} />
      </group>
      <group ref={set("ring")} visible={false}><Ring p={p} ra={set("ra")} rb={set("rb")} /></group>
    </>
  );
}

/** Same proportions as the near wall. Rotates around the room's centre for the gravity turn. */
function FarWall({ p, doorRef }: { p: Parts; doorRef: (o: THREE.Object3D | null) => void }) {
  const sx = (W - DW) / 2;
  const outer = useRef<THREE.Group>(null!);
  // The parent spins about the floor line, so shift it to spin about the middle of the room.
  useFrame(() => { const r = outer.current.parent!.parent!.rotation.z; outer.current.parent!.parent!.position.set(Math.sin(r) * (H / 2), H / 2 - Math.cos(r) * (H / 2), outer.current.parent!.parent!.position.z); });
  return (
    <group ref={outer}>
      <mesh geometry={p.side} material={p.far} position={[-W / 2 + sx / 2, H / 2, -T / 2]} />
      <mesh geometry={p.side} material={p.far} position={[W / 2 - sx / 2, H / 2, -T / 2]} />
      <mesh geometry={p.top} material={p.far} position={[0, H - (H - DH) / 2, -T / 2]} />
      <mesh material={p.dark} position={[0, DH / 2, -T]}><planeGeometry args={[DW, DH]} /></mesh>
      <group ref={doorRef}><mesh material={p.dark} position={[0, DH / 2, -T + 0.01]}><planeGeometry args={[DW, DH]} /></mesh><group position={[-DW / 2 + 0.015, 0, -0.08]}><DoorLeaf p={p} far /></group></group>
    </group>
  );
}

/** The five rooms from above. The last door is the first door. */
function Ring({ p, ra, rb }: { p: Parts; ra: (o: THREE.Object3D | null) => void; rb: (o: THREE.Object3D | null) => void }) {
  const parts = useMemo(() => {
    const step = (Math.PI * 2) / 5;
    const arc = (r0: number, r1: number, h: number, a: number, c: string, key: string) => {
      const s = new THREE.Shape(); s.absarc(0, 0, r1, a, a + step, false); s.absarc(0, 0, r0, a + step, a, true);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 28 });
      return { key, geo, mat: new THREE.MeshStandardMaterial({ color: shade(c, 1.35), roughness: 0.95 }) };
    };
    return ROOMS.flatMap((c, i) => [arc(2.9, 5.1, 0.12, i * step, c, `f${i}`), arc(5.1, 5.25, 1.5, i * step, c, `o${i}`), arc(2.75, 2.9, 1.5, i * step, c, `n${i}`)]);
  }, []);
  useEffect(() => () => parts.forEach((x) => { x.geo.dispose(); x.mat.dispose(); }), [parts]);
  return (
    <>
      <group rotation-x={-Math.PI / 2}>{parts.map((x) => <mesh key={x.key} geometry={x.geo} material={x.mat} />)}</group>
      {ROOMS.map((c, i) => {
        const a = (i / 5) * Math.PI * 2;
        return (
          <group key={c} rotation-y={-a}>
            {[3.24, 4.76].map((r) => <mesh key={r} position={[r, 0.75, 0]}><boxGeometry args={[0.7, 1.5, 0.1]} /><meshStandardMaterial color={shade(c, 1.1)} /></mesh>)}
            <mesh position={[4, 1.3, 0]}><boxGeometry args={[0.84, 0.4, 0.1]} /><meshStandardMaterial color={shade(c, 1.1)} /></mesh>
          </group>
        );
      })}
      <sprite ref={ra} material={p.a} scale={1.1} /><sprite ref={rb} material={p.b} scale={1.1} />
    </>
  );
}

export default function Scene() {
  return (
    <Canvas shadows="percentage" dpr={[1, 1.5]} camera={{ fov: 35, near: 0.05, far: 90, position: [0, EYE, D] }} gl={{ antialias: true, powerPreference: "high-performance" }}
      style={{ position: "fixed", inset: 0, touchAction: "none" }} aria-hidden>
      <World />
    </Canvas>
  );
}
