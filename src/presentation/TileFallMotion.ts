const smooth = (value: number) => { const t = Math.max(0, Math.min(1, value)); return t * t * t * (t * (t * 6 - 15) + 10); };

export const fallContact = (distance: number) => .64 + Math.min(6, distance) / 60;

/** Accelerating fall followed by compression, a tiny rebound and a planted settle. */
export function tileFallPose(progress: number, distance: number, reduced = false) {
  const t = Math.max(0, Math.min(1, progress)), drop = Math.max(0, distance);
  if (reduced) return { y: 0, stretchX: 1, stretchY: 1, alpha: t };
  if (!drop || t >= 1) return { y: 0, stretchX: 1, stretchY: 1, alpha: 1 };
  const contact = fallContact(drop);
  let y = 0, stretchX = 1, stretchY = 1;
  if (t < contact) {
    const fall = t / contact;
    y = -drop * (1 - fall * fall);
    stretchY = 1 + .12 * fall * fall; stretchX = 1 / stretchY;
  } else {
    const landing = (t - contact) / (1 - contact);
    if (landing < .3) {
      const hit = smooth(landing / .3);
      stretchX = 1 / 1.12 + (1.17 - 1 / 1.12) * hit;
      stretchY = 1.12 - .3 * hit;
    } else if (landing < .65) {
      const rebound = smooth((landing - .3) / .35);
      stretchX = 1.17 - .21 * rebound; stretchY = .82 + .23 * rebound;
      y = -.045 * Math.sin(rebound * Math.PI / 2);
    } else {
      const settle = smooth((landing - .65) / .35);
      stretchX = .96 + .04 * settle; stretchY = 1.05 - .05 * settle;
      y = -.045 * (1 - settle);
    }
  }
  // Compensate around the feet rather than letting the body sink into its destination cell.
  y += (1 - stretchY) * .38;
  return { y, stretchX, stretchY, alpha: smooth(t / .1) };
}
