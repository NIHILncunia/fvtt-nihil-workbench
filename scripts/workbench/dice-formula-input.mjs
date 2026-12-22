export const DICE_FACES = Object.freeze([2, 4, 6, 8, 10, 12, 20, 100]);

export function readDiceSelection(formula) {
  const match = String(formula ?? '').trim().match(/^(\d*)d(\d+)(?:\s*([+-])\s*(\d+))?$/i);
  if (!match) return null;
  const count = Number(match[1] || '1');
  const faces = Number(match[2]);
  const bonus = Number(match[4] ?? 0) * (match[3] === '-' ? -1 : 1);
  if (!Number.isSafeInteger(count) || count < 1 || !DICE_FACES.includes(faces) || !Number.isSafeInteger(bonus)) return null;
  return { count, faces, bonus };
}

export function writeDiceSelection({ count, faces, bonus = 0 }) {
  const amount = Number(count);
  const sides = Number(faces);
  const modifier = Number(bonus);
  if (!Number.isSafeInteger(amount) || amount < 1 || !DICE_FACES.includes(sides) || !Number.isSafeInteger(modifier)) return null;
  return `${amount}d${sides}${modifier ? ` ${modifier < 0 ? '-' : '+'} ${Math.abs(modifier)}` : ''}`;
}

const editors = new WeakMap();

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function transientControl(tag, label) {
  const control = element(tag);
  control.dataset.workbenchTransient = '';
  control.setAttribute('aria-label', label);
  return control;
}

function caption(label, control) {
  const box = element('span', 'ncm-dice-formula__field');
  box.append(element('span', 'ncm-workbench__muted', label), control);
  return box;
}

// The original input is the only persisted value. Existing form adapters,
// validation, draft restoration and listeners continue to work unchanged.
export function enhanceDiceFormulaInput(input) {
  if (!input) return;
  const existing = editors.get(input);
  if (existing) {
    existing.refresh();
    return;
  }
  if (!input.parentNode) return;
  const editor = element('span', 'ncm-dice-formula');
  editor.dataset.diceEditor = '';
  const buttons = element('span', 'ncm-dice-formula__modes');
  const selectDice = transientControl('button', '주사위 선택');
  const direct = transientControl('button', '수식 입력');
  selectDice.type = direct.type = 'button';
  selectDice.textContent = '주사위 선택';
  direct.textContent = '수식 입력';
  buttons.append(selectDice, direct);

  const fields = element('span', 'ncm-dice-formula__fields');
  const count = transientControl('input', '주사위 개수');
  count.type = 'number';
  count.min = '1';
  count.step = '1';
  count.placeholder = '1';
  const faces = transientControl('select', '주사위 면수');
  for (const face of DICE_FACES) {
    const option = element('option', null, `d${face}`);
    option.value = String(face);
    faces.append(option);
  }
  const bonus = transientControl('input', '고정 보너스');
  bonus.type = 'number';
  bonus.step = '1';
  bonus.placeholder = '0';
  fields.append(caption('개수', count), caption('면수', faces), caption('보너스', bonus));
  const preview = element('span', 'ncm-dice-formula__preview');
  preview.setAttribute('aria-live', 'polite');
  input.before(editor);
  editor.append(buttons, fields, input, preview);

  let known = input.value;
  let mode = 'direct';
  function populate() {
    const parsed = readDiceSelection(input.value);
    count.value = parsed?.count ?? '';
    faces.value = String(parsed?.faces ?? 6);
    bonus.value = !parsed || !parsed.bonus ? '' : String(parsed.bonus);
  }
  function display(next) {
    mode = next;
    const structured = mode === 'dice';
    editor.dataset.diceMode = mode;
    fields.hidden = !structured;
    preview.hidden = !structured;
    input.hidden = structured;
    for (const control of [count, faces, bonus]) control.disabled = !structured || input.disabled;
    selectDice.setAttribute('aria-pressed', String(structured));
    direct.setAttribute('aria-pressed', String(!structured));
    preview.textContent = input.value;
  }
  function refresh() {
    if (input.value === known) return;
    known = input.value;
    populate();
    display(readDiceSelection(known) || !known.trim() ? 'dice' : 'direct');
  }
  function saveSelection(event) {
    // Changing the face of a blank draft does not create a damage part.
    const formula = count.value === '' && event.target === count ? '' : writeDiceSelection({
      count: count.value, faces: faces.value, bonus: bonus.value,
    });
    if (formula === null) return;
    input.value = formula;
    known = formula;
    preview.textContent = formula;
    // Some consumers (e.g. the import preview) listen to input, while class
    // growth editors commit on change.
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (event.type === 'change') input.dispatchEvent(new Event('change', { bubbles: true }));
  }
  for (const control of [count, faces, bonus]) {
    control.addEventListener('input', saveSelection);
    control.addEventListener('change', saveSelection);
  }
  input.addEventListener('input', () => {
    known = input.value;
    preview.textContent = known;
  });
  selectDice.addEventListener('click', () => {
    populate();
    display('dice');
  });
  direct.addEventListener('click', () => display('direct'));
  for (const control of [selectDice, direct, count, faces, bonus]) control.disabled = input.disabled;
  populate();
  display(readDiceSelection(known) || !known.trim() ? 'dice' : 'direct');
  editors.set(input, { refresh });
}

export function enhanceWorkbenchDiceInputs(form) {
  const selectors = [
    '[data-activity-workspace-damage-formula]',
    '[data-extra-damage-formula]',
    '[name="baseDamageFormula"]',
    '[name="activityWorkspaceHealingFormula"]',
    '[name="quickDamageFormula"]',
    '[name="quickHealFormula"]',
    '[name="quickSaveFormula"]',
  ];
  for (const input of form.querySelectorAll(selectors.join(','))) enhanceDiceFormulaInput(input);
}
