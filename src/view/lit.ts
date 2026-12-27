/** Shared lighting. Static meshes carry baked light per vertex: `bake` (linear RGB irradiance) and `bakeDir` (where most of it
 *  comes from, plus openness), so normal maps and highlights respond to lamps that cost nothing at run time. Actors take one
 *  probe colour and direction. Both reflect their room, and both take real lights (flashlight, ring, weapon flashes) on top. */
import * as THREE from 'three';
import { rooms } from '../world/level.ts';
import type { RoomId } from '../game/types.ts';

export type LitParams = THREE.MeshStandardMaterialParameters;
type U<T> = { value: T };
type Lit = THREE.MeshStandardMaterial & { userData: { uLight: U<THREE.Color>; uLow: U<THREE.Color>; uDir: U<THREE.Vector3>; env: EnvUniforms; room?: RoomId; actor?: boolean } };
interface EnvUniforms { tex: U<THREE.CubeTexture | null>; min: U<THREE.Vector3>; max: U<THREE.Vector3>; pos: U<THREE.Vector3>; k: U<number> }

/** Set by Stage. level 0 = Low: diffuse only. dir and room describe where the next setProbe() call was sampled. */
export const LIT = { level: 1 as 0 | 1, dir: new THREE.Vector3(0.1, 0.6, 0.1), room: null as RoomId | null };

const newEnv = (): EnvUniforms => ({ tex: { value: null }, min: { value: new THREE.Vector3(-1e3, -1e3, -1e3) }, max: { value: new THREE.Vector3(1e3, 1e3, 1e3) }, pos: { value: new THREE.Vector3() }, k: { value: 0 } });
/** One reflection probe per room, shared by every material in it. */
export const roomEnv = Object.fromEntries(Object.values(rooms).map(r => { const e = newEnv(); e.min.value.set(r.x0, 0, r.z0); e.max.value.set(r.x1, r.h, r.z1); return [r.id, e]; })) as Record<RoomId, EnvUniforms>;

/** The shadow a moving body throws in the light of the nearest lamp. key.xyz = lamp position, key.w = strength. */
export const keyShadow = { uKeyMap: { value: null as THREE.Texture | null }, uKeyMat: { value: new THREE.Matrix4() }, uKey: { value: new THREE.Vector4() }, uKeyZ: { value: new THREE.Vector2(0.3, 16) } };
// textureLod, not texture2D: a gradient lookup inside a loop makes the Direct3D compiler unroll it, which is slow to compile
export const KEY_GLSL = /* glsl */`
uniform sampler2D uKeyMap; uniform mat4 uKeyMat; uniform vec4 uKey; uniform vec2 uKeyZ;
float keyLin(float d){ return uKeyZ.x * uKeyZ.y / (uKeyZ.y - d * (uKeyZ.y - uKeyZ.x)); }
float keyLit(vec3 p, float spin, int taps){
  if (uKey.w <= .001) return 1.;
  vec4 c = uKeyMat * vec4(p, 1.); if (c.w <= 0.) return 1.;
  vec3 q = c.xyz / c.w; vec2 e = abs(q.xy - .5); if (max(e.x, e.y) > .5 || q.z > 1.) return 1.;
  float z = keyLin(q.z), near = 0., n = 0.;
  for (int i = 0; i < 4; i++) { float a = spin + float(i) * 1.5708; float d = keyLin(textureLod(uKeyMap, q.xy + vec2(cos(a), sin(a)) * .02, 0.).r); if (d < z - .06) { near += d; n++; } }
  float d0 = keyLin(textureLod(uKeyMap, q.xy, 0.).r); if (d0 < z - .06) { near += d0; n++; }
  if (n < .5) return 1.;
  float r = clamp((z - near / n) / z * .034, .002, .02), s = 0.;
  for (int i = 0; i < taps; i++) { float f = float(i), a = spin + f * 2.39996; float d = keyLin(textureLod(uKeyMap, q.xy + vec2(cos(a), sin(a)) * r * sqrt((f + .5) / float(taps)), 0.).r); s += step(d, z - .05); }
  return 1. - s / float(taps) * smoothstep(.5, .36, max(e.x, e.y));
}`;

