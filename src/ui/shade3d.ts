// B20 (pass 19): the faces of a 3D box read apart. The stage draws with unlit materials (page tokens only, no scene lights), so
// the shading is painted. A box's name is written on its top in the page's ink, so that face stays within a few steps of the
// fill (white in the light theme; a touch lighter in the dark theme, so a box on a container's floor is not lost in it). A
// container's own top is the other way (a touch darker in the light theme), so a box reads apart from what holds it. Light theme: light falls from above, a little from the left and the front, so
// the front is a step darker than the top, the left darker again, the right and the back darkest (each moves toward the
// thing's edge colour and a little ink). Dark theme: the sides step up in lightness the other way (front, left, right), as
// the dark theme's sides always were lighter than its top. 0.10.0 gave all four sides one colour, so a box was a top over
// one flat side and its front, left and right did not read apart.
import { Color } from "three";

export type Faces = { top: Color; front: Color; left: Color; right: Color; back: Color; bottom: Color };
// how far each face moves from the fill toward the shade colour: [light theme, dark theme]
export const FACE_K = { top: [0, 0.16], topOfContainer: [0.1, 0], front: [0.38, 0.5], left: [0.52, 0.65], right: [0.66, 0.8], back: [0.66, 0.8], bottom: [0.7, 0.84] } as const;

/** a theme is dark when its surface is */
export const isDark = (surface: Color) => 0.2126 * surface.r + 0.7152 * surface.g + 0.0722 * surface.b < 0.2;

/** the six faces of a box with this fill and edge colour (ink: the page's text colour) */
export function faceColours(fill: Color, line: Color, ink: Color, dark: boolean, container = false): Faces {
  const to = dark ? line : line.clone().lerp(ink, 0.25);
  const at = (i: 0 | 1) => (k: readonly [number, number]) => fill.clone().lerp(to, k[i]);
  const f = at(dark ? 1 : 0);
  return { top: f(container ? FACE_K.topOfContainer : FACE_K.top), front: f(FACE_K.front), left: f(FACE_K.left), right: f(FACE_K.right), back: f(FACE_K.back), bottom: f(FACE_K.bottom) };
}
/** CIE lightness (0 to 100) of a colour as the screen shows it */
export function lightness(c: Color): number {
  const { r, g, b } = c.clone(); // linear working space
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y;
}
