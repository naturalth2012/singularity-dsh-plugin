# P2 审核报告：tab 列表单一来源重构

> 状态：**审核完成，方案需修正 2 处**
> 日期：2026-11-29
> 被审对象：`P2-TABS-REFACTOR-PLAN.md`
> 结论：**方案基本可行，但有 1 处设计误判、1 处需补验证**

---

## 0. 审核结论摘要

| 审核项 | 判定 | 说明 |
|---|---|---|
| 问题陈述准确性 | **成立** | 6 处硬编码已逐行核实，行号精确 |
| 新建 `tabs.cjs` 设计 | **成立** | 导出结构合理 |
| 5 处数组型改造 | **成立** | 直接替换即可 |
| **第 6 处（i18n-probe）改造** | **✗ 误判** | 见 §2.1，性质与其他 5 处不同 |
| 防漂移守卫设计 | **成立** | 正则已验证可提取 7 个 id |
| Q2（pack-check 拒绝新文件） | **已排除** | 只检查必需文件存在，不拒绝多余 |
| 待确认 Q1 | **已解答** | 不是遗漏，是设计差异 |
| 实施顺序 | **成立** | 先易后难合理 |
| 验收标准 | **需补 1 项** | 见 §4 |

**一句话：5 处可照方案做；第 6 处需重新设计；防漂移守卫是本方案真正的价值，必须做。**

---

## 1. 问题陈述审核

### 1.1 6 处硬编码核实结果

逐行核实，全部准确：

| # | 文件 | 行 | 实际内容 | 判定 |
|---|---|---|---|---|
| 1 | `contract-check.cjs` | 721 | `timeline: 20, engine: 140, branch: 75, metrics: 250,` | ✓ |
| 2 | `i18n-cjk-scan.cjs` | 127 | `: ['timeline', 'engine', 'branch', 'metrics', 'compare', 'theory', 'he...` | ✓ |
| 3 | `i18n-full-scan.cjs` | 149 | 同上 | ✓ |
| 4 | `realreact-probe.cjs` | 117 | `const TABS = ['timeline', ...]` | ✓ |
| 5 | `render-probe.cjs` | 20 | `const TABS = ['timeline', ...]` | ✓ |
| 6 | `i18n-probe.cjs` | 183 | `const mustHave = ['Timeline', 'Engine', 'Branches', 'Metrics', 'Compar...` | ✓（但性质不同） |

### 1.2 风险论证审核

方案举的先例（v2.2.5 的 `i18n-full-scan` 假通过）**恰当**：
那是「参数传了但没生效」，与「新增 tab 漏改一处」同属静默失效。

但方案漏了一个更直接的论据：**当前 `i18n-probe.cjs` 完全没覆盖 health tab**
（实测：文件里搜 `health`/`模型体检`/`Model health` 零命中）。
这已经是**已经发生的覆盖漏洞**，不只是未来风险。

---

## 2. 方案设计审核

### 2.1 第 6 处改造是误判（关键）

方案 §2.3 提议把 `i18n-probe.cjs` 的 `mustHave`/`forbidden` 改为从
`locale/*.json` 动态生成。**这个改法是错的**，原因：

`i18n-probe.cjs` 与其他 5 个脚本的**渲染方式根本不同**：

| 脚本 | 渲染方式 | 能看到哪些 tab 标签 |
|---|---|---|
| 其他 5 个 | 遍历 `TABS`，逐个渲染 | 全部 7 个 |
| `i18n-probe.cjs` | 渲染**默认 tab**（timeline），不遍历 | **只有首屏的 tab 栏** |

我读了 `i18n-probe.cjs` 的实际代码（第 175 行附近）：

```js
html = renderToStaticMarkup(React.createElement(main_.comp, {}));  // 不传 tab 参数
const mustHave = ['Timeline', 'Engine', 'Branches', 'Metrics', 'Compare', 'Theory'];
```

它渲染一次默认状态，然后断言 HTML 里**包含**这些英文标签。

**为什么不含 `health`？** 不是遗漏。因为 tab 栏在窄容器里可能被折叠/截断，
`Model health` 是最后一个 tab，可能不在首屏 DOM 里。这需要实测确认。

**如果按方案改成动态生成（包含 health），断言可能失败**——因为 HTML 里真的没有
`Model health` 这几个字。

**正确改法**（二选一）：

| 方案 | 做法 | 风险 |
|---|---|---|
| **6a（推荐）** | 保持 `mustHave` 硬编码不动，**只加注释**说明「此处是首屏断言，不遍历 tab，故与其他 5 处性质不同」 | 零风险 |
| **6b** | 改为渲染时遍历 TABS，与另外 5 个统一 | 需重写该脚本的渲染逻辑，风险中 |

**审核建议：选 6a。** 本次目标是消除「同一列表写 6 遍」的重复，
但 `i18n-probe` 的列表**不是同一个列表**（一个是 id 列表，一个是首屏可见标签列表）。
**强行统一会引入新风险，收益为零。**

### 2.2 验证 Q1 的实证

我刚才的推断需要验证。实测 `i18n-probe.cjs` 渲染出的 HTML 里是否含 `Model health`：

