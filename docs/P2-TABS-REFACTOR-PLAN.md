# P2 详细方案：tab 列表单一来源重构

> 状态：**方案待审核**
> 日期：2026-11-29
> 目标：消除「tab 列表在 6 处硬编码」的扩展性债务，并加一条防漂移守卫

---

## 1. 问题陈述

### 1.1 现状

`client.js:2648` 定义了 7 个 tab：

```js
const TABS = [
  { id: 'timeline', label: t('tab.timeline') },
  { id: 'engine',   label: t('tab.engine') },
  { id: 'branch',   label: t('tab.branch') },
  { id: 'metrics',  label: t('tab.metrics') },
  { id: 'compare',  label: t('tab.compare') },
  { id: 'theory',   label: t('tab.theory') },
  { id: 'health',   label: t('tab.health') },
];
```

但**同一份 id 列表**在 6 个脚本里各写了一遍：

| # | 文件 | 行 | 形态 | 用途 |
|---|---|---|---|---|
| 1 | `scripts/contract-check.cjs` | 721 | `RENDER_FLOOR` 对象键 | 每页文本量下界 |
| 2 | `scripts/i18n-cjk-scan.cjs` | 127 | 字符串数组 | 遍历渲染 |
| 3 | `scripts/i18n-full-scan.cjs` | 149 | 字符串数组 | 遍历渲染（×6 剧本 ×3 状态） |
| 4 | `scripts/realreact-probe.cjs` | 117 | 字符串数组 | 遍历渲染 |
| 5 | `scripts/render-probe.cjs` | 20 | 字符串数组 | 遍历渲染 |
| 6 | `scripts/i18n-probe.cjs` | 183 | **标签文案数组**（`'Timeline'`） | 断言标签存在 |

### 1.2 风险

| 风险 | 说明 |
|---|---|
| **静默漏检** | 新增 tab 时漏改某处，不报错，只是那个脚本不再覆盖新 tab |
| **已发生的先例** | v2.2.5 修的 `i18n-full-scan` 假通过：传了 `__FORCE_SCENARIO` 但只改 `scenario` 状态、没改 `target`，剧本切换从未生效，扫了 294 次全是同一个剧本 |
| **改标签文案的成本** | 若改某 tab 的中文标签，`i18n-probe.cjs` 的 `forbidden`/`mustHave` 数组要手工同步，易漏 |

### 1.3 为什么现在做

- 历史叙事 tab（P4）、历史模拟（P5）都要新增 tab
- 不先消除债务，每个新 tab 都要改 6 处
- 成本 ~30 行，零引擎风险

---

## 2. 方案设计

### 2.1 新建 `scripts/tabs.cjs`

单一来源，导出三个东西：

```js
'use strict';
/**
 * tab 列表的单一来源。
 * 为什么需要：这份 id 列表曾在 6 个脚本里各写一遍，新增 tab 漏改一处
 * 不会报错，只会静默不覆盖（v2.2.5 的 i18n-full-scan 假通过就是同类问题）。
 * client.js 里的 TABS 定义由 contract-check 与本文件比对，防止两边漂移。
 */

/** 7 个 tab 的 id，顺序即 UI 显示顺序。 */
const TABS = ['timeline', 'engine', 'branch', 'metrics', 'compare', 'theory', 'health'];

/** 每页渲染文本片段数下界（v2.0 实测；下界留 5% 余量，防正常微调误报）。 */
const RENDER_FLOOR = {
  timeline: 20, engine: 140, branch: 75, metrics: 250,
  compare: 80, theory: 90, health: 110,
};

/** tab id → i18n 词条 key。 */
const TAB_LABEL_KEY = (id) => 'tab.' + id;

module.exports = { TABS, RENDER_FLOOR, TAB_LABEL_KEY };
```

### 2.2 改造 5 处（数组型）

| 文件 | 改法 |
|---|---|
| `i18n-cjk-scan.cjs` | `const { TABS } = require('./tabs.cjs');` → `const tabs = process.argv[2] ? [process.argv[2]] : TABS;` |
| `i18n-full-scan.cjs` | 同上 |
| `realreact-probe.cjs` | `const { TABS } = require('./tabs.cjs');` |
| `render-probe.cjs` | 同上 |
| `contract-check.cjs` | `const { TABS, RENDER_FLOOR } = require('./tabs.cjs');` |

### 2.3 第 6 处特殊处理：`i18n-probe.cjs`

它用的是**标签文案**而非 id：

```js
const mustHave = ['Timeline', 'Engine', 'Branches', 'Metrics', 'Compare', 'Theory'];
const forbidden = ['历史长河', '演化引擎', '三岔路口', '指标矩阵', '情景对比', '理论底座'];
```

**不能简单替换**——但可以改为从 `locale/en.json` 与 `locale/zh.json` 动态读取：

