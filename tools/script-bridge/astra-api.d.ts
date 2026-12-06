// Experimental native Script API. See docs/script-api.md for limits and lifecycle.
// Types describe the existing QuickJS host interface; they do not provide an
// implementation, sandbox, DOM, Node.js, file access, networking or modules.
interface AstraVector3 { x: number; y: number; z: number; }
interface AstraBodySnapshot {
  readonly index: number;
  readonly nodeIndex: number;
  readonly radius: number;
  readonly position: Readonly<AstraVector3>;
  readonly velocity: Readonly<AstraVector3>;
}
interface AstraRayHit {
  readonly kind: 0 | 1;
  readonly index: number;
  readonly nodeIndex: number;
  readonly distance: number;
  readonly point: Readonly<AstraVector3>;
  readonly normal: Readonly<AstraVector3>;
}
interface AstraFrameInfo {
  readonly version: 1;
  readonly nodeIndex: number;
  readonly elapsedSeconds: number | null;
}
interface AstraSelf {
  x: number; y: number; z: number;
  readonly rotation: AstraVector3;
  readonly scale: AstraVector3;
  readonly astra: AstraFrameInfo;
  readonly bodyCount: number;
  body(index: number): AstraBodySnapshot | null;
  bodyForNode(nodeIndex: number): AstraBodySnapshot | null;
  worldToParent(x: number, y: number, z: number): AstraVector3;
  parentToWorld(x: number, y: number, z: number): AstraVector3;
  raycast(x: number, y: number, z: number, dx: number, dy: number, dz: number,
    maxDistance: number, ignoreBody?: number, mask?: 1 | 2 | 3): AstraRayHit | null;
}
