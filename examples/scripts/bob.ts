// Trusted Script component. Runs only in the native runtime, not Web Play.
function update(dt: number, self: AstraSelf): void {
  if (self.astra.version !== 1 || self.astra.elapsedSeconds === null) return;
  self.y = 1 + Math.sin(self.astra.elapsedSeconds) * 0.5;
  self.rotation.y += 30 * dt;
}