const PARS = /* glsl */`
varying vec3 vWp; uniform vec3 uLight;
#ifdef RC_FULL
uniform samplerCube uEnv; uniform vec3 uEnvMin, uEnvMax, uEnvPos; uniform float uEnvK;
vec3 roomReflection(vec3 r, float rough){
  vec3 t = (mix(uEnvMin, uEnvMax, step(vec3(0.), r)) - vWp) / (r + vec3(1e-5));
  vec3 h = vWp + r * max(0., min(t.x, min(t.y, t.z))) - uEnvPos;
  return min(textureLod(uEnv, h, 6.5 * rough * (1.75 - .75 * rough)).rgb, vec3(6.)) * uEnvK;
}
float rcNoise(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
${KEY_GLSL}
#endif`;
/** A broad highlight from the dominant direction. Lamps are large and soft, so the lobe is widened. */
const SPEC = /* glsl */`
PhysicalMaterial wide = material; wide.roughness = max(material.roughness, .22);
vec3 lv = normalize((viewMatrix * vec4(L, 0.)).xyz);`;
/** The flashlight is bright enough for a far wall, so what it does to something at arm's length is rolled off. */
const ROLL = /* glsl */`
{ float q = max(reflectedLight.directDiffuse.r, max(reflectedLight.directDiffuse.g, reflectedLight.directDiffuse.b)); reflectedLight.directDiffuse /= 1. + max(0., q - .6) * 1.05; reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(5.)); }`;
const BAKED = /* glsl */`
if (vBDir.w < 0.) { reflectedLight.directDiffuse *= .2; reflectedLight.indirectDiffuse += vBake * uLight * diffuseColor.rgb; }
else {
  vec3 wn = inverseTransformDirection(normal, viewMatrix), wg = inverseTransformDirection(nonPerturbedNormal, viewMatrix);
  float dl = length(vBDir.xyz), d = min(dl, 1.); vec3 L = vBDir.xyz / max(dl, 1e-4);
  float g0 = max(dot(wg, L), .24), nl = max(dot(wn, L), 0.);
  vec3 E = vBake * uLight;
  #ifdef RC_FULL
    float lit = keyLit(vWp + wg * .02, rcNoise(gl_FragCoord.xy) * 6.283, 10);
    if (lit < 1.) E *= 1. - (1. - lit) * uKey.w * min(1., d * 1.6) * mix(.5, 1., clamp(dot(L, normalize(uKey.xyz - vWp)), 0., 1.));
  #endif
  reflectedLight.indirectDiffuse += E * mix(1., min(nl / g0, 2.), d * .92) * material.diffuseContribution;
  #ifdef RC_FULL
    ${SPEC}
    reflectedLight.directSpecular += min(E * (d * nl / g0 * 2.4) * BRDF_GGX(lv, geometryViewDir, normal, wide), vec3(4.));
    vec3 F = material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y;
    float open = clamp(vBDir.w * 1.25, 0., 1.);
    reflectedLight.indirectSpecular += roomReflection(reflect(normalize(vWp - cameraPosition), wn), material.roughness) * uLight * F * open * open;
  #endif
}`;
const ACTOR = /* glsl */`
{
  float held = mix(.2, 1., smoothstep(.55, 1.5, length(vWp - cameraPosition))); reflectedLight.directDiffuse *= held; reflectedLight.directSpecular *= held; // the weapon in hand sits right beside the lens
  vec3 wn = inverseTransformDirection(normal, viewMatrix);
  float dl = length(uDir), d = min(dl, 1.); vec3 L = uDir / max(dl, 1e-4);
  float up = clamp(wn.y * .5 + .5, 0., 1.), nv = clamp(dot(normal, geometryViewDir), 0., 1.);
  float wrap = clamp((dot(wn, L) + .3) / 1.3, 0., 1.);
  vec3 E = mix(uLow, uLight * .8, up) * (1. - .62 * d) + uLight * d * wrap * wrap * 1.55;
  reflectedLight.indirectDiffuse += E * material.diffuseContribution;
  float rim = pow(1. - nv, 3.5) * (.25 + .75 * up);
  #ifdef RC_FULL
    ${SPEC}
    reflectedLight.directSpecular += min(uLight * (d * wrap * 2.2) * BRDF_GGX(lv, geometryViewDir, normal, wide), vec3(1.5)) * smoothstep(.02, .35, nv);
    vec3 F = material.specularColorBlended * material.dfg.x + material.specularF90 * material.dfg.y;
    reflectedLight.indirectSpecular += roomReflection(reflect(normalize(vWp - cameraPosition), wn), material.roughness) * F * mix(.45, 1., up) * smoothstep(0., .25, nv);
    reflectedLight.indirectDiffuse += uLight * rim * .1;
  #else
    reflectedLight.indirectDiffuse += uLight * rim * .16;
  #endif
}`;

