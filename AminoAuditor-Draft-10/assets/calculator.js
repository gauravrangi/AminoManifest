// Local unit conversion only. Input values never enter URLs, storage, or measurement events.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('lab-math');
  if (!form) return;
  const panel = byId('calculator');
  const mass = byId('lab-mass'), volume = byId('lab-volume');
  const massUnit = byId('mass-unit'), volumeUnit = byId('volume-unit');
  const output = byId('lab-result'), [primary, secondary] = output.querySelectorAll('b');
  const formula = byId('lab-formula'), error = byId('lab-error');
  const format = n => String(Number(n.toPrecision(10)));
  function read(field) {
    const text = field.value.trim();
    const value = Number(text);
    const valid = /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && Number.isFinite(value) && value > 0;
    field.setAttribute('aria-invalid',String(!!text && !valid));
    return !text ? null : valid ? value : NaN;
  }
  function calculate() {
    const m = read(mass), v = read(volume);
    const mg = m * Number(massUnit.value);
    const ml = v * Number(volumeUnit.value);
    const badRange = m > 0 && v > 0 && ![mg,ml,mg/ml,mg/ml*1000].every(n=>Number.isFinite(n)&&n>0);
    const invalid = Number.isNaN(m) || Number.isNaN(v) || badRange;
    error.hidden = !invalid;
    error.textContent = badRange ? 'Use values within the supported numeric range.' : invalid ? 'Enter positive numbers. Use a decimal point for fractions.' : '';
    const ready = !invalid && m !== null && v !== null;
    primary.textContent = ready ? format(mg / ml) : '—';
    secondary.textContent = ready ? format(mg / ml * 1000) : '—';
    formula.textContent = ready ? format(mg) + ' mg ÷ ' + format(ml) + ' mL' : 'Total mass ÷ final solution volume';
    output.classList.toggle('ready', ready);
    output.classList.toggle('long', primary.textContent.length > 8);
  }
  form.addEventListener('input',calculate);
  form.addEventListener('change',calculate);
  form.addEventListener('submit',event=>{event.preventDefault();calculate()});
  form.addEventListener('reset',()=>setTimeout(()=>{calculate();mass.focus()},0));
  function reveal() {
    if (panel.tagName !== 'DETAILS' || location.hash !== '#calculator') return;
    panel.open = true;
    requestAnimationFrame(()=>panel.scrollIntoView({block:'start'}));
  }
  form.hidden = false;
  calculate();
  reveal();
  window.addEventListener('hashchange',reveal);
  window.addEventListener('pageshow',calculate);
})();
