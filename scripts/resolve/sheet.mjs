import {
  GROUPS
} from './parser.mjs';

import {
  AXES,
  RESOLVE_ROLL_BANDS,
  encounterRecord,
  resolveRollAmount,
  skipsResolveRoll,
  stage
} from './rules.mjs';

import {
  changeActorResolve,
  recoverActor
} from './actions.mjs';

import {
  escapeHtml as e
} from './stress.mjs';

import {
  rollResolveSave
} from './abilities.mjs';

import {
  assertGM,
  combatContext,
  readResolve,
  saveResolve,
  serial,
  warn
} from './store.mjs';

function dialog(
  title,
  content,
  callback,
  label = '적용'
) {
  // DialogV2는 버튼 함수가 null을 돌려주면 버튼 이름('apply'·'cancel')을 결과로 준다.
  // 그대로 받으면 취소가 'cancel' 설정으로 저장되거나 회복이 실행되므로 상자에 담아 풀어낸다.
  return globalThis.foundry.applications.api.DialogV2.wait({
    window: {
      title: title
    },
    content: `<div class="ncm-resolve-dialog">${content}</div>`,
    buttons: [ {
      action: 'apply',
      label: label,
      callback: (
        _event,
        _button,
        app
      ) => ({
        value: callback(app.element) ?? null
      })
    }, {
      action: 'cancel',
      label: '취소',
      callback: () => ({
        value: null
      })
    } ],
    close: () => null
  }).then(unwrapDialogResult);
}

export function unwrapDialogResult(result) {
  return result && typeof result === 'object' && 'value' in result ? result.value : null;
}

export async function configureResolve(input) {
  assertGM();
  const {
    actor,
    state,
    profile
  } = readResolve(input);
  const source = Boolean(profile.source);
  const fields = AXES.map(axis => {
    return `<label>${axis} 최대 <input name="${axis}" type="number" min="1" max="6" step="1" value="${source ? profile.baseMax[axis] ?? '' : state.settings?.[axis] ?? ''}" ${source ? 'disabled' : ''}></label>`;
  }).join('');
  const reductions = AXES.filter(axis => state.reduction?.[axis]).map(axis => {
    return `${axis}: 다시 만남으로 ${state.reduction[axis]}칸 감소, 현재 최대 ${profile.max[axis] ?? '없음'}`;
  }).join('<br>');
  const content = `${source ? '<p>피트가 정본입니다. 종류와 무리만 설정할 수 있습니다.</p>' : '<p>최대치를 비우면 해당 축을 사용하지 않습니다.</p>'}
    ${fields}
    ${reductions ? `<p>${reductions}</p>` : ''}
    <label>등급 <select name="grade" ${source ? 'disabled' : ''}>${[ '잡졸', '일반', '엘리트', '보스' ].map(grade => {
    return `<option ${grade === profile.grade ? 'selected' : ''}>${grade}</option>`;
  }).join('')}</select></label>
    <label><input name="named" type="checkbox" ${profile.named ? 'checked' : ''} ${source ? 'disabled' : ''}>이름 있음</label>
    <label>종류 <select name="kind">${[ '사람', '짐승', '이형' ].map(kind => {
    return `<option ${kind === profile.kind ? 'selected' : ''}>${kind}</option>`;
  }).join('')}</select></label>
    <label><input name="group" type="checkbox" ${profile.group ? 'checked' : ''}>무리(같은 장면의 같은 액터 토큰이 칸·아이콘을 함께 사용)</label>
    ${source ? `<p>${e(profile.basis)}<br>${e(profile.origin)}<br>${profile.leader ? '우두머리' : ''}</p>` : ''}`;
  const settings = await dialog(
    '투지·의지 설정',
    content,
    root => {
      const value = {
        ...state.settings,
        kind: root.querySelector('[name="kind"]').value,
        group: root.querySelector('[name="group"]').checked
      };
      if (!source) {
        for (const axis of AXES) {
          const raw = root.querySelector(`[name="${axis}"]`).value;
          if (raw && (!Number.isInteger(Number(raw)) || Number(raw) < 1 || Number(raw) > 6)) {
            warn('최대치는 1~6 사이의 정수로 입력하거나 비워 두세요.');
            return null;
          }
          value[axis] = raw ? Number(raw) : null;
        }
        value.grade = root.querySelector('[name="grade"]').value;
        value.named = root.querySelector('[name="named"]').checked;
      }
      return value;
    },
    '설정 저장'
  );
  if (!settings) return;
  await serial(
    actor.uuid,
    async () => {
      const latest = readResolve(actor).state;
      latest.settings = settings;
      await saveResolve(
        actor,
        latest
      );
      actor.sheet?.render();
      input.sheet?.render();
    }
  );
}

