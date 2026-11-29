# 维护清单

> 建立日期：2026-11-29
> 适用版本：v2.2.6
> 用途：本项目当前无待办扩展项，进入维护阶段。本文档列出需要定期做的事，
> 以及常见改动的正确流程（避免踩已知的坑）。

---

## 1. 常规检查（建议每月一次）

### 1.1 跑全量验证

```bash
cd D:\DeepseekAPP\Singularity
npm run verify
```

**期望：407/407 通过，exit 0。**

若失败，按 §3 排查。

### 1.2 检查依赖与运行时

```bash
node --version          # 需 ≥ 18（本项目用 node:test 内置断言）
npm ls --depth=0        # 应无 dependencies（本项目零运行时依赖）
```

**本项目的关键特性：零运行时依赖、离线纯 JS 引擎、无 Host RPC。**
若发现引入了依赖，需重新评估。

### 1.3 检查与市场条目是否一致

市场条目由 `dist/market-entry.json` 描述，其内容由
`scripts/make-market-entry.cjs` 从实际代码统计生成。

```bash
node scripts/make-market-entry.cjs
git diff dist/        # 若有变化，说明代码统计变了，需重新提交市场 PR
```

**注意**：市场条目**没有 version 字段**，安装指向仓库 HEAD。
所以**推送即发布**——任何推送到 main 的改动都会立即被新安装者拿到。

---

## 2. 常见改动的正确流程

### 2.1 改 i18n 文案（最容易踩坑）

**必须按此顺序，否则英文环境会显示中文：**

```bash
# 1. 改 locale/zh.json 和 locale/en.json（两个都要改，键集必须一致）
# 2. 重新注入 I18N_DICTS（构建期内联，不跑这步英文不生效）
npm run i18n
# 3. 若改了引擎返回的中文语义串，还需更新 TX 映射
# 4. 验证
npm run verify
```

**为什么**：`client.js` 里有**两份**内联词典——

