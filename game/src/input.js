// input.js — keyboard and mouse, abstracted into flight actions.
// One job: turn raw keys into named actions (throttle, pitch, bank...)
// so physics never reads a key code. Skill rule: input abstraction first.

export function createInput(canvas) {
  const held = new Set();
  const pressed = new Set();
  const mouse = { x: 0.5, y: 0.5, down: false };

  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
      event.preventDefault();
    }
    if (!held.has(key)) pressed.add(key);
    held.add(key);
  });
  window.addEventListener("keyup", (event) => held.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => held.clear());

  canvas.addEventListener("mousemove", (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse.x = (event.clientX - rect.left) / rect.width;
    mouse.y = (event.clientY - rect.top) / rect.height;
  });
  canvas.addEventListener("mousedown", () => { mouse.down = true; });
  window.addEventListener("mouseup", () => { mouse.down = false; });

  return {
    held, pressed, mouse,
    // Consume one-shot presses once per frame so toggles fire exactly once.
    takePress(key) {
      const had = pressed.has(key);
      pressed.delete(key);
      return had;
    },
    clearPresses() { pressed.clear(); },
  };
}

// Read the current action axes from held keys (and the mouse, when the
// pilot has toggled mouse-steer with M). Values are -1..1.
export function readActions(input, mouseSteer) {
  const h = input.held;
  const actions = {
    throttleUp: h.has("w") || h.has("shift"),
    throttleDown: h.has("s"),
    pitchUp: h.has("arrowup"),
    pitchDown: h.has("arrowdown"),
    bankLeft: h.has("a") || h.has("arrowleft"),
    bankRight: h.has("d") || h.has("arrowright"),
    brake: h.has("b") || h.has(" "),
    pitchAxis: 0,
    bankAxis: 0,
  };
  if (actions.pitchUp) actions.pitchAxis += 1;
  if (actions.pitchDown) actions.pitchAxis -= 1;
  if (actions.bankLeft) actions.bankAxis -= 1;
  if (actions.bankRight) actions.bankAxis += 1;
  if (mouseSteer) {
    actions.bankAxis = clamp((input.mouse.x - 0.5) * 2.4, -1, 1);
    actions.pitchAxis = clamp((0.5 - input.mouse.y) * 2.2, -1, 1);
    if (input.mouse.down) actions.throttleUp = true;
  }
  return actions;
}

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Shortest signed angle from a to b, in radians.
export function angleDelta(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
