# 举一反三新题「加入错题本」设计方案（短设计）

日期：2026-12-18

## 意图

在 `/practice` 举一反三页面生成新题后，提供「加入错题本」按钮，把 AI 生成的新题保存进错题本，
形成"练错的新题也能入库复习"的闭环。

## 决策（已与用户确认）

- **按钮始终可用**：无论新题是否作答、答对或答错，按钮都出现，是否入库由用户自主选择。
- **入库位置**：存入原错题所在的错题本（沿用原错题的 `subjectId`）。
- **错误答案带入**：若用户已提交答案且判为答错，将 `userAnswer` 存为 `wrongAnswerText`，
  `mistakeStatus` 存为 `wrong_attempt`；答对或未作答时这两个字段留空（用户可后续在详情页校对）。

## 技术方案

1. **`POST /api/practice/generate`**（`src/app/api/practice/generate/route.ts`）
   响应中附加 `subjectId`（原错题的 `errorItemWithSubject.subjectId`），前端免发额外请求。

2. **`/practice` 页面**（`src/app/practice/page.tsx`）
   - 题目卡片标题区（难度选择/重新生成按钮旁）新增「加入错题本」按钮，题目生成后始终显示。
   - 点击后组装 payload 调用现有 `POST /api/error-items`：
     `questionText / answerText / analysis / knowledgePoints / subjectId`，
     以及按决策带入的 `wrongAnswerText / mistakeStatus`；无原图（`originalImageUrl` 为空）。
   - 保存成功：按钮变为已加入状态（禁用 + 对勾图标），防止重复点击；接口本身另有 2 秒去重兜底。
   - 失败：复用页面现有错误提示样式。

3. **i18n**（`src/lib/translations.ts`）
   `practice` 段新增 `addToNotebook` / `addedToNotebook` / `addFailed` 等 zh/en 双语键。

## 目标 / 非目标

- 目标：一键入库，入库后与普通错题完全一致（可筛选复习、详情页编辑校对）。
- 非目标：不引入编辑弹窗（校对在详情页完成）；不改动 `/api/error-items` 接口本身。

## 约束

- 错误响应、日志沿用项目规范（`@/lib/api-errors`、`frontendLogger`）。
- UI 文案必须走 i18n，同时支持 PC/移动端。
