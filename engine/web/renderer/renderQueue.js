/** Sort refractive surfaces far-to-near before screen-space compositing. */
export function sortGlassBackToFront(queue, camera) {
  const dist2 = e => {
    const x=e.position.x-camera.x, y=e.position.y-camera.y, z=e.position.z-camera.z;
    return x*x+y*y+z*z;
  };
  queue.sort((a,b)=>dist2(b)-dist2(a));
  return queue;
}
