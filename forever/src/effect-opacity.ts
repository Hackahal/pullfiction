// Apply SpellVisualEffectName opacity after the material's own alpha test.
// Premultiplied blends need RGB attenuation. Modulate and Modulate2x fade
// toward their neutral multipliers. Straight alpha and SRC_ALPHA additive
// blends already multiply source RGB by the final alpha.
export const effectOpacity = `
  uniform float effectAlpha;
  vec4 fadeEffect(vec4 c) {
    #ifdef PLAN_PREVIEW
      // Teal plan previews retain the emitter's light and dark detail.
      // A subtle hatch also distinguishes them without relying on hue.
      float stripe = smoothstep(0.28, 0.48, abs(fract((gl_FragCoord.x + gl_FragCoord.y) / 11.) - 0.5));
      #if BLEND == 5 || BLEND == 6
        // Modulation is neutral at white (or half white). Do not color
        // transparent texels at the boundary of the effect quad.
        float neutral = BLEND == 5 ? 1.0 : 0.5;
        float mask = max(0., neutral - min(min(c.r,c.g),c.b));
        c.rgb = vec3(neutral) - mask * vec3(1.,.24,.35) * (1. - .24 * stripe);
      #else
        float light = max(max(c.r,c.g),c.b);
        c.rgb = light * mix(vec3(.12,1.,.85),vec3(.64,1.,.96),stripe*.67);
      #endif
    #endif
    #if BLEND == 5
      c.rgb = mix(vec3(1.), c.rgb, effectAlpha);
    #elif BLEND == 6
      c.rgb = mix(vec3(0.5), c.rgb, effectAlpha);
    #elif BLEND == 3 || BLEND == 7 || defined(PREMULTIPLY_ADD) && BLEND == 4
      c.rgb *= effectAlpha;
    #endif
    c.a *= effectAlpha;
    return c;
  }
`;