export async function chooseCondition(
  input,
  axis
) {
  assertGM();
  const {
    actor,
    profile,
    state
  } = readResolve(input);
  const record = encounterRecord(
    state,
    combatContext(actor)?.id
  );
  const rows = GROUPS.filter(group => {
    return group.startsWith(axis);
  }).flatMap(group => {
    return profile.conditions[group];
  });
  const body = '<p>지금 일어난 사건만 적용합니다. 한 사건이 같은 축의 조건을 여러 개 채우면 가장 큰 칸 하나만 고릅니다(같으면 번호가 작은 것).</p>' + rows.map((
    row,
    index
  ) => {
    const used = record.used.includes(`${row.group} ${row.number}`);
    return `<label class="ncm-resolve-condition ${used ? 'is-used' : ''}"><input type="radio" name="condition" value="${index}"><span><strong>${e(row.group)} ${row.number}${used ? ' — 쓴 조건' : ''}</strong><br>${e(row.text)}${row.slots ? ` (${e(row.slots)}칸)` : ''}</span></label>`;
  }).join('');
  const chosen = await dialog(
    `${axis} 조건`,
    body,
    root => {
      const selected = root.querySelector('[name="condition"]:checked');
      return selected ? rows[Number(selected.value)] : null;
    }
  );
  if (!chosen) return;
  const repeat = record.used.includes(`${chosen.group} ${chosen.number}`);
  if (repeat && !await globalThis.foundry.applications.api.DialogV2.confirm({
    window: {
      title: '이미 쓴 조건'
    },
    content: `<p>${e(chosen.group)} ${chosen.number}은 이미 썼습니다. 다시 적용하시겠습니까?</p>`,
    yes: {
      label: '다시 적용'
    },
    no: {
      label: '취소'
    }
  })) return;
  let amount = chosen.amount;
  if (chosen.choice) {
    amount = await dialog(
      `${chosen.group} ${chosen.number}`,
      '<label>판정 결과 <select name="result"><option value="1">성공·대가 있는 성공: 1칸</option><option value="2">큰 성공: 2칸</option></select></label>',
      root => {
        return Number(root.querySelector('[name="result"]').value);
      }
    );
    if (amount == null) return;
  }
  const direction = chosen.group.endsWith('차감') ? '차감' : '향상';
  const request = {
    axis: axis,
    direction: direction,
    number: chosen.number,
    amount: amount,
    repeat: repeat
  };
  // 칸 변화 굴림(2026-11-29 마스터 확정): 그 축의 투지·의지 내성(d20 + 점수) 합계를 구간으로 읽는다.
  // 버텨서 0칸이면 쓴 조건으로 남기지 않아, 같은 사건이 다시 일어나면 또 굴린다.
  let rollAxis = resolveRollAxis(
    state,
    profile,
    axis,
    direction,
    chosen
  );
  // 투지 0의 의지 차감 10 옮김을 이미 썼으면 changeResolve가 막으므로 굴리지 않는다.
  if (rollAxis !== axis && record.zeroTransfer) rollAxis = null;
  if (rollAxis) {
    const slots = rollAxis === axis ? chosen.amount : 1;
    const save = await rollResolveSave(
      actor,
      rollAxis,
      direction === '차감' ? RESOLVE_ROLL_BANDS.차감.keepAtLeast : RESOLVE_ROLL_BANDS.향상.noneAtMost + 1
    );
    if (!save) return;
    const rolled = resolveRollAmount(
      direction,
      save.total,
      slots
    );
    if (!rolled) {
      globalThis.ui?.notifications?.info(`${actor.name}: ${rollAxis} 내성 ${save.total} — ${direction === '차감' ? '버텼습니다' : '추스르지 못했습니다'}. 칸은 그대로이고, 같은 사건이 다시 일어나면 다시 굴립니다.`);
      return;
    }
    request.amount = rolled;
    request.rolled = true;
    globalThis.ui?.notifications?.info(`${actor.name}: ${rollAxis} 내성 ${save.total} — ${rollAxis} ${rolled}칸 ${direction === '차감' ? '깎임' : '오름'}(라운드 상한 안에서 반영).`);
  }
  await changeActorResolve(
    actor,
    request
  );
}

