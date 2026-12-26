/**
 * Fragment shaders of the effect filters, GLSL ES 3.00 as Pixi 8 takes it. Texels are
 * premultiplied. Each mirrors the formulas of `models/effects/effect-math.ts`.
 *
 * Filter textures have one texel per output pixel (see `effect-chain.ts`), so "one texel" is "one
 * output pixel". `uInputSize`, `uInputPixel` and `uInputClamp` are Pixi's.
 */

// Without the version line Pixi compiles GLSL ES 1.00, which has no `textureLod` or `texelFetch`.
const HEADER = `#version 300 es
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
`;

/** GLSL's smoothstep, and its step where the edges meet or cross. */
const RAMP = `
float ramp(float low, float high, float x) {
    return high <= low ? step(low, x) : smoothstep(low, high, x);
}
`;

/** Chroma key, luma key, color correction, LUT, duotone, on the straight color. */
export const GRADE_FRAGMENT = `${HEADER}
// Chroma key (0 off, 1 chroma, 2 color), luma key (0 off, 1 on, 2 inverted), color correction on.
uniform vec3 uMode;
// The key color and the similarity.
uniform vec4 uKey;
// Chroma smoothness and spill, luma threshold and smoothness.
uniform vec4 uEdges;
// Brightness, contrast, saturation, temperature.
uniform vec4 uAdjust;
// The rows of the hue matrix.
uniform vec3 uHueR;
uniform vec3 uHueG;
uniform vec3 uHueB;
uniform float uGamma;
// The LUT's points per axis (0 off), the width of its texture and the intensity.
uniform vec3 uLut;
uniform vec3 uLutMin;
uniform vec3 uLutMax;
// The table, see \`lut-atlas.ts\`.
uniform highp sampler2D uLutTexture;
// The duotone's shadow color and amount (0 off), and its highlight color.
uniform vec4 uDuoShadow;
uniform vec3 uDuoHighlight;
${RAMP}
float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 cbcr(vec3 c) {
    return vec2(dot(c, vec3(-0.114572, -0.385428, 0.5)), dot(c, vec3(0.5, -0.454153, -0.045847)));
}

vec3 lutPoint(highp ivec3 at) {
    highp int size = int(uLut.x);
    highp int width = int(uLut.y);
    highp int index = at.x + size * (at.y + size * at.z);
    return texelFetch(uLutTexture, ivec2(index % width, index / width), 0).rgb;
}

// Trilinear between the eight points around the color.
vec3 lookUp(vec3 c) {
    vec3 p = clamp((c - uLutMin) / (uLutMax - uLutMin), 0.0, 1.0) * (uLut.x - 1.0);
    highp ivec3 low = min(ivec3(floor(p)), ivec3(int(uLut.x) - 2));
    vec3 f = p - vec3(low);
    vec3 near = mix(
        mix(lutPoint(low), lutPoint(low + ivec3(1, 0, 0)), f.x),
        mix(lutPoint(low + ivec3(0, 1, 0)), lutPoint(low + ivec3(1, 1, 0)), f.x),
        f.y);
    vec3 far = mix(
        mix(lutPoint(low + ivec3(0, 0, 1)), lutPoint(low + ivec3(1, 0, 1)), f.x),
        mix(lutPoint(low + ivec3(0, 1, 1)), lutPoint(low + ivec3(1, 1, 1)), f.x),
        f.y);
    return mix(near, far, f.z);
}

void main(void) {
    vec4 texel = texture(uTexture, vTextureCoord);
    float a = texel.a;
    vec3 c = a > 0.0 ? texel.rgb / a : vec3(0.0);

    if (uMode.x == 1.0) {
        float d = distance(cbcr(c), cbcr(uKey.rgb));
        float t = 0.5 * uKey.a;
        float keep = ramp(t, t + 0.5 * uEdges.x, d);
        float clean = ramp(t, t + 0.5 * uEdges.y, d);
        c = mix(vec3(luma(c)), c, clean);
        a *= keep;
    } else if (uMode.x == 2.0) {
        float d = distance(c, uKey.rgb) / sqrt(3.0);
        a *= ramp(uKey.a, uKey.a + uEdges.x, d);
    }

    if (uMode.y != 0.0) {
        float keep = ramp(uEdges.z, uEdges.z + uEdges.w, luma(c));
        a *= uMode.y == 2.0 ? 1.0 - keep : keep;
    }

    if (uMode.z != 0.0) {
        c += vec3(uAdjust.x);
        c = (c - 0.5) * (1.0 + uAdjust.y) + 0.5;
        c = mix(vec3(luma(c)), c, 1.0 + uAdjust.z);
        c = vec3(dot(uHueR, c), dot(uHueG, c), dot(uHueB, c));
        c += uAdjust.w * vec3(0.1, 0.0, -0.1);
        c = clamp(c, 0.0, 1.0);
        // pow(0, y) is not defined by every driver.
        c = mix(vec3(0.0), pow(c, vec3(1.0 / uGamma)), vec3(greaterThan(c, vec3(0.0))));
    }

    if (uLut.x > 0.0) {
        c = mix(c, clamp(lookUp(c), 0.0, 1.0), uLut.z);
    }

    if (uDuoShadow.a > 0.0) {
        c = mix(c, mix(uDuoShadow.rgb, uDuoHighlight, luma(c)), uDuoShadow.a);
    }

    finalColor = vec4(c * a, a);
}
`;

