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

/** Chroma key, luma key, color correction, on the straight color. */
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
${RAMP}
float luma(vec3 c) {
    return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

vec2 cbcr(vec3 c) {
    return vec2(dot(c, vec3(-0.114572, -0.385428, 0.5)), dot(c, vec3(0.5, -0.454153, -0.045847)));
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
