# 举一反三「加入错题本」实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 `/practice` 举一反三页面新增「加入错题本」按钮，把 AI 生成的新题一键保存入错题本。

**Architecture:** `POST /api/practice/generate` 响应附加原错题的 `subjectId`；前端在题目卡片标题区新增按钮，组装 payload 调用现有 `POST /api/error-items` 保存，成功后按钮进入已加入禁用态。

**Tech Stack:** Next.js App Router API Route + React 19 + TypeScript (strict) + Vitest

**Spec:** `discuss/2026-12-18-practice-add-to-notebook-design.md`

## Global Constraints

- 全部文案走 i18n（`src/lib/translations.ts`，zh/en 双语），禁止硬编码中文到组件。
- 错误响应与日志沿用项目规范（后端 `@/lib/api-errors` + `@/lib/logger`；前端 `frontendLogger`）。
- 避免 `any`；本功能的响应类型用 `ParsedQuestion & { subjectId: string | null }` 表达。
- 🚫 严禁自动提交：commit 步骤须先向用户展示 `git status`/`git diff` 并获确认。
- 每完成一个任务（无错误后）运行 `npm run test:unit && npm run test:integration`，失败则修复重跑。

## Review Focus

- 原错题无关联错题本（`subjectId` 为 null）时：按钮点击应给出可读错误提示，不应静默失败或发无效请求 → Task 1 测试覆盖响应含 `subjectId: null`；Task 2 前端校验。
- 答错后入库：`wrongAnswerText` 必须等于用户输入的答案、`mistakeStatus` 必须为 `wrong_attempt` → Task 2 单测断言 payload。
- 答对或未作答入库：payload 不得携带 `wrongAnswerText`/`mistakeStatus` → Task 2 单测断言。
- 重复点击：已加入后按钮必须禁用，避免触发 2 秒去重兜底 → Task 2 单测断言 `addedToNotebook` 后禁用。
- 保存失败（网络/服务端错误）：页面显示错误信息且按钮恢复可点 → Task 2 单测断言。

---

### Task 1: generate 接口返回 `subjectId`

**Files:**
- Modify: `src/app/api/practice/generate/route.ts`
- Test: `src/__tests__/integration/practice.test.ts`

**Interfaces:**
- Consumes: 路由内已有的 `errorItemWithSubject.subjectId`（`prisma.errorItem.findUnique` 已 `include: { subject: true }`，无需改查询）。
- Produces: `POST /api/practice/generate` 的 200 响应体新增字段 `subjectId: string | null`；Task 2 的前端依赖此字段。

- [ ] **Step 1: 写失败测试** — 在 `practice.test.ts` 的 `POST /api/practice/generate` describe 内新增：

```typescript
it('应该在响应中返回原错题的 subjectId', async () => {
    mocks.mockPrismaErrorItem.findUnique.mockResolvedValue({
        ...mockErrorItem,
        subjectId: 'notebook-1',
    });
    mocks.mockAIService.generateSimilarQuestion.mockResolvedValue({
        questionText: '题目',
        answerText: '答案',
        analysis: '解析',
        knowledgePoints: [],
    });

    const request = new Request('http://localhost/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ errorItemId: 'error-item-1', language: 'zh', difficulty: 'medium' }),
        headers: { 'Content-Type': 'application/json' },
    });

    const response = await GENERATE_POST(request);
    const data = await response.json();
    expect(response.status).toBe(200);
    expect(data.subjectId).toBe('notebook-1');
});

it('应该在没有关联错题本时返回 subjectId 为 null', async () => {
    mocks.mockPrismaErrorItem.findUnique.mockResolvedValue({
        ...mockErrorItem,
        subjectId: null,
    });
    mocks.mockAIService.generateSimilarQuestion.mockResolvedValue({
        questionText: '题目',
        answerText: '答案',
        analysis: '解析',
        knowledgePoints: [],
    });

    const request = new Request('http://localhost/api/practice/generate', {
        method: 'POST',
        body: JSON.stringify({ errorItemId: 'error-item-1', language: 'zh' }),
        headers: { 'Content-Type': 'application/json' },
    });

    const response = await GENERATE_POST(request);
    const data = await response.json();
    expect(data.subjectId).toBeNull();
});
```

- [ ] **Step 2: 运行测试确认失败** — `npx vitest run src/__tests__/integration/practice.test.ts`，预期新增 2 条 FAIL（`data.subjectId` 为 undefined）。
- [ ] **Step 3: 实现最小改动** — 在 `route.ts` 的 `return NextResponse.json(similarQuestion);` 前一行加入 `similarQuestion.subjectId = errorItemWithSubject.subjectId ?? null;`（`similarQuestion` 类型为 `ParsedQuestionFromSchema`，多出的字段 TS 不报错、JSON 序列化会带上；若 TS 报 excess property 错误，则改为 `NextResponse.json({ ...similarQuestion, subjectId: errorItemWithSubject.subjectId ?? null })`）。
- [ ] **Step 4: 运行测试确认通过** — `npx vitest run src/__tests__/integration/practice.test.ts`，全部 PASS（含原有用例不回归）。
- [ ] **Step 5: 运行全量回归** — `npm run test:unit && npm run test:integration`，全部 PASS。
- [ ] **Step 6: 提交（需用户确认）** — 展示 `git status` / `git diff`，确认后 `git commit -m "feat: 举一反三接口返回原错题的 subjectId"`。

### Task 2: 练习页「加入错题本」按钮 + i18n

**Files:**
- Modify: `src/lib/translations.ts`（zh `practice` 段约 L1031、en `practice` 段约 L276）
- Modify: `src/app/practice/page.tsx`
- Test: `src/__tests__/unit/practice-add-to-notebook.test.tsx`（新建）

