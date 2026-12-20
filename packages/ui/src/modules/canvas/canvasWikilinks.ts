export type CanvasWikilinkResolution =
  | { status: 'resolved'; path: string }
  | { status: 'missing' }
  | { status: 'ambiguous' };
