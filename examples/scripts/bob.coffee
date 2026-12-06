# Trusted Script component. Runs only in the native runtime, not Web Play.
update = (dt, self) ->
  return unless self.astra.version is 1 and self.astra.elapsedSeconds isnt null
  self.y = 1 + Math.sin(self.astra.elapsedSeconds) * 0.5
  self.rotation.y += 30 * dt
  return