/**
 * 칸 변화 굴림을 할 축. 굴리지 않을 때는 null.
 * PC 판정(12번), 폭주 중(투지는 변하지 않고 의지 차감은 붕괴로 넘어감), 칸이 없거나 0칸에서 향상·가득 찬 향상은 굴리지 않는다.
 * 투지 0에서 받은 투지 차감은 의지 차감 10으로 옮겨 가므로 의지 내성을 굴린다.
 */
function resolveRollAxis(
  state,
  profile,
  axis,
  direction,
  chosen
) {
  if (skipsResolveRoll(chosen)) return null;
  if (profile.max[axis] == null) return null;
  if (state.mode === '폭주') return null;
  const current = state.current[axis];
  if (direction === '향상') return current > 0 && current < profile.max[axis] ? axis : null;
  if (axis === '투지' && current === 0) return profile.max.의지 == null ? null : '의지';
  return axis;
}

export async function recoverDialog(input) {
  assertGM();
  const {
    state,
    profile
  } = readResolve(input);
  const broken = AXES.some(axis => {
    return state.broken[axis] || profile.max[axis] && state.current[axis] === 0;
  });
  const result = await dialog(
    '전투 사이 회복',
    '<p>1시간(짧은 휴식) 이상 지났을 때 두 축을 가득 채우고 상태·아이콘을 풉니다.</p>' + (broken ? '<label><input type="checkbox" name="reduce">다시 만남: 꺾였던 축의 최대치를 1칸 줄이기(최소 1칸)</label>' : ''),
    root => {
      return {
        reduce: root.querySelector('[name="reduce"]')?.checked ?? false
      };
    }
  );
  if (result) await recoverActor(
    input,
    result.reduce
  );
}

const ABILITY_AXES = Object.freeze({
  grit: '투지',
  will: '의지'
});

/** 팝업 본문: 축마다 칸 원·단계·조건 단추, 톱니(설정), 전투 사이 회복. */
export function resolvePanelHtml(
  profile,
  state,
  focus = null
) {
  const axes = AXES.filter(axis => {
    return profile.max[axis];
  });
  const rows = axes.map(axis => {
    const name = stage(
      state.current[axis],
      profile.max[axis]
    );
    const circles = Array.from(
      {
        length: profile.max[axis]
      },
      (
        _,
        index
      ) => {
        return `<button type="button" class="ncm-resolve-slot ${index < state.current[axis] ? 'is-filled' : ''}" data-resolve-axis="${axis}" aria-label="${axis} 1칸 차감. 우클릭하면 1칸 향상" title="클릭: 1칸 차감 / 우클릭: 1칸 향상"></button>`;
      }
    ).join('');
    const tone = name === '흔들림' ? 'is-shaken' : name === '꺾임' ? 'is-broken' : '';
    return `<div class="ncm-resolve-row ${tone} ${axis === focus ? 'is-focus' : ''}"><strong>${axis}</strong><div class="ncm-resolve-slots">${circles}</div><span>${name} ${state.current[axis]}/${profile.max[axis]}</span><button type="button" data-resolve-condition="${axis}">조건</button></div>`;
  }).join('');
  const empty = axes.length ? '' : '<p class="ncm-resolve-empty">투지·의지 최대치가 없습니다. 톱니를 눌러 설정하세요.</p>';
  return `<section class="ncm-resolve-block ${axes.length ? '' : 'is-empty'}" aria-label="투지와 의지"><div class="ncm-resolve-tools"><span>투지와 의지</span><button type="button" data-resolve-settings aria-label="투지·의지 설정" title="투지·의지 설정"><i class="fa-solid fa-gear"></i></button></div>${rows}${empty}${axes.length ? '<button type="button" class="ncm-resolve-recover" data-resolve-recover>전투 사이 회복</button>' : ''}</section>`;
}

