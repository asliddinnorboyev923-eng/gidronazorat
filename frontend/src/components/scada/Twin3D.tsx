"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { num } from "@/lib/format";
import { UNIT_STATE } from "@/lib/labels";

export type TwinUnit = { id: number; code: string; state: string; power_mw: number | null; rated_mw: number };

type Props = {
  units: TwinUnit[];
  upperLevel: number | null;
  lowerLevel: number | null;
};

/** Sahna masshtabi: daryo tubi 40 m, to'g'on tepasi 120 m → 10 birlik balandlik. */
const BED_M = 40;
const CREST_M = 120;
const DAM_H = 10;
const S = DAM_H / (CREST_M - BED_M);
const WIDTH = 26; // daryo o'zani kengligi (z o'qi bo'yicha)
const UNIT_X = 8;
const SLAB_H = 2.2;
const HOUSING_H = 1.6;

const STATE_COLOR: Record<string, number> = {
  running: 0x1f9d72,
  warning: 0xd9831f,
  alarm: 0xd6333a,
  stopped: 0x98a2b3,
  no_data: 0x98a2b3,
};

function levelToHeight(level: number | null, fallback: number) {
  if (level == null || !Number.isFinite(level)) return fallback;
  return Math.max(0.15, Math.min(DAM_H - 0.2, (level - BED_M) * S));
}

type Ctx = {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  upper: THREE.Mesh;
  lower: THREE.Mesh;
  housings: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>[];
  anchors: THREE.Vector3[];
  states: string[];
  invalidate: () => void;
};

/**
 * Stansiyaning 3D raqamli egizagi (rahbariyat va o'quv maqsadlari uchun).
 * Sahna bir marta quriladi; jonli ma'lumot kelganda faqat ranglar va suv sathlari yangilanadi.
 * Sichqoncha bilan aylantirish (sudrash), g'ildirak bilan yaqinlashtirish, klaviatura: ← → ↑ ↓, + −.
 */