| 常量 | 位置 | 来源 | 何时需改 |
|---|---|---|---|
| `ZH_FALLBACK` | ~第 900 行 | **手写维护** | 手动改 |
| `I18N_DICTS` | ~第 939 行 | **构建期从 locale/*.json 注入** | 跑 `npm run i18n` |

`ZH_FALLBACK` 是错误边界与 locale 服务缺失时的兜底。
**它现在有守卫**（`contract-check.cjs` 的「ZH_FALLBACK 值与 locale/zh.json 一致」），
改文案忘了同步会被自动抓出——但正确做法仍是两边都改。

### 2.2 新增 tab

**v2.2.6 重构后，只需改 3 处：**

1. `scripts/tabs.cjs` — 加 id 到 `TABS`，加下界到 `RENDER_FLOOR`
2. `client.js` — 加 `TABS` 条目 + 渲染函数
3. `locale/*.json` — 加 `tab.<id>` 键（中英）

**守卫会自动校验**：
- client.js 的 TABS 与 `tabs.cjs` 是否一致
- `RENDER_FLOOR` 的键集合与 `TABS` 是否一致

**唯一例外**：`scripts/i18n-probe.cjs` 仍保留标签文案硬编码
（它断言首屏可见标签，与遍历用的 id 列表性质不同）。新增 tab 后
**需手动检查**是否需要把新标签加进它的 `mustHave`/`forbidden`。

### 2.3 改引擎区（第 8–572 行）

**这是最高风险改动。** 必须：

1. 同步更新 `MODEL-CONTRACT.md`（契约检查会比对常数与公式）
2. 重算 `docs/calibration.json`（校准数据）
3. 检查 40 处硬编码结局名断言（见 §4）
4. 跑 `npm run verify`
5. **考虑用分支**——这是唯一强烈建议用分支的场景

**引擎区被逐字节契约锁定**：`contract-check.cjs` 用 `ENGINE-BEGIN`/`ENGINE-END`
标记切片并断言快照相等。改动引擎区必须同步更新快照。

---

## 3. 故障排查

### 3.1 `npm run verify` 失败

按失败的具体检查项定位：

| 失败项 | 含义 | 处理 |
|---|---|---|
| `契约已漂移` | 引擎区与 MODEL-CONTRACT.md 不一致 | 同步文档，或确认改动是否有意 |
| `tab 列表单一来源一致` | client.js 与 tabs.cjs 的 TABS 不一致 | 两边同步 |
| `RENDER_FLOOR 覆盖全部 tab` | 新增 tab 忘了配下界 | 在 tabs.cjs 补 |
| `ZH_FALLBACK 值与 locale 一致` | 改了 locale 忘了同步 ZH_FALLBACK | 同步两边 |
| `英文渲染零中文残留` 失败 | 漏翻 / 漏注入 | 跑 `npm run i18n` |
| `渲染片段数低于下界` | 括号错位吞了卡片 | 检查渲染树结构 |

### 3.2 英文界面显示中文

**最常见原因：改了 locale 但没跑 `npm run i18n`。**

排查顺序：

```bash
# 1. 检查 I18N_DICTS 是否含新键
node -e "const s=require('fs').readFileSync('client.js','utf8');
const i=s.indexOf('const I18N_DICTS');
console.log(s.slice(i,i+200));"

# 2. 检查 ZH_FALLBACK 是否同步
node scripts/i18n-audit.cjs
```

### 3.3 网络问题（本机特有）

**本机存在 DNS 污染**：`github.com` 会被解析到 `57.155.223.240`
（不在 GitHub 官方 IP 段 `140.82.112.0/20` 内），导致 `git push` 失败。

**检查**：

```powershell
Test-NetConnection github.com -Port 443 -InformationLevel Quiet
```

- `True` → 正常，可直接 push
- `False` → DNS 被污染。`api.github.com` 通常仍可用，
  可临时通过 GitHub Git Data API 推送，或更换 DNS 服务器

---

## 4. 关键事实速查

### 4.1 项目规模

| 项 | 数值 |
|---|---|
| 版本 | v2.2.6 |
| 测试 | **407 项**（契约 148 / 引擎 78 / 对抗 29 / 挂载 72 / 深层 39 / 发布 41） |
| 引擎区 | 第 8–572 行（逐字节契约锁定） |
| 展示层 | 第 573 行至文件末 |
| tab | 7 个（timeline/engine/branch/metrics/compare/theory/health） |
| i18n 视图键 | 319（中英各一份） |
| TX 语义映射 | ~296 条 + 11 条动态句模板 |
| 校准 | 2000 样本，seed 42，11 个字段 |

### 4.2 40 处硬编码结局名断言的位置

改引擎会移动这些基线，必须逐一检查：

| 文件 | 数量 |
|---|---|
| `tests/engine.test.cjs` | 16 |
| `tests/adversarial.test.cjs` | 11 |
| `scripts/contract-check.cjs` | 11 |
| `tests/mount.test.cjs` | 2 |
| **合计** | **40** |

### 4.3 已知的结构性限制（契约 §9）

| # | 限制 | 状态 |
|---|---|---|
| 1 | `COLLAPSE_GAIN = 1.8` 无独立实证依据 | 已声明，不可消除 |
| 4 | 模型是前馈直线推演，非动力学系统 | **已评估，决定不修**（与核心命题冲突，见 `P1-FEEDBACK-LOOPS-AUDIT.md`） |
| 9 | 租金压力是静态函数 | 同上 |
| 10 | 政策重定向仍是前馈插值 | 同上 |

**这些不是待办项，是已声明的取舍。** 契约 §9 的作用就是让读者能质疑它们。

---

## 5. 明确不做的事

| 事项 | 理由 | 文档 |
|---|---|---|
| 四条反馈回路（F1/F2/F4） | 与核心命题「制度由人写出来」冲突 | `P1-FEEDBACK-LOOPS-AUDIT.md` |
| 历史叙事 tab（P4） | 与 STAGES + DYNAMICS 重叠 | `P4-P5-NECESSITY-AUDIT.md` |
| 历史演化模拟（P5） | 外推无新信息（实证）+ 稀释主模型可信度 | `P4-P5-NECESSITY-AUDIT.md` |
| Playwright 视觉回归 | GUI 401 未解决，环境不可用 | — |

**若未来要重启其中任何一项，先读对应文档的「不做的理由」，确认前提是否变了。**

---

## 6. 什么情况下应该重新评估扩展

| 触发条件 | 说明 |
|---|---|
| 用户明确要求某功能 ≥2 次 | 真实需求出现，而非「有事可做」 |
| 发现新的真实缺陷 | 像 v2.2.6 发现的 `ZH_FALLBACK` 漂移那样 |
| 依赖/运行环境变化 | 如 DSH 升级导致插件 API 变化 |
| 有可靠的新数据源 | 特别是 P5 需要的历史量化序列 |

**反之，以下不构成重启理由**：
- 「很久没更新了」
- 「想加点功能」
- 「别的插件有」

---

## 7. 维护阶段的核心原则

> **本项目已进入维护阶段。维护 ≠ 不做事，而是「只在有真实问题时才改」。**

三条判断标准：

1. **它是不是一个真实缺陷？** （而非「可以更好」）
2. **修复成本是否远小于收益？** （P2/P3-a 都是 0.5 天修 3 个真实缺陷）
3. **会不会破坏已有的诚实性？** （新增自造参数、混淆模型边界都属此类）

**符合 1+2 就做；符合 3 就不做，无论成本多低。**
