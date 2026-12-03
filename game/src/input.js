// Keyboard input: arrows or WASD to drive, Space to drift, P or Escape to pause, Enter to
// confirm on the title and finish screens. The game also reads the mouse: clicking the big
// START button on the title screen (or anywhere on the finish screen) does the same as Enter.
// Held keys are tracked in a set so the loop can poll them every frame.

export const ACTION_CONFIRM = 'confirm';
export const ACTION_PAUSE = 'pause';

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
};

export function createInput(canvas, onAction) {
  const held = new Set();
  let mouseDown = false;

  function onKeyDown(event) {
    if (event.code === 'Enter' || event.code === 'NumpadEnter') {
      onAction(ACTION_CONFIRM);
      event.preventDefault();
      return;
    }
    if (event.code === 'KeyP' || event.code === 'Escape') {
      onAction(ACTION_PAUSE);
      event.preventDefault();
      return;
    }
    const action = KEYMAP[event.code];
    if (action) {
      held.add(action);
      event.preventDefault();
    }
  }

  function onKeyUp(event) {
    const action = KEYMAP[event.code];
    if (action) held.delete(action);
  }

  function onBlur() {
    held.clear();
  }

  function onMouseDown(event) {
    mouseDown = true;
    if (event.target === canvas) onAction(ACTION_CONFIRM);
  }

  function onMouseUp() {
    mouseDown = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  canvas.addEventListener('mousedown', onMouseDown);
  window.addEventListener('mouseup', onMouseUp);

  return {
    /** The drive input for this frame, in the shape car.step expects. */
    drive() {
      return {
        throttle: held.has('up'),
        brake: held.has('down'),
        steer: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0),
        drift: held.has('drift'),
      };
    },
    /** True while the mouse button is held anywhere (for the title screen's button). */
    get mouseDown() {
      return mouseDown;
    },
  };
}
