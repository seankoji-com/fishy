/** The device preference is a floor. Fishy can reduce motion on any device. */
export function setupMotion(button: HTMLButtonElement) {
  const device = matchMedia('(prefers-reduced-motion: reduce)');
  let reduce = false;
  try {
    reduce = localStorage.getItem('fishy.motion') === 'calm';
  } catch {
    // Settings still work in this tab.
  }

  function apply() {
    const calm = device.matches || reduce;
    document.documentElement.classList.toggle('calm', calm);
    button.setAttribute('aria-pressed', String(calm));
    button.setAttribute('aria-disabled', String(device.matches));
    button.textContent = device.matches ? 'Calm (device)' : calm ? 'Calm On' : 'Calm Off';
  }

  button.addEventListener('click', () => {
    if (device.matches) return;
    reduce = !reduce;
    apply();
    try {
      localStorage.setItem('fishy.motion', reduce ? 'calm' : 'normal');
    } catch {
      // Keep the in-memory choice.
    }
  });
  device.addEventListener('change', apply);
  apply();
}

export function reducedMotion() {
  return document.documentElement.classList.contains('calm');
}