export default function Twin3D({ units, upperLevel, lowerLevel }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelRefs = useRef<(HTMLDivElement | null)[]>([]);
  const ctxRef = useRef<Ctx | null>(null);
  const [failed, setFailed] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const unitCount = units.length;

  // Sahnani yaratish (bir marta) va tozalash
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const reduceQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reduced = reduceQuery.matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0xffffff, 0);
    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full touch-none cursor-grab";
    canvas.setAttribute("aria-hidden", "true");
    wrap.prepend(canvas);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(0xf6f7f9, 70, 140);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    const target = new THREE.Vector3(3, 3, 0);
    const orbit = { theta: 0.95, phi: 1.08, radius: 52 };

    scene.add(new THREE.HemisphereLight(0xffffff, 0xd9dee5, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1.7);
    sun.position.set(18, 30, 14);
    scene.add(sun);

    const mat = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.02, flatShading: true, ...extra });

    // Yer va qirg'oqlar
    const ground = new THREE.Mesh(new THREE.BoxGeometry(80, 1, WIDTH + 24), mat(0xe8ebe6));
    ground.position.y = -0.5;
    scene.add(ground);
    for (const side of [-1, 1]) {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(80, DAM_H + 1, 10), mat(0xdfe4dc));
      bank.position.set(0, (DAM_H + 1) / 2 - 0.5, side * (WIDTH / 2 + 5));
      scene.add(bank);
    }

    // To'g'on (trapetsiya kesimli)
    const damShape = new THREE.Shape();
    damShape.moveTo(-1.4, 0);
    damShape.lineTo(4.2, 0);
    damShape.lineTo(0.6, DAM_H + 0.4);
    damShape.lineTo(-1.4, DAM_H + 0.4);
    damShape.closePath();
    const damGeo = new THREE.ExtrudeGeometry(damShape, { depth: WIDTH, bevelEnabled: false });
    damGeo.translate(0, 0, -WIDTH / 2);
    scene.add(new THREE.Mesh(damGeo, mat(0xcdd2da)));

    // Suv hajmlari: geometriya asosi y=0 da, balandlik scale.y orqali
    const waterMat = () => mat(0x2f7fd6, { transparent: true, opacity: 0.82, roughness: 0.25, metalness: 0.1, flatShading: false });
    const upperGeo = new THREE.BoxGeometry(34, 1, WIDTH);
    upperGeo.translate(-1.4 - 17, 0.5, 0);
    const upper = new THREE.Mesh(upperGeo, waterMat());
    upper.scale.y = levelToHeight(upperLevel, 8.5);
    scene.add(upper);

    const lowerGeo = new THREE.BoxGeometry(30, 1, WIDTH);
    lowerGeo.translate(12 + 15, 0.5, 0);
    const lower = new THREE.Mesh(lowerGeo, waterMat());
    lower.scale.y = levelToHeight(lowerLevel, 1.2);
    scene.add(lower);

    // GES binosi (mashina zali poydevori)
    const slab = new THREE.Mesh(new THREE.BoxGeometry(8, SLAB_H, WIDTH - 2), mat(0xe4e7ec));
    slab.position.set(UNIT_X, SLAB_H / 2, 0);
    scene.add(slab);

    // Agregatlar, quvurlar
    const housings: Ctx["housings"] = [];
    const anchors: THREE.Vector3[] = [];
    const n = Math.max(unitCount, 1);
    const spacing = Math.min(7.5, (WIDTH - 6) / n);
    const penMat = mat(0x8b95a5, { metalness: 0.3, roughness: 0.5 });
    const capMat = mat(0x475467);
    for (let i = 0; i < unitCount; i++) {
      const z = (i - (n - 1) / 2) * spacing;
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.85, HOUSING_H, 24), mat(STATE_COLOR.no_data));
      housing.position.set(UNIT_X, SLAB_H + HOUSING_H / 2, z);
      scene.add(housing);
      housings.push(housing);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.95, 0.5, 16), capMat);
      cap.position.set(UNIT_X, SLAB_H + HOUSING_H + 0.25, z);
      scene.add(cap);
      anchors.push(new THREE.Vector3(UNIT_X, SLAB_H + HOUSING_H + 0.8, z));

      const a = new THREE.Vector3(-0.2, 5.8, z);
      const b = new THREE.Vector3(UNIT_X - 2.2, 1.1, z);
      const len = a.distanceTo(b);
      const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, len, 12), penMat);
      pen.position.copy(a).add(b).multiplyScalar(0.5);
      pen.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      scene.add(pen);
    }

    // Transformator va 110 kV liniya tayanchlari
    const trafo = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.4, 2.6), mat(0x667085));
    trafo.position.set(UNIT_X + 2, SLAB_H + 1.2, -(WIDTH / 2) + 2.5);
    scene.add(trafo);
    const towerMat = mat(0x98a2b3);
    const towerTops: THREE.Vector3[] = [new THREE.Vector3(UNIT_X + 2, SLAB_H + 2.6, -(WIDTH / 2) + 2.5)];
    for (const x of [20, 31, 42]) {
      const zt = -(WIDTH / 2) - 4;
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.35, 9, 0.35), towerMat);
      mast.position.set(x, DAM_H + 4.5, zt);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 3.4), towerMat);
      arm.position.set(x, DAM_H + 8.4, zt);
      scene.add(mast, arm);
      towerTops.push(new THREE.Vector3(x, DAM_H + 8.4, zt));
    }
    const wire = new THREE.Line(new THREE.BufferGeometry().setFromPoints(towerTops), new THREE.LineBasicMaterial({ color: 0x475467 }));
    scene.add(wire);

    let needs = true;
    let raf = 0;
    let userMoved = false;
    const invalidate = () => { needs = true; };
    const ctx: Ctx = { renderer, scene, camera, upper, lower, housings, anchors, states: [], invalidate };
    ctxRef.current = ctx;

    const v = new THREE.Vector3();
    const updateLabels = () => {
      const w = wrap.clientWidth, h = wrap.clientHeight;
      anchors.forEach((p, i) => {
        const el = labelRefs.current[i];
        if (!el) return;
        v.copy(p).project(camera);
        const visible = v.z < 1 && Math.abs(v.x) <= 1.1 && Math.abs(v.y) <= 1.1;
        el.style.opacity = visible ? "1" : "0";
        el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
      });
    };

    const resize = () => {
      const w = Math.max(1, wrap.clientWidth), h = Math.max(1, wrap.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      needs = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const frame = (time: number) => {
      raf = requestAnimationFrame(frame);
      if (!reduced && !userMoved) {
        orbit.theta += 0.0016;
        needs = true;
      }
      const pulse = !reduced && ctx.states.includes("alarm");
      if (pulse) {
        const k = 0.25 + 0.25 * Math.sin(time / 260);
        housings.forEach((m, i) => { m.material.emissiveIntensity = ctx.states[i] === "alarm" ? k : 0; });
        needs = true;
      }
      if (!needs) return;
      needs = false;
      const sp = Math.sin(orbit.phi);
      camera.position.set(
        target.x + orbit.radius * sp * Math.sin(orbit.theta),
        target.y + orbit.radius * Math.cos(orbit.phi),
        target.z + orbit.radius * sp * Math.cos(orbit.theta),
      );
      camera.lookAt(target);
      renderer.render(scene, camera);
      updateLabels();
    };
    raf = requestAnimationFrame(frame);

    // Boshqaruv: sudrash, g'ildirak, klaviatura (faqat kamera — uskunaga hech qanday buyruq yo'q)
    const markMoved = () => { if (!userMoved) { userMoved = true; setInteracted(true); } };
    let drag: { x: number; y: number; id: number } | null = null;
    const onDown = (e: PointerEvent) => {
      drag = { x: e.clientX, y: e.clientY, id: e.pointerId };
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = "grabbing";
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return;
      orbit.theta -= (e.clientX - drag.x) * 0.008;
      orbit.phi = Math.min(1.45, Math.max(0.3, orbit.phi - (e.clientY - drag.y) * 0.006));
      drag.x = e.clientX;
      drag.y = e.clientY;
      markMoved();
      needs = true;
    };
    const onUp = (e: PointerEvent) => {
      if (drag && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      drag = null;
      canvas.style.cursor = "";
    };
    const zoom = (f: number) => { orbit.radius = Math.min(95, Math.max(22, orbit.radius * f)); markMoved(); needs = true; };
    const onWheel = (e: WheelEvent) => { e.preventDefault(); zoom(1 + Math.sign(e.deltaY) * Math.min(0.15, Math.abs(e.deltaY) * 0.0015)); };
    const onKey = (e: KeyboardEvent) => {
      const map: Record<string, () => void> = {
        ArrowLeft: () => { orbit.theta += 0.12; },
        ArrowRight: () => { orbit.theta -= 0.12; },
        ArrowUp: () => { orbit.phi = Math.max(0.3, orbit.phi - 0.08); },
        ArrowDown: () => { orbit.phi = Math.min(1.45, orbit.phi + 0.08); },
        "+": () => zoom(0.9), "=": () => zoom(0.9), "-": () => zoom(1.1),
      };
      const fn = map[e.key];
      if (!fn) return;
      e.preventDefault();
      fn();
      markMoved();
      needs = true;
    };
    const onReduce = () => { reduced = reduceQuery.matches; housings.forEach((m) => { m.material.emissiveIntensity = 0; }); needs = true; };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    wrap.addEventListener("keydown", onKey);
    reduceQuery.addEventListener("change", onReduce);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("wheel", onWheel);
      wrap.removeEventListener("keydown", onKey);
      reduceQuery.removeEventListener("change", onReduce);
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const material = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((x) => x.dispose());
        else material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      ctxRef.current = null;
    };
    // Sahna faqat agregatlar soni o'zgarganda qayta quriladi; qiymatlar quyidagi effektda yangilanadi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unitCount]);

  // Jonli qiymatlarni sahnaga qo'llash (sahnani qayta yaratmasdan)
  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    ctx.states = units.map((u) => u.state);
    ctx.housings.forEach((m, i) => {
      const color = STATE_COLOR[units[i]?.state ?? "no_data"] ?? STATE_COLOR.no_data;
      m.material.color.setHex(color);
      m.material.emissive.setHex(color);
      if (units[i]?.state !== "alarm") m.material.emissiveIntensity = 0;
    });
    ctx.upper.scale.y = levelToHeight(upperLevel, ctx.upper.scale.y);
    ctx.lower.scale.y = levelToHeight(lowerLevel, ctx.lower.scale.y);
    ctx.invalidate();
  }, [units, upperLevel, lowerLevel]);

  if (failed) {
    return (
      <div className="grid h-full place-items-center p-6 text-center text-sm text-muted">
        Brauzer WebGL ni qo&apos;llab-quvvatlamaydi yoki u o&apos;chirilgan. 3D ko&apos;rinish uchun zamonaviy brauzerdan foydalaning.
      </div>
    );
  }

  return (
    <div ref={wrapRef} tabIndex={0} role="application"
      aria-label="Stansiyaning 3D modeli. Aylantirish: sichqoncha bilan sudrang yoki strelka tugmalari; yaqinlashtirish: g'ildirak yoki + va −."
      className="relative h-full w-full overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-brand">
      {units.map((u, i) => {
        const st = UNIT_STATE[u.state] ?? UNIT_STATE.no_data;
        return (
          <div key={u.id} ref={(el) => { labelRefs.current[i] = el; }}
            className="pointer-events-none absolute left-0 top-0 rounded-lg border border-line bg-surface/95 px-2.5 py-1.5 text-[12px] leading-4 shadow-[var(--shadow-card)] transition-opacity"
            style={{ opacity: 0 }}>
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <span className={`size-2 rounded-full ${{ ok: "bg-ok", warn: "bg-warn", bad: "bg-bad", idle: "bg-idle", brand: "bg-brand", neutral: "bg-faint" }[st.tone]}`} aria-hidden />
              {u.code}
            </div>
            <div className="tabular text-ink-2">{num(u.power_mw, 1)} MVt</div>
            <div className="text-muted">{st.label}</div>
          </div>
        );
      })}
      {!interacted && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-ink/75 px-3 py-1 text-[12px] text-white">
          Sudrab aylantiring · g&apos;ildirak bilan yaqinlashtiring
        </div>
      )}
    </div>
  );
}
