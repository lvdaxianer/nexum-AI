import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { chromium } from 'playwright'

const dir = path.resolve('artifacts/agent-goal-mode')
const skillAssets = path.join(os.homedir(), '.kimi-code/skills/blogcraft/assets')
const executablePath = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1260/chrome-headless-shell-mac-arm64/chrome-headless-shell')

const cardTemplate = fs.readFileSync(path.join(skillAssets, 'example-card-template.html'), 'utf8')
const memeTemplate = fs.readFileSync(path.join(skillAssets, 'meme-template.html'), 'utf8')
const coverTemplate = fs.readFileSync(path.join(skillAssets, 'cover-template.html'), 'utf8')

function withDefaults(template, defaults) {
  return template.replace(/const DEFAULTS = \{[\s\S]*?\};/, `const DEFAULTS = ${JSON.stringify(defaults, null, 2)};`)
}

const browser = await chromium.launch({ executablePath })

async function renderTemplate(html, filename, viewport, selector, checkPre = false) {
  const htmlPath = path.join(dir, `${filename}.html`)
  const pngPath = path.join(dir, `${filename}.png`)
  fs.writeFileSync(htmlPath, html)
  const page = await browser.newPage({ viewport, deviceScaleFactor: 2 })
  await page.goto(`file://${htmlPath}`)
  await page.waitForTimeout(400)
  if (checkPre) {
    const pres = await page.locator('pre:visible').evaluateAll((els) => els.map((el) => ({
      text: el.textContent,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    })))
    for (const pre of pres) {
      if (pre.scrollWidth > pre.clientWidth + 1) throw new Error(`${filename} pre overflow: ${pre.text}`)
    }
  }
  if (selector) await page.locator(selector).screenshot({ path: pngPath })
  else await page.screenshot({ path: pngPath })
  await page.close()
  console.log(`rendered ${filename}.png`)
}

for (const [html, png] of [
  ['04-checkpoint-sequence.html', '04-checkpoint-sequence.png'],
  ['06-subagent-gates.html', '06-subagent-gates.png'],
]) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1200 }, deviceScaleFactor: 2 })
  await page.goto(`file://${path.join(dir, html)}`)
  await page.addStyleTag({ content: '.toolbar{display:none!important}' })
  await page.waitForTimeout(400)
  await page.locator('.container').screenshot({ path: path.join(dir, png) })
  await page.close()
  console.log(`rendered ${png}`)
}

await renderTemplate(withDefaults(memeTemplate, {
  badge: '当场卡住',
  title: '它又问我能不能开始？',
  sub: '计划如下，需要我开始执行吗？',
  mood: 'panic',
  theme: 'yellow',
}), '01-meme-start', { width: 960, height: 540 }, null)

await renderTemplate(withDefaults(cardTemplate, {
  mode: 'compare',
  leftStyle: 'info',
  rightStyle: 'good',
  kicker: '准入边界 · admitNexumGoalRun / beforeTerminal',
  title: '开着 goalMode，不等于每句话都进监督循环',
  leftLabel: '普通信息问答',
  leftTag: '无持久化 Goal / 无编排条件',
  leftLines: [
    'Prompt: “服务启动了吗？前端访问地址是多少？”',
    'GoalRun: 不创建（admitNexumGoalRun 返回 undefined）',
    '模型回答后: beforeTerminal 直接放行',
    '结果: 1 次模型调用，0 条 goal.* journal',
    'Session: status = completed',
  ],
  rightLabel: '受监督目标',
  rightTag: 'Goal / 编排 criteria',
  rightLines: [
    '来源 A: goalStore 中 created / active / paused Goal',
    '来源 B: orchestrationPlan 非空验收条件',
    '冻结: 原始 prompt.text + criteria provenance',
    '模型说完成 → 进入 verifyNexumGoalTerminal',
    '未通过 → deferCompletedTerminal 自动续跑',
  ],
  takeaway: '目标模式是执行策略；没有验收边界时强行续跑，只会把普通问答拖成死循环。',
}), '02-scope-compare', { width: 1120, height: 1400 }, '#stage', true)

await renderTemplate(withDefaults(cardTemplate, {
  mode: 'compare',
  leftStyle: 'bad',
  rightStyle: 'info',
  kicker: '权限边界 · 文档说法 vs 当前代码',
  title: 'Prompt 说“不绕过 deny”，代码却先 return allow',
  leftLabel: '提示词与早期设计口径',
  leftTag: '听起来很安全',
  leftLines: [
    'goal-mode.txt 第 13 条：',
    '“目标模式不是绕过显式拒绝或 Host 安全限制。”',
    '2026-12-08 设计文档：',
    '“只自动通过权限策略结果为 ask 的请求”',
    '“明确 deny ……仍然有效”',
  ],
  rightLabel: '代码与测试断言',
  rightTag: '当前仓库',
  rightLines: [
    'permission.ts:105（策略求值之前）：',
    'if (await options.isGoalMode?.(request.sessionID)) return "allow"',
    'permission.test.ts:245 测试名：',
    '"goal mode overrides an explicit deny policy"',
    'openspec/specs/goal-mode/spec.md 同样断言 deny → allow',
  ],
  takeaway: '真正的硬边界在 Broker 之外：Plan 模式在权限评估前拦截（plan_mode_restricted），OS/Host/Sandbox 硬限制不由 Broker 放行。',
}), '03-boundary-truth', { width: 1120, height: 1400 }, '#stage', true)