/** Unsharp mask over the four direct neighbors, clamped to the layer edge, on premultiplied texels. */
export const SHARPEN_FRAGMENT = `${HEADER}
uniform highp vec4 uInputPixel;
uniform highp vec4 uInputClamp;
uniform float uStrength;

vec4 tap(vec2 uv) {
    return texture(uTexture, clamp(uv, uInputClamp.xy, uInputClamp.zw));
}

void main(void) {
    vec4 p = tap(vTextureCoord);
    vec2 dx = vec2(uInputPixel.z, 0.0);
    vec2 dy = vec2(0.0, uInputPixel.w);
    vec3 around = tap(vTextureCoord - dy).rgb + tap(vTextureCoord + dy).rgb + tap(vTextureCoord + dx).rgb +
        tap(vTextureCoord - dx).rgb;
    vec3 rgb = p.rgb + uStrength * (4.0 * p.rgb - around);
    finalColor = vec4(clamp(rgb, vec3(0.0), vec3(p.a)), p.a);
}
`;

/** Blocks start at the top left corner of the output frame. Each takes the texel under its center. */
export const PIXELATE_FRAGMENT = `${HEADER}
uniform highp vec4 uInputSize;
uniform highp vec4 uInputPixel;
uniform highp vec4 uInputClamp;
// Output pixel at the texture's top left corner, output pixels per screen pixel.
uniform vec3 uOrigin;
uniform float uSize;

void main(void) {
    vec2 at = uOrigin.xy + vTextureCoord * uInputSize.xy * uOrigin.z;
    // The block's output pixel, then the texel under its center.
    vec2 pixel = floor((floor(at / uSize) + 0.5) * uSize);
    vec2 uv = (pixel + 0.5 - uOrigin.xy) / uOrigin.z * uInputSize.zw;
    ivec2 last = ivec2(floor(uInputClamp.zw * uInputPixel.xy));
    finalColor = texelFetch(uTexture, clamp(ivec2(floor(uv * uInputPixel.xy)), ivec2(0), last), 0);
}
`;

export const COPY_FRAGMENT = `${HEADER}
void main(void) {
    finalColor = texture(uTexture, vTextureCoord);
}
`;

/**
 * Shadow at the bottom, then glow, then outline, then the layer, all source-over, then the element's
 * opacity. The shadow and glow textures hold the layer blurred; only their alpha counts.
 */
