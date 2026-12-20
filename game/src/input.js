// input.js — keyboard and mouse abstracted into flight actions, never raw keys in physics.
export const input = {
  throttleUp: false, throttleDown: false,
  pitchUp: false, pitchDown: false,
  bankLeft: false, bankRight: false,
  brake: false,
  mouseX: 0.5, mouseY: 0.5, mouseSeen: false,
};

const KEYMAP = {
  KeyW: 'throttleUp', KeyS: 'throttleDown',
  ArrowUp: 'pitchUp', ArrowDown: 'pitchDown',
  KeyA: 'bankLeft', ArrowLeft: 'bankLeft',
  KeyD: 'bankRight', ArrowRight: 'bankRight',
  KeyB: 'brake', Space: 'brake',
};

export function installInput(canvas, onAction) {
  window.addEventListener('keydown', (event) => {
    const action = KEYMAP[event.code];
    if (action) {
      input[action] = true;
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
      return;
    }
    onAction(event.code);
  });
  window.addEventListener('keyup', (event) => {
    const action = KEYMAP[event.code];
    if (action) input[action] = false;
  });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    input.mouseX = (event.clientX - rect.left) / rect.width;
    input.mouseY = (event.clientY - rect.top) / rect.height;
    input.mouseSeen = true;
  });
  canvas.addEventListener('click', (event) => {
    const rect = canvas.getBoundingClientRect();
    onAction('Click', {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    });
  });
}

// Desired pitch/bank in radians from keys, or from mouse offset when mouse-steer is on.
export function controlTargets(state) {
  let pitch = 0;
  let bank = 0;
  if (input.pitchUp) pitch += 0.30;
  if (input.pitchDown) pitch -= 0.26;
  if (input.bankLeft) bank -= 0.72;
  if (input.bankRight) bank += 0.72;
  if (state.mouseSteer && input.mouseSeen) {
    bank = (input.mouseX - 0.5) * 1.5;
    pitch = (0.5 - input.mouseY) * 0.62;
  }
  return { pitch, bank };
}
