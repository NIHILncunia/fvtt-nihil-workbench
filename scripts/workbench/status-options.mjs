const STATUS_LABELS = Object.freeze({
  dead: '사망', coverHalf: '절반 엄폐', coverThreeQuarters: '3/4 엄폐', coverTotal: '완전 엄폐', burrowing: '굴착 중', concentrating: '집중 중', dodging: '회피 중', ethereal: '에테르 상태', flying: '비행 중', hiding: '은신 중', hovering: '공중 정지', marked: '표시됨', sleeping: '수면 중', stable: '안정화', bleeding: '출혈', blinded: '실명', burning: '연소', charmed: '매혹', cursed: '저주', dehydration: '탈수', deafened: '실청', diseased: '질병', exhaustion: '탈진', falling: '낙하 중', frightened: '공포', grappled: '속박', incapacitated: '행동불능', invisible: '투명', malnutrition: '영양실조', paralyzed: '마비', petrified: '석화', poisoned: '중독', prone: '넘어짐', restrained: '포박', silenced: '침묵', stunned: '충격', suffocation: '질식', surprised: '놀람', transformed: '변형 중', unconscious: '의식불명', encumbered: '과중량', heavilyEncumbered: '심한 과중량', exceedingCarryingCapacity: '소지 중량 초과', flanking: '협공 중', flanked: '협공당함', exhausted: '탈진', hasted: '가속', slowed: '감속', concentration: '집중 중', rage: '격노', distracted: '산만', disengage: '이탈 중', cover: '엄폐', turned: '퇴치됨',
});

export function registeredStatusChoices(configured = [], selected = []) {
  const choices = new Map(selected.map(id => [id, { id, name: id }]));
  const seen = new Set();
  const statuses = typeof configured?.values === 'function'
    ? Array.from(configured.values()) : Object.values(configured ?? {});
  for (const status of statuses) {
    if (!status?.id || seen.has(status.id)) continue;
    seen.add(status.id);
    const raw = status.name ?? status.label ?? status.id;
    const name = STATUS_LABELS[status.id] ?? globalThis.game?.i18n?.localize?.(raw) ?? raw;
    choices.set(status.id, { id: status.id, name });
  }
  const counts = new Map();
  for (const { name } of choices.values()) counts.set(name, (counts.get(name) ?? 0) + 1);
  return Array.from(choices.values(), entry => ({
    ...entry, label: counts.get(entry.name) > 1 ? `${entry.name} (${entry.id})` : entry.name,
  }));
}
