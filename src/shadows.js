import * as THREE from 'three';

/* Soft sun shadows. Contact edges stay crisp while shadows from things well above the ground, such as trees,
   arches and bridges, spread out as they would under a real sky. The map can only answer "is anything nearer than
   this?", so asking twice at two depths tells near blockers from far ones without a separate search.
   A light with a shadow radius above 3 gets this; anything smaller keeps the cheap five-tap filter. */
const NEAR = '(2.6/419.)'; // metres between the two questions, in units of the sun camera's 1-420 m range
const TAPS = `
  bool soft = shadowRadius > 3.; float rs = soft ? 1.7 : shadowRadius, small = 0., high = 0., wide = 0.;
  float phi = soft ? interleavedGradientNoise( gl_FragCoord.xy ) * 1.4 : .6; // the small filter is smooth by itself; noise only drew a weave on snow
  for ( int i = 0; i < 5; i ++ ) small += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 5, phi ) * rs * texelSize, shadowCoord.z ) );
  shadow = small * .2;
  if ( soft ) {
    for ( int i = 0; i < 4; i ++ ) high += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 4, phi ) * rs * texelSize, shadowCoord.z - ${NEAR} ) );
    for ( int i = 0; i < 9; i ++ ) wide += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 9, phi ) * shadowRadius * texelSize, shadowCoord.z - ${NEAR} ) );
    shadow = wide / 9. * ( 1. - clamp( high * .25 - shadow, 0., 1. ) );
  }
  vec2 rim = abs( shadowCoord.xy - .5 ); shadow = mix( shadow, 1., smoothstep( .43, .5, max( rim.x, rim.y ) ) );`;

export function softenShadows() {
  const C = THREE.ShaderChunk, src = C.shadowmap_pars_fragment, a = src.indexOf('vec2 radius = shadowRadius * texelSize;'), b = src.indexOf('* 0.2;', a);
  if (src.includes('bool soft')) return;
  if (a < 0 || b < 0) { console.warn('Shadow shader changed; keeping the standard filter.'); return; }
  C.shadowmap_pars_fragment = src.slice(0, a) + TAPS + src.slice(b + 6);
}
