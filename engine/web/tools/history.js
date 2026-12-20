/**
 * AstraForge 3D — Editor Undo/Redo History (v2.1)
 * Snapshot-based: cheap for scenes of a few hundred entities, robust and simple.
 */
export class HistoryStack {
  constructor(maxDepth = 60) {
    this.maxDepth = maxDepth;
    this.undoStack = [];
    this.redoStack = [];
    this._suppress = false;
    this.onChange = null; // callback(undoLen, redoLen)
  }

  push(snapshotJson) {
    if (this._suppress) return;
    const last = this.undoStack[this.undoStack.length - 1];
    if (last === snapshotJson) return; // dedupe identical consecutive states
    this.undoStack.push(snapshotJson);
    if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    this.redoStack.length = 0;
    if (this.onChange) this.onChange(this.undoStack.length, 0);
  }

  get canUndo() { return this.undoStack.length > 1; }
  get canRedo() { return this.redoStack.length > 0; }

  /** Returns previous snapshot string or null. */
  undo(currentSnapshotJson) {
    if (!this.canUndo) return null;
    if (this.undoStack[this.undoStack.length - 1] !== currentSnapshotJson) {
      this.undoStack.push(currentSnapshotJson);
      if (this.undoStack.length > this.maxDepth) this.undoStack.shift();
    }
    const top = this.undoStack.pop();
    this.redoStack.push(top);
    const prev = this.undoStack[this.undoStack.length - 1];
    if (this.onChange) this.onChange(this.undoStack.length, this.redoStack.length);
    return prev || null;
  }

  /** Returns next snapshot string or null. */
  redo(currentSnapshotJson) {
    if (!this.redoStack.length) return null;
    if (this.undoStack[this.undoStack.length - 1] !== currentSnapshotJson) {
      this.undoStack.push(currentSnapshotJson);
    }
    const next = this.redoStack.pop();
    this.undoStack.push(next);
    if (this.onChange) this.onChange(this.undoStack.length, this.redoStack.length);
    return next;
  }

  clear(initialSnapshotJson) {
    this.undoStack = initialSnapshotJson ? [initialSnapshotJson] : [];
    this.redoStack.length = 0;
    if (this.onChange) this.onChange(this.undoStack.length, 0);
  }
}