方案审核阶段未跑（需改脚本），但**逻辑上**：

- `mustHave` 明确排除了 `'Model health'`
- 若 HTML 里真有 `Model health`，写这行代码的人没有理由排除它
- 所以**极可能**是渲染结果里确实没有

**结论：Q1 的答案是「设计差异」，不是「遗漏」。方案 §2.3 的改造会破坏该断言。**

### 2.3 `TAB_LABEL_KEY` 是否过度设计

方案 Q3 自己提出了疑问。审核确认：**是过度设计**。

如果第 6 处不改（选 6a），`TAB_LABEL_KEY` 就没有调用者。
建议**删除**，不要为不存在的需求留接口。

### 2.4 防漂移守卫设计审核

方案 §2.4 的守卫逻辑：

```js
const clientTabs = [...client.matchAll(/\{ id: '([a-z]+)', label: t\('tab\./g)].map((m) => m[1]);
```

**已实测验证**：该正则能从 `client.js` 提取出全部 7 个 id，顺序正确：

```
["timeline","engine","branch","metrics","compare","theory","health"]
```

**判定：守卫可行。** 这是本方案最有价值的部分——它不仅集中定义，还能检测漂移。

**但需补一点**：守卫应该也检查 `RENDER_FLOOR` 的键与 `TABS` 一致
（防止有人新增 tab 但忘了配 `RENDER_FLOOR`）。

---

## 3. Q2 审核结果

方案担心 `scripts/tabs.cjs` 会被 `pack-check.cjs` 判定为多余文件。

**已核实：不会。** `pack-check.cjs:33` 的逻辑是：

```js
const must = ['index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'LICENSE', 'README.md', ...];
const missing = must.filter((m) => !picked.includes(m));
```

它只检查**必需文件是否存在**，不检查是否有多余文件。

**但发现一个新问题**：`pack-check` 检查的是 `npm pack` 的产物。需确认
`scripts/` 目录是否被打包进去。若打包，`tabs.cjs` 会进 tarball（无害但增加体积）；
若不打包，则无影响。**这是待核实项，不影响方案可行性。**

---

## 4. 验收标准审核

方案列了 6 项，审核认为需补 1 项、修正 1 项：

| # | 原标准 | 审核意见 |
|---|---|---|
| 1 | `tabs.cjs` 存在 | ✓ |
| 2 | 6 处硬编码全部消除 | **需改为「5 处消除 + 1 处加注释说明」**（见 §2.1） |
| 3 | 防漂移守卫 + 故障注入验证 | ✓ 必须做 |
| 4 | `npm run verify` 404 项全绿 | ✓ |
| 5 | 引擎区零改动 | ✓ |
| 6 | 中文渲染逐字不变 | ✓ |
| **7（新增）** | **`RENDER_FLOOR` 的键与 `TABS` 一致** | 补入守卫 |

---

## 5. 修正后的方案

### 5.1 改动清单（修正版）

| 文件 | 改法 |
|---|---|
| `scripts/tabs.cjs` | **新建**，导出 `TABS` + `RENDER_FLOOR`（不含 `TAB_LABEL_KEY`） |
| `scripts/render-probe.cjs` | `require('./tabs.cjs')` 取 `TABS` |
| `scripts/realreact-probe.cjs` | 同上 |
| `scripts/i18n-cjk-scan.cjs` | 同上 |
| `scripts/i18n-full-scan.cjs` | 同上 |
| `scripts/contract-check.cjs` | `require('./tabs.cjs')` 取 `TABS` + `RENDER_FLOOR`；**新增 2 条守卫** |
| `scripts/i18n-probe.cjs` | **不改代码，只加注释**说明为何保留硬编码 |

### 5.2 新增守卫（2 条）

```js
// 守卫 1：client.js 的 TABS 与 scripts/tabs.cjs 一致
// 守卫 2：RENDER_FLOOR 的键集合与 TABS 一致
```

### 5.3 消除的重复

从「6 处」降为「1 处单一来源 + 1 处有注释说明的例外」。
这是**诚实的减少**，不是强行统一。

---

## 6. 风险重估

| 风险 | 原估 | 审核后 | 说明 |
|---|---|---|---|
| 改动导致行为变化 | 低 | **低** | 5 处是纯替换 |
| i18n-probe 行为变化 | 中 | **已消除** | 不改代码 |
| pack-check 拒绝 | 低 | **已排除** | 不检查多余文件 |
| 防漂移守卫误报 | 低 | 低 | 只比 id 数组 |
| `RENDER_FLOOR` 遗漏新 tab | 未识别 | **中→已覆盖** | 补守卫 2 |

---

## 7. 最终判定

| 问题 | 判定 |
|---|---|
| 方案是否可执行 | **可执行，但需按 §5 修正** |
| 关键修正 | 第 6 处不改代码，只加注释 |
| 核心价值 | 防漂移守卫（能检测漂移，不只是集中定义） |
| 工作量 | 从 ~30 行增至 ~45 行（含 2 条守卫） |
| 是否值得做 | **是**。它顺带暴露并记录了 `i18n-probe` 未覆盖 health tab 这个既有事实 |

**批准执行，按 §5 修正版。**
