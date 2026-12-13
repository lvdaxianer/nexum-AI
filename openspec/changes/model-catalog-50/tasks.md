# Tasks

## 1. Expand official model profiles

- [x] 1.1 Add the 23 approved OpenAI, Anthropic, Moonshot/Kimi, Qwen, GLM and Mistral presets; start with a failing exact-catalog test, then implement the profile data.
- [x] 1.2 Extend Registry and Catalog tests to assert 9 providers, exactly 50 presets, no duplicate IDs, correct protocol reuse, model types, modalities, capabilities and credential boundaries.

## 2. Synchronize documentation

- [x] 2.1 Update English and Chinese model-adapter capability docs with the 50-model matrix and provider totals.
- [x] 2.2 Update all root README language variants and all `packages/nexum-integrations/README*` language variants with the expanded official adapter/catalog scope.

## 3. Verify release surface

- [x] 3.1 Verify existing `nexum-ai/integrations/model-adapters/*` subpaths, package builds and external consumer imports still expose the expanded profiles without adding a package.
- [x] 3.2 Run focused tests, typecheck, lint, documentation verification, OpenSpec strict validation, release build and final repository checks.

## Workflow follow-up

- Complete code review, plan consistency audit and per-task audit before marking tasks complete.
- Merge into `develop`, restore the user's pre-task changes, archive this OpenSpec change and verify the integration branch.
