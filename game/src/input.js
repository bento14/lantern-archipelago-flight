// Keyboard + mouse, abstracted into flight actions so physics never
// sees a raw key code. Toggle keys fire callbacks once per press.

export function makeInput(handlers) {
  const held = new Set();
  const mouse = { x: 0, y: 0, seen: false };

  const toggles = {
    KeyG: "gear",
    KeyF: "flaps",
    KeyC: "camera",
    KeyM: "mouseSteer",
    KeyP: "pause",
    KeyR: "restart",
    Enter: "confirm",
    Digit1: "mission1",
    Digit2: "mission2",
    Digit3: "mission3",
    Escape: "pause",
  };

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
    if (!e.repeat && toggles[e.code] && handlers[toggles[e.code]]) {
      handlers[toggles[e.code]]();
    }
    held.add(e.code);
  });
  window.addEventListener("keyup", (e) => held.delete(e.code));
  window.addEventListener("mousemove", (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
    mouse.seen = true;
  });
  window.addEventListener("blur", () => held.clear());

  return {
    // Snapshot of continuous actions for one physics step.
    read(state) {
      let pitch = 0;
      let bank = 0;
      if (held.has("ArrowUp")) pitch += 1;
      if (held.has("ArrowDown")) pitch -= 1;
      if (held.has("KeyA") || held.has("ArrowLeft")) bank -= 1;
      if (held.has("KeyD") || held.has("ArrowRight")) bank += 1;
      if (state.mouseSteer && mouse.seen) {
        bank = Math.max(-1, Math.min(1, mouse.x * 1.6));
        pitch = Math.max(-1, Math.min(1, -mouse.y * 1.4));
      }
      return {
        pitch,
        bank,
        throttleUp: held.has("KeyW"),
        throttleDown: held.has("KeyS"),
        brake: held.has("KeyB") || held.has("Space"),
      };
    },
    // For scripted staging (screenshots / playtest): pretend keys are held.
    hold(code) { held.add(code); },
    release(code) { held.delete(code); },
    clear() { held.clear(); },
  };
}