```js
const { TABS, TAB_LABEL_KEY } = require('./tabs.cjs');
const enDict = require('../locale/en.json');
const zhDict = require('../locale/zh.json');

const mustHave = TABS.filter((id) => id !== 'health').map((id) => enDict[TAB_LABEL_KEY(id)]);
const forbidden = TABS.map((id) => zhDict[TAB_LABEL_KEY(id)]);
```

**注意**：原 `mustHave` 不含 `health`（`'Model health'`），`forbidden` 也不含
`'模型体检'`。需确认这是有意还是遗漏——见 §4 待确认问题 Q1。

### 2.4 新增防漂移守卫

在 `contract-check.cjs` 加一条检查：

```js
// tab 列表单一来源：client.js 的 TABS 必须与 scripts/tabs.cjs 一致
const tabsSrc = fsx.readFileSync(pathx.join(ROOT, 'scripts', 'tabs.cjs'), 'utf8');
const tabIdsFromSrc = [...tabsSrc.matchAll(/TABS\s*=\s*\[([^\]]+)\]/)][0];
// 从 client.js 抽 TABS 的 id
const clientTabs = [...client.matchAll(/\{ id: '([a-z]+)', label: t\('tab\./g)].map((m) => m[1]);
const shared = require(pathx.join(ROOT, 'scripts', 'tabs.cjs'));
check('tab 列表单一来源一致', JSON.stringify(clientTabs) === JSON.stringify(shared.TABS),
  'client=' + clientTabs.join(',') + ' | shared=' + shared.TABS.join(','));
```

**这是本方案的核心价值**：不只是「集中定义」，而是**能检测两边漂移**。

---

## 3. 实施步骤

| 步 | 动作 | 验证 |
|---|---|---|
| 1 | 新建 `scripts/tabs.cjs` | `node -e "require('./scripts/tabs.cjs')"` |
| 2 | 改 `render-probe.cjs`（最简单，先验证模式） | `node scripts/render-probe.cjs` 输出 7 个键 |
| 3 | 改 `contract-check.cjs`（用 TABS + RENDER_FLOOR） | `node scripts/contract-check.cjs` |
| 4 | 改 `i18n-cjk-scan.cjs` | `node scripts/i18n-cjk-scan.cjs` |
| 5 | 改 `i18n-full-scan.cjs` | `node scripts/i18n-full-scan.cjs` |
| 6 | 改 `realreact-probe.cjs` | `node scripts/realreact-probe.cjs` |
| 7 | 改 `i18n-probe.cjs`（特殊，最后） | `node scripts/i18n-probe.cjs` |
| 8 | 加防漂移守卫到 `contract-check.cjs` | 故意改 client.js 的 TABS 一个 id，确认守卫报错 |
| 9 | `npm run verify` 全量 | 404 项全绿 |

**顺序理由**：先改最简单的（render-probe）验证模式可行，最后改特殊的（i18n-probe）。

---

## 4. 待确认问题

| # | 问题 | 我的判断 |
|---|---|---|
| Q1 | `i18n-probe.cjs` 的 `mustHave`/`forbidden` 为何不含 `health`？ | 可能是遗漏（health 是后加的 tab）。改为动态生成后会**包含** health，等于顺带修一个覆盖漏洞。需确认这不是有意排除 |
| Q2 | `scripts/tabs.cjs` 是否会被 `pack-check.cjs` 判定为「多余文件」？ | 需检查 `pack-check.cjs` 的文件白名单 |
| Q3 | `TAB_LABEL_KEY` 是否过度设计？ | 只用于 i18n-probe。若 Q1 的答案是「有意排除 health」，可以硬编码例外，不必抽函数 |

---

## 5. 风险与回滚

| 风险 | 等级 | 缓解 |
|---|---|---|
| 改动导致某脚本行为变化 | 低 | 逐脚本验证，每步单独跑 |
| `pack-check.cjs` 拒绝新文件 | 低 | 先查白名单（Q2） |
| i18n-probe 行为变化（Q1） | **中** | 先确认 Q1；若有意排除 health，保留硬编码例外 |
| 防漂移守卫误报 | 低 | 守卫只比对 id 数组，不比对标签 |

**回滚**：单次提交，`git revert` 即可。不碰引擎区、不改 client.js 逻辑。

---

## 6. 验收标准

| # | 标准 |
|---|---|
| 1 | `scripts/tabs.cjs` 存在，导出 `TABS` / `RENDER_FLOOR` |
| 2 | 6 处硬编码全部消除（`grep` 验证只剩 tabs.cjs 一处） |
| 3 | 新增防漂移守卫，且**故障注入验证**（改 client.js 一个 id → 守卫报错） |
| 4 | `npm run verify` 404 项全绿 |
| 5 | 引擎区（第 8–572 行）零改动 |
| 6 | 中文渲染逐字不变 |

---

## 7. 不做什么

| 不做的 | 理由 |
|---|---|
| 不重构 client.js 的 TABS 定义 | 它在展示层，由 i18n 驱动，抽取会引入循环依赖 |
| 不改 tab 的 UI 或标签文案 | 本次只消除重复，不改行为 |
| 不新增 tab | P4/P5 才做 |