/** With multisampling, a pixel only partly covered by a triangle is shaded at its centre, outside the triangle, where
 *  interpolated values overshoot and leave bright speckles along silhouettes. Centroid sampling keeps them inside. */
export function centroid(s: { vertexShader: string; fragmentShader: string }) {
  const fix = (t: string) => t.replace(/(^|[;\n])[ \t]*varying (?=(?:highp )?(?:vec3 (?:vWp|vBake|vNormal|vViewPosition)|vec4 vBDir|vec2 vDuv|float vSurf)\b)/g, '$1centroid varying ');
  const open = (t: string) => t.replace('#include <normal_pars_vertex>', THREE.ShaderChunk.normal_pars_vertex).replace('#include <normal_pars_fragment>', THREE.ShaderChunk.normal_pars_fragment);
  s.vertexShader = fix(open(s.vertexShader)); s.fragmentShader = fix(open(s.fragmentShader));
}

function patch(m: THREE.MeshStandardMaterial, baked: boolean): Lit {
  const u = m.userData as Lit['userData'];
  u.uLight = { value: new THREE.Color(1, 1, 1) }; u.uLow = { value: new THREE.Color(0, 0, 0) }; u.uDir = { value: new THREE.Vector3(0.1, 0.6, 0.1) }; u.env = newEnv(); u.actor = !baked;
  m.onBeforeCompile = s => {
    const e = baked && u.room ? roomEnv[u.room] : u.env;
    Object.assign(s.uniforms, { uLight: u.uLight, uLow: u.uLow, uDir: u.uDir, uEnv: e.tex, uEnvMin: e.min, uEnvMax: e.max, uEnvPos: e.pos, uEnvK: e.k }, keyShadow);
    const def = LIT.level > 0 ? '#define RC_FULL\n' : '';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp;${baked ? '\nattribute vec3 bake; attribute vec4 bakeDir; varying vec3 vBake; varying vec4 vBDir;' : ''}`)
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vec4 rcW = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          rcW = instanceMatrix * rcW;
        #endif
        vWp = (modelMatrix * rcW).xyz;${baked ? '\nvBake = bake; vBDir = vec4(bakeDir.w < 0. ? bakeDir.xyz : mat3(modelMatrix) * bakeDir.xyz, bakeDir.w);' : ''}`);
    s.fragmentShader = def + s.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${PARS}\n${baked ? 'varying vec3 vBake; varying vec4 vBDir;' : 'uniform vec3 uLow, uDir;'}`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n${ROLL}\n${baked ? BAKED : ACTOR}`);
    if (LIT.level > 0) centroid(s);
  };
  m.customProgramCacheKey = () => (baked ? 'rc-baked' : 'rc-actor') + LIT.level;
  return m as Lit;
}
/** Static geometry. Needs the `bake` and `bakeDir` attributes Part.finish() adds; `material.userData.uLight.value` scales it (flicker, power loss). */
export const bakedMaterial = (p: LitParams) => patch(new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, ...p }), true);
/** Moving things (rigs, doors, weapon models). Call setProbe each frame with SchoolView.probe(). */
export const actorMaterial = (p: LitParams) => patch(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, ...p }), false);
/** Lights an actor. Also takes the direction and room Stage last put in LIT. */
export function setProbe(m: THREE.Material, light: THREE.Color) {
  const u = (m as Lit).userData;
  u.uLight.value.copy(light); u.uLow.value.copy(light).multiplyScalar(0.35); u.uDir.value.copy(LIT.dir);
  if (LIT.room) bindRoom(m, LIT.room);
}
/** Points an actor material at a room's reflections. */
export function bindRoom(m: THREE.Material, id: RoomId) {
  const a = (m as Lit).userData.env, b = roomEnv[id]; if (!a) return;
  a.tex.value = b.tex.value; a.k.value = b.k.value; a.min.value.copy(b.min.value); a.max.value.copy(b.max.value); a.pos.value.copy(b.pos.value);
}
