#!/bin/sh
# Vercel ignoreCommand: exit 0 = skip build, non-zero = build.
# Logic lives here because vercel.json ignoreCommand is capped at 256 chars.

if [ "$VERCEL_ENV" = "preview" ]; then
  exit 0
fi

cd ../.. || exit 1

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
