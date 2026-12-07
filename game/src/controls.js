// Keyboard and mouse for Senja Cup. Movement is WASD or arrows; Shift sprints
// (stamina); Space passes; X shoots; a left click passes toward the cursor and a
// right click shoots; P pauses, R restarts, M mutes. The boot loop reads this state
// once a frame, and the screenshot stager drives it with fake input instead.
export function createControls(canvas) {
  const keys = new Set();
  const state = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    passPressed: false,
    shootPressed: false,
    pausePressed: false,
    restartPressed: false,
    mutePressed: false,
    confirmPressed: false,
    mouseX: 0,
    mouseY: 0,
    mousePass: false,
    mouseShoot: false,
    pointerSeen: false,
  };

  const MOVE_KEYS = {
    ArrowLeft: [-1, 0], KeyA: [-1, 0],
    ArrowRight: [1, 0], KeyD: [1, 0],
    ArrowUp: [0, -1], KeyW: [0, -1],
    ArrowDown: [0, 1], KeyS: [0, 1],
  };

  function recompute() {
    let x = 0;
    let y = 0;
    for (const code of keys) {
      const dir = MOVE_KEYS[code];
      if (dir) {
        x += dir[0];
        y += dir[1];
      }
    }
    const len = Math.hypot(x, y) || 1;
    state.moveX = x / len;
    state.moveY = y / len;
    state.sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
  }

  function onKeyDown(event) {
    if (event.repeat) return;
    keys.add(event.code);
    if (event.code === 'Space') { state.passPressed = true; event.preventDefault(); }
    if (event.code === 'KeyX') state.shootPressed = true;
    if (event.code === 'KeyP' || event.code === 'Escape') state.pausePressed = true;
    if (event.code === 'KeyR') state.restartPressed = true;
    if (event.code === 'KeyM') state.mutePressed = true;
    if (event.code === 'Enter') state.confirmPressed = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) event.preventDefault();
    recompute();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
    recompute();
  }

  function pointerPosition(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function onPointerMove(event) {
    const pos = pointerPosition(event);
    state.mouseX = pos.x;
    state.mouseY = pos.y;
    state.pointerSeen = true;
  }

  function onPointerDown(event) {
    const pos = pointerPosition(event);
    state.mouseX = pos.x;
    state.mouseY = pos.y;
    state.pointerSeen = true;
    if (event.button === 0) state.mousePass = true;
    if (event.button === 2) state.mouseShoot = true;
    event.preventDefault();
  }

  function onContextMenu(event) {
    event.preventDefault();
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('contextmenu', onContextMenu);

  /** Edge-triggered buttons are consumed once a frame, so one press is one action. */
  state.consumeEdges = () => {
    const edges = {
      pass: state.passPressed || state.mousePass,
      shoot: state.shootPressed || state.mouseShoot,
      pause: state.pausePressed,
      restart: state.restartPressed,
      mute: state.mutePressed,
      confirm: state.confirmPressed,
    };
    state.passPressed = false;
    state.shootPressed = false;
    state.pausePressed = false;
    state.restartPressed = false;
    state.mutePressed = false;
    state.confirmPressed = false;
    state.mousePass = false;
    state.mouseShoot = false;
    return edges;
  };

  /** The screenshot stager drives the game with this instead of real input. */
  state.drive = (moveX, moveY, sprint, pass, shoot) => {
    state.moveX = moveX;
    state.moveY = moveY;
    state.sprint = sprint;
    state.passPressed = pass;
    state.shootPressed = shoot;
  };

  return state;
}
