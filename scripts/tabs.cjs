'use strict';
/**
 * tab 列表的单一来源。
 * ------------------------------------------------------------------
 * 为什么需要：这份 7 个 tab 的 id 列表曾在 6 个脚本里各写一遍。新增 tab 时
 * 漏改一处**不会报错**，只会让那个脚本静默不再覆盖新 tab——v2.2.5 修的
 * `i18n-full-scan` 假通过就是同类问题（传了 __FORCE_SCENARIO 但只改 scenario
 * 状态、没改 target，剧本切换从未生效，扫了 294 次全是同一个剧本）。
 *
 * 本文件由 `contract-check.cjs` 的两条守卫保护：
 *   1. client.js 里 TABS 的 id 顺序必须与本文件的 TABS 完全一致
 *   2. RENDER_FLOOR 的键集合必须与 TABS 完全一致（防新增 tab 忘配下界）
 *
 * 例外说明：`i18n-probe.cjs` 仍保留自己的标签数组，**这是有意的**。
 * 它断言的是「首屏渲染出的英文标签文案」，而不是遍历 tab——两者的列表
 * 不是同一个东西（一个是 id，一个是可见文案），强行统一会引入新风险。
 * 该脚本的硬编码处已加注释说明。
 */

/** 7 个 tab 的 id，顺序即 UI 显示顺序。 */
const TABS = ['timeline', 'engine', 'branch', 'metrics', 'compare', 'theory', 'health'];

/**
 * 每页渲染文本片段数下界（v2.0 实测）。
 * 下界留约 5% 余量，防正常微调误报；用于抓「括号错位吞卡片」这类
 * 语法合法但内容丢失的缺陷（v1.8 曾因此吞掉体检页 4 张卡）。
 */
const RENDER_FLOOR = {
  timeline: 20, engine: 140, branch: 75, metrics: 250,
  compare: 80, theory: 90, health: 110,
};

module.exports = { TABS, RENDER_FLOOR };
