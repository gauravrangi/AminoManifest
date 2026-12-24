// Local arithmetic only. No field values enter URLs, storage or measurement events.
(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('lab-math');
  if (!form) return;
  const panel = byId('calculator');
  const output = byId('lab-result'), [primary, secondary] = output.querySelectorAll('b');
  const formula = byId('lab-formula'), error = byId('lab-error');
  const draw = byId('lab-draw'), units = byId('lab-units'), ml = byId('lab-ml');
  const marks = byId('lab-marks'), fill = byId('lab-fill'), hint = byId('lab-hint');

  // Base units are mg and mL. Keep 18 decimal places plus three for µg and µL
  // so comparisons at a vial or syringe boundary never depend on floating point.
  const base = 10n ** 21n;
  const factors = {'0.001': 1n, '1': 1000n, '1000': 1000000n};
  function read(name) {
    const field = byId('lab-' + name);
    const text = field.value.trim();
    const factor = factors[byId(name + '-unit').value];
    let value = null;
    if (text && text.length <= 18 && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) && factor) {
      const [whole, fraction = ''] = text.split('.');
      value = BigInt(whole + fraction.padEnd(18, '0')) * factor;
    }
    field.setAttribute('aria-invalid', String(!!text && !value));
    return text ? value || 0n : null;
  }

  const format = n => String(Number(n.toPrecision(12)));
  function concentration(mass, volume) {
    const ready = !!(mass && volume);
    const ratio = ready ? Number(mass) / Number(volume) : 0;
    primary.textContent = ready ? format(ratio) : '—';
    secondary.textContent = ready ? format(ratio * 1000) : '—';
    formula.textContent = ready
      ? format(Number(mass) / Number(base)) + ' mg ÷ ' + format(Number(volume) / Number(base)) + ' mL'
      : 'Total mass ÷ final solution volume';
    output.classList.toggle('ready', ready);
  }

  // Do not round a fractional reading to a nearby graduation. An ellipsis
  // means there are additional digits. Tiny positive readings never show as 0.
  function decimal(numerator, denominator, places) {
    const scaled = numerator * 10n ** BigInt(places);
    const digits = (scaled / denominator).toString().padStart(places + 1, '0');
    if (scaled < denominator) return '<0.' + '0'.repeat(places - 1) + '1';
    const value = digits.slice(0, -places) + '.' + digits.slice(-places);
    return scaled % denominator ? value + '…' : value.replace(/\.?0+$/, '');
  }

  function scale(capacity) {
    if (marks.dataset.capacity === String(capacity)) return;
    marks.dataset.capacity = String(capacity);
    const step = capacity === 100 ? 20 : 10;
    marks.replaceChildren();
    for (let n = 0; n <= capacity; n += step) {
      const label = document.createElement('span');
      label.textContent = n;
      marks.append(label);
    }
  }

  function calculate() {
    const mass = read('mass'), volume = read('volume'), target = read('target');
    const capacity = Number(form.elements.capacity.value);
    concentration(mass, volume);
    scale(capacity);

    let issue = '', note = 'Enter the sample details and desired amount to see the reading.';
    let reading = '—', amount = '—', position = null;
    if ([mass, volume, target].includes(0n)) {
      issue = 'Use positive numbers up to 18 characters long. Use a decimal point for fractions.';
    } else if (mass && target && target > mass) {
      byId('lab-target').setAttribute('aria-invalid', 'true');
      issue = 'The desired amount exceeds the total mass. Check both mass units.';
    } else if (mass && volume && !target) {
      note = 'Enter a desired amount in micrograms (µg) or milligrams (mg).';
    } else if (mass && volume && target) {
      // mL = target mass ÷ concentration. U-100 is always 100 units per mL,
      // independently of the selected barrel capacity.
      const numerator = target * volume;
      const denominator = mass * base;
      const ticks = numerator * 100n;
      const limit = BigInt(capacity) * denominator;
      if (ticks > limit) {
        issue = 'The volume exceeds the selected ' + (capacity / 100) + ' mL capacity (' + capacity + ' units).';
      } else {
        reading = decimal(ticks, denominator, 4);
        amount = decimal(numerator, denominator, 6);
        position = Number(ticks) / Number(limit);
        note = 'Desired amount  ·  ' + decimal(target, base / 1000n, 21) + ' µg = ' + decimal(target, base, 21) + ' mg';
        if (reading.startsWith('<')) {
          note = 'Below the display limit. No scale marker is shown.';
          position = null;
        } else if (reading.endsWith('…')) {
          note = '… indicates more decimal places. Do not round to a syringe marking.';
        } else if (ticks % denominator) {
          note = 'Fractional unit. Check the syringe graduations. No rounding applied.';
        }
      }
    }
    error.hidden = !issue;
    error.textContent = issue;
    hint.hidden = !!issue;
    hint.textContent = issue ? '' : note;
    hint.classList.toggle('caution', reading.includes('…') || reading.includes('<'));
    units.textContent = reading;
    byId('lab-unit-name').textContent = reading === "1" ? 'unit' : 'units';
    ml.textContent = amount;
    draw.classList.toggle('ready', reading !== '—');
    draw.classList.toggle('long', reading.length > 5);
    fill.hidden = position === null;
    fill.style.width = position === null ? '' : (100 * position) + '%';
  }

  form.addEventListener('input', calculate);
  form.addEventListener('change', calculate);
  form.addEventListener('submit', event => { event.preventDefault(); calculate(); });
  form.addEventListener('reset', () => setTimeout(() => { calculate(); byId('lab-mass').focus(); }, 0));
  function reveal() {
    if (panel.tagName !== 'DETAILS' || location.hash !== '#calculator') return;
    panel.open = true;
    requestAnimationFrame(() => panel.scrollIntoView({block:'start'}));
  }
  form.hidden = false;
  calculate();
  reveal();
  window.addEventListener('hashchange', reveal);
  window.addEventListener('pageshow', calculate);
})();
