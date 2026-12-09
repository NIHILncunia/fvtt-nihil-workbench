// 몬스터 간이 복제 수치 설정(2026-12-09): CR별 기준표, 등급 구간, 성향 배수를 월드 설정에 둔다.
// 저장값이 없으면 기본값(데이터센터 「몬스터 간이 복제 워크벤치 수치 기준 (5.5)」)을 쓴다.
import {
  GRADES,
  TABLE_FIELDS,
  TEMPERAMENTS,
  crLabel,
  defaultQuickCloneRules,
  normalizeQuickCloneRules,
} from './quick-clone-rules.mjs';

const MODULE_ID = 'nihil-compendium-module';
export const QUICK_CLONE_RULES_SETTING = 'quickCloneRules';
const MENU_KEY = 'quickCloneRulesMenu';
const TABLE_LABELS = Object.freeze({
  hpMin: '체력 최소',
  hpMax: '체력 최대',
  ac: 'AC',
  attacks: '공격 수',
  dmgMin: '피해 최소',
  dmgMax: '피해 최대',
  hit: '명중(참고)',
  dc: 'DC(참고)',
});

let registered = false;
let ConfigClass = null;

export function readQuickCloneRules() {
  let stored = null;
  try {
    stored = globalThis.game?.settings?.get?.(MODULE_ID, QUICK_CLONE_RULES_SETTING) ?? null;
  } catch {
    stored = null;
  }
  return normalizeQuickCloneRules(stored);
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(Number(value) * factor) / factor;
}

/** 설정 창 입력(이름=값)을 저장할 규칙으로 바꾼다. 기본값과 같은 항목도 그대로 저장한다. */
export function rulesFromForm(values) {
  const defaults = defaultQuickCloneRules();
  const number = (key, fallback) => {
    const value = Number(values[key]);
    return Number.isFinite(value) && String(values[key]).trim() !== '' ? value : fallback;
  };
  return normalizeQuickCloneRules({
    table: defaults.table.map((row) => ({
      cr: row.cr,
      ...Object.fromEntries(TABLE_FIELDS.map((field) => [field, number(`table.${row.cr}.${field}`, row[field])])),
    })),
    grades: Object.fromEntries(GRADES.map(({ key }) => [key, {
      from: number(`grades.${key}.from`, defaults.grades[key].from),
      to: number(`grades.${key}.to`, defaults.grades[key].to),
    }])),
    temperaments: Object.fromEntries(TEMPERAMENTS.map(({ key }) => [key, {
      hp: number(`temperaments.${key}.hp`, defaults.temperaments[key].hp),
      damage: number(`temperaments.${key}.damage`, defaults.temperaments[key].damage),
    }])),
  });
}

export function rulesConfigContent(rules) {
  const head = TABLE_FIELDS.map((field) => `<th>${TABLE_LABELS[field]}</th>`).join('');
  const rows = rules.table.map((row) => `
        <tr><th>CR ${crLabel(row.cr)}</th>${TABLE_FIELDS.map((field) => (
    `<td><input name="table.${row.cr}.${field}" type="number" step="1" value="${row[field]}"></td>`
  )).join('')}</tr>`).join('');
  const grades = GRADES.map(({ key, label }) => `
        <tr><th>${label}</th>
          <td><input name="grades.${key}.from" type="number" min="0" max="100" step="0.1" value="${round(rules.grades[key].from, 1)}"></td>
          <td><input name="grades.${key}.to" type="number" min="0" max="100" step="0.1" value="${round(rules.grades[key].to, 1)}"></td></tr>`).join('');
  const temperaments = TEMPERAMENTS.map(({ key, label }) => `
        <tr><th>${label}</th>
          <td><input name="temperaments.${key}.hp" type="number" min="0" step="0.01" value="${round(rules.temperaments[key].hp)}"></td>
          <td><input name="temperaments.${key}.damage" type="number" min="0" step="0.01" value="${round(rules.temperaments[key].damage)}"></td></tr>`).join('');
  return `
  <div class="ncm-quick-clone__body">
    <p class="ncm-workbench__muted">간이 복제가 쓰는 수치입니다. 모두 기본값이며 여기서 바꾸면 월드 전체에 적용됩니다. 체력·피해는 CR 범위를 등급 구간(%)으로 잘라 그 안에서 굴리고, 성향 배수를 곱합니다.</p>
    <section class="ncm-workbench__card">
      <h3>등급 구간 <span>범위 안의 위치(%)</span></h3>
      <table class="ncm-quick-clone__table"><thead><tr><th>등급</th><th>시작</th><th>끝</th></tr></thead><tbody>${grades}</tbody></table>
    </section>
    <section class="ncm-workbench__card">
      <h3>성향 배수</h3>
      <table class="ncm-quick-clone__table"><thead><tr><th>성향</th><th>체력 ×</th><th>피해 ×</th></tr></thead><tbody>${temperaments}</tbody></table>
    </section>
    <section class="ncm-workbench__card">
      <h3>CR별 기준표 <span>피해는 라운드당 평균, 명중·DC는 점검용 참고값</span></h3>
      <div class="ncm-quick-clone__table-scroll">
        <table class="ncm-quick-clone__table"><thead><tr><th>CR</th>${head}</tr></thead><tbody>${rows}</tbody></table>
      </div>
    </section>
  </div>`;
}

