import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// 2026-10-28 ~ 12-09: vercel.json ignoreCommand 394자 (Vercel 스키마 한도 256자) →
// 모든 배포가 빌드 시작 전 schema validation 에러로 실패. 402 계정 차단이 6주간 가림.
const APP = join(__dirname, '../..');

describe('vercel config guard', () => {
  const cfg = JSON.parse(readFileSync(join(APP, 'vercel.json'), 'utf8'));

  it('ignoreCommand ≤ 256 chars (Vercel schema cap)', () => {
    expect(typeof cfg.ignoreCommand).toBe('string');
    expect(cfg.ignoreCommand.length).toBeLessThanOrEqual(256);
  });

  it('ignore script honors .deploy-hold (develop-cycle batch deploy)', () => {
    const sh = readFileSync(join(APP, 'vercel-ignore.sh'), 'utf8');
    expect(sh).toMatch(/if \[ -f \.deploy-hold \]; then[\s\S]*?exit 0/);
  });
});
