#!/bin/sh
# Vercel ignoreCommand: exit 0 = skip build, non-zero = build.
# Logic lives here because vercel.json ignoreCommand is capped at 256 chars.

if [ "$VERCEL_ENV" = "preview" ]; then
  exit 0
fi

cd ../.. || exit 1

# develop-cycle 배치 배포: repo root 에 .deploy-hold 가 있으면 production 배포 skip.
# 첫 사이클이 만들고 마지막 사이클이 지운다 → 지우는 커밋에서 VERCEL_GIT_PREVIOUS_SHA
# (마지막 성공 배포) 이후 누적 변경이 한 번에 배포된다.
if [ -f .deploy-hold ]; then
  echo "deploy-hold present — skip deploy (batched until hold removed)"
  exit 0
fi

PREV="${VERCEL_GIT_PREVIOUS_SHA:-HEAD^}"
CHANGED=$(git diff --name-only "$PREV" HEAD 2>/dev/null)
NON_DOC=$(echo "$CHANGED" | grep -vE '^(TODOS\.md|CHANGELOG\.md|VERSION)$|^memory/')

# Only skip when the diff is non-empty AND every changed path is docs-only.
# Empty diff (detached/unknown PREV) falls through to turbo-ignore: fail open, build.
if [ -n "$CHANGED" ] && [ -z "$NON_DOC" ]; then
  echo "doc-only change — skip deploy"
  exit 0
fi

cd apps/moneyball || exit 1
npx turbo-ignore moneyball