**Interfaces:**
- Consumes: Task 1 的 `subjectId`；`apiClient.post("/api/error-items", payload)`（payload 字段见 Step 3）；`ParsedQuestion`（`@/lib/ai/types`）。
- Produces: 页面内私有逻辑，无对外接口。

- [ ] **Step 1: 新增 i18n 键** — `translations.ts` zh 段 `practice.difficulty` 之前加入：

```typescript
addToNotebook: "加入错题本",
addedToNotebook: "已加入错题本",
addFailed: "加入错题本失败，请重试。",
noNotebook: "原错题未关联错题本，无法加入。",
```

en 段对应位置加入：

```typescript
addToNotebook: "Add to Notebook",
addedToNotebook: "Added to Notebook",
addFailed: "Failed to add to notebook. Please try again.",
noNotebook: "The original item has no notebook. Cannot add.",
```

- [ ] **Step 2: 写失败测试** — 新建 `src/__tests__/unit/practice-add-to-notebook.test.tsx`。由于页面依赖 `useSearchParams`/`useLanguage`，测试用 vi.mock 模拟（`useSearchParams` 返回 `new URLSearchParams('id=error-item-1')`；`useLanguage` 返回 `{ t: zhTranslations, language: 'zh' }`；`apiClient` 的 `post`/`get` 用 `vi.fn()`）。参考现有组件测试的 mock 方式（如 `src/__tests__/unit/geogebra/retry-error-dialog.test.tsx`）。用 `@testing-library/react` 渲染 `<PracticePage />`（`Suspense` 已内置）。用例：

```typescript
// 1. 生成题目后（模拟 apiClient.post 返回含 subjectId 的 ParsedQuestion），
//    页面出现「加入错题本」按钮 → 点击后调用 apiClient.post('/api/error-items', payload)，
//    断言 payload 含 questionText/answerText/analysis/knowledgePoints/subjectId，
//    不含 wrongAnswerText/mistakeStatus。
// 2. 已提交且答错后加入：先填入答案并提交（isCorrect=false 的场景由页面本地判定），
//    再点击加入 → 断言 payload.wrongAnswerText === 用户输入、payload.mistakeStatus === 'wrong_attempt'。
// 3. 点击成功后按钮变为「已加入错题本」且 disabled，再次不可触发 post。
// 4. post 失败时页面显示 t.practice.addFailed 文案，按钮恢复可点。
// 5. subjectId 为 null 时点击 → 显示 t.practice.noNotebook 文案，且不发起 post('/api/error-items')。
```

测试实现要点：`PracticeContent` 只在 `errorItemId` 存在时渲染主界面；点击「生成练习题」触发 `generateQuestion`；用 `fireEvent`/`userEvent` 交互，`waitFor` 断言文案与调用。

- [ ] **Step 3: 运行测试确认失败** — `npx vitest run src/__tests__/unit/practice-add-to-notebook.test.tsx`，预期 FAIL（页面上无该按钮）。
- [ ] **Step 4: 实现页面改动** — `src/app/practice/page.tsx`：

```typescript
// 新增状态
const [savingToNotebook, setSavingToNotebook] = useState(false);
const [addedToNotebook, setAddedToNotebook] = useState(false);
// 题目状态扩为联合类型
type PracticeQuestion = ParsedQuestion & { subjectId?: string | null };
// question state 改用 PracticeQuestion 类型
```

`generateQuestion` 成功后重置 `setAddedToNotebook(false)`（重新生成新题可再次加入）。

新增处理函数（签名固定）：

```typescript
const addToNotebook = async (): Promise<void>
```

逻辑：`question.subjectId` 为空 → `setError(t.practice.noNotebook)` 并 return；否则组装 payload 并 POST：

```typescript
apiClient.post('/api/error-items', {
    questionText: question.questionText,
    answerText: question.answerText,
    analysis: question.analysis,
    knowledgePoints: question.knowledgePoints,
    subjectId: question.subjectId,
    ...(isSubmitted && isCorrect === false
        ? { wrongAnswerText: userAnswer, mistakeStatus: 'wrong_attempt' as const }
        : {}),
})
```

成功：`setAddedToNotebook(true)` + `frontendLogger.info('[Practice]', 'Added to notebook')`；失败：`setError(t.practice.addFailed)` 并用 `frontendLogger.error` 记录；finally 恢复 `savingToNotebook`。

按钮 JSX：放在题目卡片 `CardTitle` 内右侧 `<div className="flex items-center gap-2">` 中、难度 `<select>` 之前：

```tsx
<Button
    variant="ghost" size="sm"
    onClick={addToNotebook}
    disabled={savingToNotebook || addedToNotebook || loading}
>
    {addedToNotebook ? (
        <><CheckCircle className="mr-2 h-4 w-4 text-green-600" />{t.practice.addedToNotebook}</>
    ) : (
        <><NotebookPlus className="mr-2 h-4 w-4" />{t.practice.addToNotebook}</>
    )}
</Button>
```

`NotebookPlus` 从 `lucide-react` 导入（加入现有 import 行）。保存中在按钮内显示 `Loader2 animate-spin` 替代图标。

- [ ] **Step 5: 运行测试确认通过** — `npx vitest run src/__tests__/unit/practice-add-to-notebook.test.tsx`，全部 PASS。
- [ ] **Step 6: 全量回归 + lint** — `npm run test:unit && npm run test:integration`、`npm run lint`，全部通过。
- [ ] **Step 7: 提交（需用户确认）** — 展示 `git status` / `git diff`，确认后 `git commit -m "feat: 举一反三页面支持将新题加入错题本"`。
