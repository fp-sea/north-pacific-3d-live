// The camera's near clipping plane, as far out as the scene allows (user report 2026-12-17).
//
// A depth buffer stores each pixel's distance in steps whose size grows with distance squared over the near
// plane's distance. The near plane had been at a two-thousandth of the camera's distance. On a desktop GPU's
// 24-bit buffer that was fine, but an iPhone's 16-bit one has 256 times coarser steps. Zoomed out to the whole map
// they were thousands of km, so the ensemble's colour sheet (raised to the 500 mb height) and the lines under it
// fell into the same step along a latitude, and the map was cut there. Pushing the near plane out to just short of
// the nearest thing that can be drawn shrinks those steps a thousandfold in the far views and clips nothing.
//
// pos, dir: the camera's position and unit viewing direction, [x, y, z]; box: every drawable point lies within
// {x0, x1, y0, y1, z0, z1}; dist: the camera's distance to what it looks at. Returns the near plane's distance:
// 0.8 of the box's nearest corner along the view, never under the old dist / 2000 (or 1 km), which is also what is
// used when the camera is inside the box.
export function nearPlane(pos, dir, box, dist) {
  const floor = Math.max(1, dist / 2000);
  let min = Infinity;
  for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) for (const z of [box.z0, box.z1])
    min = Math.min(min, (x - pos[0]) * dir[0] + (y - pos[1]) * dir[1] + (z - pos[2]) * dir[2]);
  return min > 0 ? Math.max(floor, 0.8 * min) : floor;
}
