// 단계마다 보이는 모습(2026-11-29 마스터 확정): 칸 수를 말하지 않고, 단계가 바뀔 때 한 번 축마다 다르게 묘사한다.
// 그 적의 `(징후) 이름` 피트가 있으면 그 문구를, 없으면 종류별 기본 묘사를 GM 카드로 띄운다.

export const TELL_STAGES = Object.freeze([ '동요', '흔들림', '다잡음' ]);

export const DEFAULT_TELLS = Object.freeze({
  사람: {
    투지: {
      동요: '반걸음 물러서며 퇴로를 힐끔 본다.',
      흔들림: '무기 끝이 떨린다. 동료를 앞세우고, 협상하는 말이 나온다.'
    },
    의지: {
      동요: '맹세나 신의 이름을 되뇌고, 대꾸가 거칠어진다.',
      흔들림: '웃음이나 울음이 터지고, 근원을 원망한다.'
    },
    다잡음: '숨을 고르고 무기를 고쳐 쥐며 다시 자리를 잡는다.'
  },
  짐승: {
    투지: {
      동요: '귀나 꼬리를 낮추고 으르렁거림이 짧아진다.',
      흔들림: '몸을 낮추고 뒷걸음질 치며 상처를 핥는다.'
    },
    의지: {
      동요: '눈의 초점이 흐려지고 무리를 찾는 소리를 낸다.',
      흔들림: '주인이나 무리를 향해 울부짖는다.'
    },
    다잡음: '다시 몸을 세우고 으르렁거림이 길어진다.'
  },
  이형: {
    투지: {
      동요: '움직임이 끊기고 같은 자리를 맴돈다.',
      흔들림: '몸을 반쯤 감추고 경계 밖으로 흩어지려 한다.'
    },
    의지: {
      동요: '형체나 소리가 일그러지고 같은 말을 되풀이한다.',
      흔들림: '빛이나 그림자가 크게 요동치고 근원의 이름을 부른다.'
    },
    다잡음: '형체가 다시 또렷해지고 끊겼던 움직임이 이어진다.'
  }
});

/**
 * `(징후)` 피트 본문에서 줄마다 「투지 동요: …」, 「의지 흔들림: …」, 「다잡음: …」을 읽는다.
 * 적지 않은 줄은 기본 묘사를 쓴다.
 */
export function parseTellText(text = '') {
  const tells = {
    투지: {},
    의지: {},
    다잡음: null
  };
  for (const raw of String(text).split('\n')) {
    const line = raw.replace(/^\s*>\s?/, '').replace(/\*\*/g, '').replace(/^[-*•]\s*/, '').trim();
    const axisLine = line.match(/^(투지|의지)\s*(동요|흔들림)\s*[:：]\s*(.+)$/);
    if (axisLine) {
      tells[axisLine[1]][axisLine[2]] = axisLine[3].trim();
      continue;
    }
    const steady = line.match(/^(?:다시\s*)?다잡음\s*[:：]\s*(.+)$/);
    if (steady) tells.다잡음 = steady[1].trim();
  }
  return tells;
}

/** 그 적의 그 축·단계 묘사와 출처(피트 이름 또는 기본 종류)를 돌려준다. */
export function tellFor(
  profile,
  axis,
  stageName
) {
  const kind = DEFAULT_TELLS[profile?.kind] ? profile.kind : '사람';
  const feat = profile?.reactions?.징후;
  const parsed = feat ? parseTellText(feat.text) : null;
  const fromFeat = stageName === '다잡음' ? parsed?.다잡음 : parsed?.[axis]?.[stageName];
  if (fromFeat) return {
    text: fromFeat,
    source: feat.name
  };
  return {
    text: stageName === '다잡음' ? DEFAULT_TELLS[kind].다잡음 : DEFAULT_TELLS[kind][axis]?.[stageName] ?? '',
    source: `기본 묘사(${kind})`
  };
}