export const EDGES_FRAGMENT = `${HEADER}
uniform highp vec4 uInputPixel;
uniform highp vec4 uInputClamp;
uniform sampler2D uShadowTexture;
uniform sampler2D uGlowTexture;

// Color and opacity of each; opacity 0 is off.
uniform vec4 uShadow;
uniform vec4 uGlow;
uniform vec4 uOutline;
// Shadow offset in pixels, glow strength, outline width.
uniform vec4 uAmount;
uniform float uOpacity;

// The alpha at uv, between texels; nothing outside the layer.
float alphaAt(sampler2D source, vec2 uv) {
    vec2 end = uInputClamp.zw + 0.5 * uInputPixel.zw;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, end))) {
        return 0.0;
    }
    return texture(source, clamp(uv, uInputClamp.xy, uInputClamp.zw)).a;
}

vec4 over(vec4 top, vec4 under) {
    return top + under * (1.0 - top.a);
}

void main(void) {
    // One texel is one output pixel.
    vec2 pixel = uInputPixel.zw;
    vec4 color = vec4(0.0);
    if (uShadow.a > 0.0) {
        float s = alphaAt(uShadowTexture, vTextureCoord - uAmount.xy * pixel) * uShadow.a;
        color = vec4(uShadow.rgb * s, s);
    }
    if (uGlow.a > 0.0) {
        float g = clamp(alphaAt(uGlowTexture, vTextureCoord) * uAmount.z, 0.0, 1.0) * uGlow.a;
        color = over(vec4(uGlow.rgb * g, g), color);
    }
    if (uOutline.a > 0.0) {
        float most = 0.0;
        for (int k = 0; k < 16; k++) {
            float angle = 6.283185307179586 * float(k) / 16.0;
            vec2 step = vec2(cos(angle), sin(angle)) * uAmount.w * pixel;
            most = max(most, alphaAt(uTexture, vTextureCoord + step));
            most = max(most, alphaAt(uTexture, vTextureCoord + 0.5 * step));
        }
        float o = most * uOutline.a;
        color = over(vec4(uOutline.rgb * o, o), color);
    }
    finalColor = over(texture(uTexture, vTextureCoord), color) * uOpacity;
}
`;

/**
 * The steps that need to know where a pixel is in the element box, then the element's opacity. The
 * mask texel is read premultiplied, so its coverage is red times alpha, as Pixi's alpha mask and
 * Program Output read it.
 */
export const SHADE_FRAGMENT = `${HEADER}
uniform highp vec4 uInputSize;
uniform sampler2D uMaskTexture;

// Output pixel at the texture's top left corner, output pixels per screen pixel.
uniform vec3 uOrigin;
// Output pixels to box pixels.
uniform vec3 uRowX;
uniform vec3 uRowY;
uniform vec2 uBox;
// Vignette strength (0 off), size and softness.
uniform vec3 uVignette;
// Width of the soft edge in box pixels, 0 off.
uniform float uFeather;
// Mask on, mask inverted.
uniform vec2 uMask;
uniform float uOpacity;
${RAMP}
void main(void) {
    vec4 texel = texture(uTexture, vTextureCoord);
    vec3 at = vec3(uOrigin.xy + vTextureCoord * uInputSize.xy * uOrigin.z, 1.0);
    vec2 q = vec2(dot(uRowX, at), dot(uRowY, at));
    vec2 uv = q / uBox;

    if (uVignette.x > 0.0) {
        // 0 in the center, 1 in a corner.
        float d = length((uv - 0.5) * 2.0) / sqrt(2.0);
        float edge = 1.0 - uVignette.y;
        texel.rgb *= 1.0 - uVignette.x * ramp(edge, edge + max(uVignette.z, 0.001), d);
    }

    if (uFeather > 0.0) {
        vec2 toEdge = min(q, uBox - q);
        texel *= ramp(0.0, uFeather, min(toEdge.x, toEdge.y));
    }

    if (uMask.x != 0.0) {
        bool inside = all(greaterThanEqual(uv, vec2(0.0))) && all(lessThanEqual(uv, vec2(1.0)));
        vec4 cover = textureLod(uMaskTexture, uv, 0.0);
        float coverage = cover.r * cover.a;
        if (uMask.y != 0.0) {
            coverage = 1.0 - coverage;
        }
        texel *= inside ? coverage : uMask.y;
    }

    finalColor = texel * uOpacity;
}
`;