function formValues(form) {
  const values = {};
  for (const input of form.querySelectorAll('input[name]')) values[input.name] = input.value;
  return values;
}

function configClass() {
  if (ConfigClass) return ConfigClass;
  const { ApplicationV2 } = globalThis.foundry.applications.api;
  ConfigClass = class QuickCloneRulesConfig extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      id: 'ncm-quick-clone-rules',
      tag: 'form',
      classes: ['ncm-workbench', 'ncm-quick-clone', 'ncm-quick-clone-rules'],
      window: { title: '간이 복제 수치 설정', icon: 'fa-solid fa-table', resizable: true },
      position: { width: 860, height: 760 },
      form: { closeOnSubmit: true, handler: QuickCloneRulesConfig._onSubmit },
      actions: { resetDefaults: QuickCloneRulesConfig._onResetDefaults },
    };

    async _renderHTML() {
      const wrapper = document.createElement('div');
      wrapper.className = 'ncm-quick-clone-rules__content';
      wrapper.innerHTML = `${rulesConfigContent(readQuickCloneRules())}
      <footer class="ncm-quick-clone__footer">
        <button type="button" data-action="resetDefaults"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i> 기본값으로 되돌리기</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk" aria-hidden="true"></i> 저장</button>
      </footer>`;
      return wrapper;
    }

    _replaceHTML(result, content) {
      content.replaceChildren(result);
    }

    static async _onSubmit(_event, form) {
      await globalThis.game.settings.set(MODULE_ID, QUICK_CLONE_RULES_SETTING, rulesFromForm(formValues(form)));
      globalThis.ui?.notifications?.info('간이 복제 수치를 저장했습니다.');
    }

    static async _onResetDefaults(event) {
      event.preventDefault();
      const confirmed = await globalThis.foundry.applications.api.DialogV2.confirm({
        window: { title: '기본값으로 되돌리기' },
        content: '<p>CR별 기준표, 등급 구간, 성향 배수를 모두 기본값으로 되돌리시겠습니까?</p>',
      });
      if (!confirmed) return;
      await globalThis.game.settings.set(MODULE_ID, QUICK_CLONE_RULES_SETTING, {});
      globalThis.ui?.notifications?.info('간이 복제 수치를 기본값으로 되돌렸습니다.');
      await this.render({ force: true });
    }
  };
  return ConfigClass;
}

export function openQuickCloneRulesConfig() {
  if (!globalThis.game?.user?.isGM) {
    globalThis.ui?.notifications?.warn('간이 복제 수치는 GM만 바꿀 수 있습니다.');
    return null;
  }
  const App = configClass();
  const app = new App();
  app.render({ force: true });
  return app;
}

/** init 단계에서 한 번 부른다. */
export function registerQuickCloneSettings() {
  const settings = globalThis.game?.settings;
  if (registered || !settings?.register) return false;
  settings.register(MODULE_ID, QUICK_CLONE_RULES_SETTING, {
    name: '간이 복제 수치',
    scope: 'world',
    config: false,
    type: Object,
    default: {},
  });
  if (settings.registerMenu && globalThis.foundry?.applications?.api?.ApplicationV2) {
    settings.registerMenu(MODULE_ID, MENU_KEY, {
      name: '몬스터 간이 복제 수치',
      label: '수치 설정 열기',
      hint: 'NPC 간이 복제가 쓰는 CR별 체력·AC·피해 기준표, 등급 구간, 성향 배수를 고치거나 기본값으로 되돌립니다.',
      icon: 'fa-solid fa-table',
      type: configClass(),
      restricted: true,
    });
  }
  registered = true;
  return true;
}