const tableHtml = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #eef3f8; font-family: "PingFang SC", "Hiragino Sans GB", sans-serif; }
#stage { width: 1120px; padding: 40px 44px 36px; background: #f7f9fc; }
.kicker { display: inline-block; background: #2563eb; color: #fff; font-size: 20px; font-weight: 700; padding: 8px 18px; border-radius: 999px; }
h1 { font-size: 36px; color: #111827; margin: 20px 0 10px; letter-spacing: -0.5px; }
.sub { font-size: 21px; color: #4b5563; margin-bottom: 26px; }
table { width: 100%; border-collapse: separate; border-spacing: 0; background: #fff; border-radius: 18px; overflow: hidden; box-shadow: 0 6px 24px rgba(15,23,42,.08); font-size: 23px; }
th { background: #1e293b; color: #fff; text-align: left; padding: 18px 20px; font-size: 21px; }
td { padding: 19px 20px; border-bottom: 1px solid #e5e7eb; color: #1f2937; }
tr:last-child td { border-bottom: none; }
tr.stop td { background: #fef2f2; color: #b91c1c; font-weight: 700; }
.mono { font-family: "SFMono-Regular", Menlo, monospace; font-weight: 700; }
.takeaway { margin-top: 24px; background: #fef3c7; border-left: 8px solid #f59e0b; padding: 18px 22px; border-radius: 12px; font-size: 23px; font-weight: 700; color: #78350f; line-height: 1.45; }
.note { margin-top: 14px; font-size: 18px; color: #6b7280; }
</style></head><body><div id="stage">
<span class="kicker">无进展熔断 · 确定性决策</span>
<h1>为什么测试里恰好跑了 5 次模型调用就停？</h1>
<div class="sub">输入指纹不变时，noProgressCount 的递增发生在返回决策的那一行</div>
<table>
<tr><th>模型调用</th><th>与上次 fingerprint 对比</th><th>Supervisor 决策</th><th>journal 记录的 noProgressCount</th></tr>
<tr><td class="mono">#1</td><td>首次观察（无上次指纹）</td><td class="mono">continue</td><td class="mono">0</td></tr>
<tr><td class="mono">#2</td><td>相同</td><td class="mono">continue</td><td class="mono">1</td></tr>
<tr><td class="mono">#3</td><td>相同</td><td class="mono">continue</td><td class="mono">2</td></tr>
<tr><td class="mono">#4</td><td>相同</td><td class="mono">continue</td><td class="mono">3</td></tr>
<tr class="stop"><td class="mono">#5</td><td>相同（3 ≥ 默认阈值 3）</td><td class="mono">needs_attention</td><td class="mono">3</td></tr>
</table>
<div class="takeaway">指纹 = SHA-256(pendingOrchestration + verification + criteria 的 id/status)。fingerprint 相同只是输入条件，continue 分支才会把计数 +1。</div>
<div class="note">真实出处：packages/nexum-core/src/goal-supervisor.ts:19-42；测试断言 expect(calls.value).toBe(5)</div>
</div></body></html>`
await renderTemplate(tableHtml, '05-no-progress-table', { width: 1120, height: 1000 }, '#stage')

await renderTemplate(withDefaults(cardTemplate, {
  mode: 'compare',
  leftStyle: 'bad',
  rightStyle: 'good',
  kicker: '高潮验证 · 真实回归测试输出',
  title: '模型每次都喊“完成了”，验收器说了算',
  leftLabel: '没有外部验收时',
  leftTag: '自述即终点',
  leftLines: [
    '模型第 1 轮输出 completed',
    '直接发布 session.completed',
    '没有 evidence，没有 goalVerified',
    '目标本身可能是 blocked 或根本没动',
  ],
  rightLabel: '验收器接管之后',
  rightTag: '真实测试断言',
  rightLines: [
    '模型每次 prompt() 都 yield { type: "completed" }',
    '第 1 次 verify → incomplete（还有测试未通过）',
    'journal 决策序列: ["continue", "completed"]',
    '第 2 次 verify → passed（evidence: ["bun test"]）',
    '终态: goalVerifiedCompletion = true',
  ],
  takeaway: '本地实跑：bun test goal-supervisor-runtime / goal-admission / permission → 22 pass，0 fail，63 expect() calls',
}), '07-repro-output', { width: 1120, height: 1400 }, '#stage', true)

const pitHtml = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #eef3f8; font-family: "PingFang SC", "Hiragino Sans GB", sans-serif; }
#stage { width: 1120px; padding: 40px 44px 36px; background: #f7f9fc; }
.kicker { display: inline-block; background: #2563eb; color: #fff; font-size: 20px; font-weight: 700; padding: 8px 18px; border-radius: 999px; }
h1 { font-size: 36px; color: #111827; margin: 20px 0 28px; }
.grid { display: grid; grid-template-columns: 1fr 1fr; gap: 22px; }
.card { background: #fff; border-top: 8px solid #f59e0b; border-radius: 16px; padding: 24px 26px; box-shadow: 0 6px 24px rgba(15,23,42,.07); }
.card h2 { font-size: 27px; color: #111827; margin-bottom: 14px; }
.card p { font-size: 21px; line-height: 1.55; color: #374151; }
code { font-family: Menlo, monospace; background: #f3f4f6; padding: 2px 6px; border-radius: 6px; font-size: 19px; color: #b91c1c; }
.takeaway { margin-top: 24px; background: #1e293b; color: #f8fafc; padding: 20px 24px; border-radius: 14px; font-size: 23px; font-weight: 700; line-height: 1.45; }
</style></head><body><div id="stage">
<span class="kicker">接入实战 · 源码核对过的 4 个坑</span>
<h1>想把目标模式接进自己的 Agent，先看这四条</h1>
<div class="grid">
<div class="card"><h2>1. goalMode ≠ 持久化 Goal</h2><p>它是 Session 上的执行策略开关，默认 <code>false</code>。创建 Goal 的 API 也不会顺手改 goalMode；两者独立。</p></div>
<div class="card"><h2>2. Goal 路由不直接拉模型</h2><p><code>POST .../goals</code> 只写 goalStore；<code>/resume</code> 只更新状态并生成 executionID。要触发执行，仍需走 Session 的 prompt 准入。</p></div>
<div class="card"><h2>3. /verify 可外部写 passed</h2><p>实验性 <code>/verify</code> 接收请求体里的 <code>passed: true</code> 直接置 completed，不调用 goalVerifier。别把它当自动验收证明。</p></div>
<div class="card"><h2>4. criteria 是整批刷状态</h2><p>当前 beforeTerminal 按整体验收结果给所有 criterion 统一赋 passed / pending / failed；逐项判断要放进 verifier 内部。</p></div>
</div>
<div class="takeaway">最小可用闭环：goalMode: true + 显式 successCriteria + 自定义 goalVerifier（跑测试/查文件/读真实结果）+ 订阅 goalVerified 事件。</div>
</div></body></html>`
await renderTemplate(pitHtml, '08-api-pitfalls', { width: 1120, height: 1000 }, '#stage')

let cover = coverTemplate
  .replace('</style>', '.stack{right:150px!important;transform:translateY(-50%) perspective(900px) rotateX(48deg) rotateZ(-38deg) scale(0.82)!important}.brand{display:none!important}</style>')
  .replace('<div class="pill">架构拆解</div>', '<div class="pill">源码破案</div>')
  .replace('NEXUM-AI · AGENT RUNTIME', 'NEXUM-AI · GOAL MODE')
  .replace(/<div class="title">[\s\S]*?<\/div>\s*\n\s*<div class="points">/, '<div class="title">Agent 说<span class="hl">做完了</span><br><span class="q">谁说完成才算数</span></div>\n\n  <div class="points">')
  .replace('<div class="pt"><b>为什么</b>分层</div>', '<div class="pt"><b>终态</b>拦截</div>')
  .replace('<div class="pt"><b>怎么</b>分层</div>', '<div class="pt"><b>业务</b>验收</div>')
  .replace('<div class="pt"><b>带来</b>什么</div>', '<div class="pt"><b>自动</b>续跑</div>')
  .replace('<div class="pt"><b>怎么</b>用</div>', '<div class="pt"><b>无进展</b>熔断</div>')
  .replace('<span>呈现</span>', '<span>契约</span>')
  .replace('<span>协议</span>', '<span>拦截</span>')
  .replace('<span>运行</span>', '<span>验收</span>')
  .replace('<span>实现</span>', '<span>熔断</span>')
  .replace('Nexum-AI 六层分家实录', 'Nexum 目标模式源码拆解')
await renderTemplate(cover, 'cover', { width: 1125, height: 480 }, null)

const squareCss = `<style>
body { width:1080px!important; height:1080px!important; }
.cover { width:1080px!important; height:1080px!important; }
.tag { left:72px!important; top:80px!important; }
.title { left:72px!important; top:210px!important; font-size:88px!important; line-height:1.32!important; }
.points { left:72px!important; bottom:90px!important; display:grid!important; grid-template-columns:1fr 1fr; gap:20px!important; width:936px; }
.stack { display:none!important; }
.brand { left:72px!important; right:auto!important; bottom:36px!important; }
</style>`
const square = cover.replace('</head>', `${squareCss}<style>.brand{display:block!important;left:72px!important;right:auto!important;bottom:auto!important;top:560px!important;font-size:36px!important;color:rgba(255,255,255,.85)!important;}</style></head>`).replace('Nexum 目标模式源码拆解', '把“完成权”从模型手里收回来')
await renderTemplate(square, 'cover-square', { width: 1080, height: 1080 }, null)

await browser.close()
