/** Shaders of `backdrop-blur`, GLSL ES 3.00. They draw meshes, not filters. */

/**
 * One 5-tap pass of the blur along one axis, in texels: target texel plus `uOffset` in the source,
 * taps kept inside `uBounds`, so the edge of the region repeats.
 */
export const BLUR_PASS_VERTEX = `#version 300 es
in vec2 aPosition;

void main(void) {
    // A quad over the whole target.
    gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const BLUR_PASS_FRAGMENT = `#version 300 es
precision highp float;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec2 uSourceSize;
uniform vec2 uOffset;
uniform vec2 uStep;
uniform vec4 uBounds;

vec4 tap(vec2 at) {
    return texture(uTexture, clamp(at, uBounds.xy, uBounds.zw) / uSourceSize);
}

void main(void) {
    vec2 at = gl_FragCoord.xy + uOffset;
    finalColor = (tap(at - 2.0 * uStep) + tap(at + 2.0 * uStep)) * 0.153388
        + (tap(at - uStep) + tap(at + uStep)) * 0.221461
        + tap(at) * 0.250301;
}
`;

/** The box of the element, placed by the mesh's transform; `vFrame` is its place in the frame. */
export const GLASS_VERTEX = `#version 300 es
in vec2 aPosition;

uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uWorldColorAlpha;
uniform vec4 uColor;
// Box pixels to frame pixels.
uniform vec3 uRowX;
uniform vec3 uRowY;

out vec2 vBox;
out vec2 vFrame;
out float vAlpha;

void main(void) {
    mat3 matrix = uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix;
    gl_Position = vec4((matrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
    vBox = aPosition;
    vFrame = vec2(dot(uRowX, vec3(aPosition, 1.0)), dot(uRowY, vec3(aPosition, 1.0)));
    vAlpha = uColor.a * uWorldColorAlpha.a;
}
`;

/**
 * `k` is the coverage of the box, antialiased as a shape, times the opacity. With the erase blend
 * mode it takes k of the frame away, and with the add blend mode it puts k of the blur in its
 * place, on all four channels.
 */
const GLASS_COVERAGE = `#version 300 es
precision highp float;
in vec2 vBox;
in vec2 vFrame;
in float vAlpha;
out vec4 finalColor;

uniform vec2 uBoxSize;
uniform float uRadius;
uniform float uOpacity;

float coverage() {
    float r = min(uRadius, 0.5 * min(uBoxSize.x, uBoxSize.y));
    vec2 q = abs(vBox - 0.5 * uBoxSize) - 0.5 * uBoxSize + r;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    float aa = max(length(vec2(dFdx(d), dFdy(d))), 1e-4);
    return clamp(0.5 - d / aa, 0.0, 1.0) * uOpacity * vAlpha;
}
`;

export const GLASS_ERASE_FRAGMENT = `${GLASS_COVERAGE}
void main(void) {
    finalColor = vec4(0.0, 0.0, 0.0, coverage());
}
`;

export const GLASS_ADD_FRAGMENT = `${GLASS_COVERAGE}
uniform sampler2D uTexture;
// Top left corner of the region in frame pixels, and the region's size.
uniform vec4 uRegion;
uniform vec2 uSourceSize;

void main(void) {
    vec2 at = clamp(vFrame - uRegion.xy, vec2(0.5), uRegion.zw - 0.5);
    finalColor = texture(uTexture, at / uSourceSize) * coverage();
}
`;