const panels = new Map();
let PanelClass = null;

function panelClass() {
  if (PanelClass) return PanelClass;
  const {
    ApplicationV2
  } = globalThis.foundry.applications.api;
  PanelClass = class ResolvePanel extends ApplicationV2 {
    static DEFAULT_OPTIONS = {
      classes: [ 'ncm-resolve-panel' ],
      window: {
        title: '투지와 의지',
        icon: 'fa-solid fa-shield-heart'
      },
      position: {
        width: 320,
        height: 'auto'
      }
    };

    constructor(
      input,
      key
    ) {
      super({
        id: `ncm-resolve-panel-${key.replace(/[^\w-]/g, '-')}`
      });
      this.input = input;
      this.key = key;
      this.focus = null;
      this.hookId = globalThis.Hooks?.on?.(
        'updateActor',
        actor => {
          if (!this.rendered) return;
          const target = readResolve(this.input).actor;
          if (actor === this.input || actor === target || actor?.uuid === target?.uuid) this.render();
        }
      );
    }

    get title() {
      return `${this.input?.name ?? ''} — 투지와 의지`;
    }

    async _renderHTML() {
      const {
        profile,
        state
      } = readResolve(this.input);
      return resolvePanelHtml(
        profile,
        state,
        this.focus
      );
    }

    _replaceHTML(
      result,
      content
    ) {
      content.innerHTML = result;
    }

    _onFirstRender(
      context,
      options
    ) {
      super._onFirstRender?.(
        context,
        options
      );
      bindResolveControls(
        this.element,
        this.input,
        () => {
          if (this.rendered) this.render();
          this.input.sheet?.render?.();
        }
      );
    }

    _onClose(options) {
      super._onClose?.(options);
      if (this.hookId != null) globalThis.Hooks?.off?.(
        'updateActor',
        this.hookId
      );
      panels.delete(this.key);
    }
  };
  return PanelClass;
}

/** 시트의 투지·의지 능력치 칸을 누르면 여는 팝업. 액터마다 하나만 띄운다. */
export function openResolvePanel(
  input,
  focus = null
) {
  assertGM();
  const key = input.uuid ?? input.id ?? input.name;
  let panel = panels.get(key);
  if (!panel) {
    const Panel = panelClass();
    panel = new Panel(
      input,
      key
    );
    panels.set(
      key,
      panel
    );
  }
  panel.focus = focus;
  return panel.render({
    force: true
  });
}

function bindResolveControls(
  element,
  input,
  refresh
) {
  const run = task => Promise.resolve().then(task).catch(error => {
    globalThis.ui?.notifications?.error(error.message);
    console.error(
      'nihil-compendium-module | 투지·의지',
      error
    );
  });
  element.addEventListener(
    'click',
    event => {
      const button = event.target.closest('button[data-resolve-settings], button[data-resolve-recover], button[data-resolve-condition], button[data-resolve-axis]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      run(async () => {
        if (button.hasAttribute('data-resolve-settings')) {
          await configureResolve(input);
        } else if (button.hasAttribute('data-resolve-recover')) {
          await recoverDialog(input);
        } else if (button.dataset.resolveCondition) {
          await chooseCondition(
            input,
            button.dataset.resolveCondition
          );
        } else if (button.dataset.resolveAxis) {
          await changeActorResolve(
            input,
            {
              axis: button.dataset.resolveAxis,
              direction: '차감',
              amount: 1
            }
          );
        }
        refresh();
      });
    }
  );
  element.addEventListener(
    'contextmenu',
    event => {
      const button = event.target.closest('button[data-resolve-axis]');
      if (!button) return;
      event.preventDefault();
      event.stopPropagation();
      run(async () => {
        await changeActorResolve(
          input,
          {
            axis: button.dataset.resolveAxis,
            direction: '향상',
            amount: 1
          }
        );
        refresh();
      });
    }
  );
}

// 능력치 칸 안에서 팝업 대신 원래 동작을 둘 곳: 내성 굴림·숙련 원·톱니·입력 칸.
const NATIVE_CONTROLS = 'input, select, proficiency-cycle, .saving-throw, .save, [data-action="showConfiguration"], [data-config], .config-button';

/**
 * NPC 시트(GM)의 투지·의지 능력치 칸에 현재 칸 표시를 넣고, 칸을 누르면 투지·의지 팝업을 연다(2026-12-21 마스터).
 * 예전에 HP 아래 넣던 블록은 지운다.
 */
export function injectResolveSheet(
  app,
  html
) {
  const input = app.actor ?? app.document;
  if (!globalThis.game?.user?.isGM || input?.type !== 'npc') return false;
  const root = html?.querySelector ? html : html?.[0];
  if (!root?.ownerDocument) return false;
  root.querySelector('.ncm-resolve-block')?.remove();
  const {
    profile,
    state
  } = readResolve(input);
  const boxes = Array.from(root.querySelectorAll?.('.ability-score[data-ability="grit"], .ability-score[data-ability="will"]') ?? []);
  for (const box of boxes) {
    const axis = ABILITY_AXES[box.dataset?.ability ?? box.getAttribute?.('data-ability')];
    if (!axis) continue;
    box.querySelector?.('.ncm-resolve-pips')?.remove();
    box.classList?.add('ncm-resolve-ability');
    const max = profile.max[axis];
    const current = state.current[axis];
    const pips = root.ownerDocument.createElement('div');
    if (max) {
      const name = stage(
        current,
        max
      );
      pips.className = `ncm-resolve-pips ${name === '흔들림' ? 'is-shaken' : name === '꺾임' ? 'is-broken' : ''}`;
      pips.innerHTML = Array.from(
        {
          length: max
        },
        (
          _,
          index
        ) => `<i class="${index < current ? 'is-filled' : ''}"></i>`
      ).join('');
      box.setAttribute?.(
        'data-tooltip',
        `${axis} ${name} ${current}/${max} — 눌러서 투지·의지 열기`
      );
    } else {
      pips.className = 'ncm-resolve-pips is-unset';
      pips.innerHTML = '<span>설정</span>';
      box.setAttribute?.(
        'data-tooltip',
        `${axis} 미사용 — 눌러서 투지·의지 설정`
      );
    }
    const label = box.querySelector?.('.label');
    if (label?.after) label.after(pips);
    else box.append?.(pips);
    if (box.dataset && box.dataset.ncmResolveBound === '1') continue;
    if (box.dataset) box.dataset.ncmResolveBound = '1';
    box.addEventListener(
      'click',
      event => {
        if (event.target.closest?.(NATIVE_CONTROLS)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        Promise.resolve().then(() => openResolvePanel(
          input,
          axis
        )).catch(error => {
          globalThis.ui?.notifications?.error(error.message);
          console.error(
            'nihil-compendium-module | 투지·의지 팝업',
            error
          );
        });
      },
      true
    );
  }
  const panel = panels.get(input.uuid ?? input.id ?? input.name);
  if (panel?.rendered) panel.render();
  return boxes.length > 0;
}
