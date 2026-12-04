# Touchline Lab — 当前 Kiro 开发交接

> **最新复核，2026-11-29：** 门将修复已通过独立验证：282 项测试通过、4 项诊断跳过，前后端构建通过。自托管文件与发布包已准备。接下来只修上线验收等待过短和回滚目录覆盖两处问题，参见[当前复核](SELF_HOSTED_RELEASE_REVIEW_2026-11-29.md)与[更新后的 Kiro 任务](KIRO_JUDGE_DEMO_PROMPT.md)。修完后重新打包；真实镜像、Caddy 和上线流程仍待验证。下方旧任务不要求重做。

> **最新服务器状态，2026-11-29：** 已检查腾讯云香港服务器：Ubuntu 24.04、2 核 2 GB、Docker/Compose、Caddy。按用户授权，B2B 和 DormChef 旧站点已备份并停用，DNS、文件和数据库保留。详情及恢复方法见[自有服务器部署方案](SELF_HOSTED_DEMO_PLAN.md)。Touchline 尚未部署，待确定子域名并核实续费状态；下方门将修正与打包工作继续有效。Fly 方案仅为历史。

> **2026-11-28 当前阶段（发布候选复核）：** 前两组误拒已修复，Fly 模板和运行手册已准备；独立复核通过 271 项测试（另 4 项诊断跳过）及前后端构建。新发现门将带球速度上界 5/6 m/s 不一致，可误拒一个实际能完成的方案。使用[评委体验版 Prompt 顶部的最新补充](KIRO_JUDGE_DEMO_PROMPT.md)，参见[本轮审查](JUDGE_RELEASE_REVIEW_2026-11-28.md)。只修正这一小处及发布说明/打包差异，然后取得具体发布授权。用户的密码保护范围与 $10 内月预算目标保持不变。

> **2026-11-28 前次复核（历史）：** 222 项测试基线与当时发现的三项问题保留在 [REVIEW_2026-11-28.md](REVIEW_2026-11-28.md) 和 [KIRO_PREDEPLOY_PROMPT.md](KIRO_PREDEPLOY_PROMPT.md)，不再作为待重做任务。

> **2026-11-26 当前阶段：** A–C 主要布局已实现，完整验收及 D 仍有缺口。请继续在 `touchline-lab` 使用[收尾与验收 Prompt](KIRO_FINISH_PROMPT.md)，参见[独立核对记录](REVIEW_2026-11-26.md)。下面 11 月 25 日的改版说明保留为范围参考，不要求重做已完成页面。

> **2026-11-25 最新决定：沿用现有项目，接下来由 Kiro 做前端改版和真实联调。** 当前项目是 `touchline-lab`；独立全量重写路线不再采用。使用[下一阶段 Prompt](KIRO_NEXT_PROMPT.md)和[实施任务](../superpowers/plans/2026-11-25-kiro-frontend-refresh.md)。任务 5 已由 Kiro 实现，下一轮保留它并验证浏览器与真实模型表现。

本交接在原型阶段以 AI 辅助方式整理；Kiro 已发生的开发见 [工作日志](../kiro-work-log.md)。新阶段计划是待实现任务，不是完成记录。历史测试结果也不替代新阶段验证。

## 最推荐的使用方式

1. 在 **Kiro IDE 中打开整个 `touchline-lab` 项目文件夹**，不要只打开本文件。
2. 可以继续当前 Kiro 聊天，将 [KIRO_JUDGE_DEMO_PROMPT.md](KIRO_JUDGE_DEMO_PROMPT.md) 全文粘贴进去；新聊天也可读取同一项目恢复上下文。
3. 让 Kiro 阅读项目根目录 `.kiro/steering/` 与 `.kiro/specs/touchline-lab/`。这些文件已经准备好，无需自己重新组织。
4. 核对当前基线后，修正最新审查中的生成检查误判，再准备单实例评委体验版配置。前端改版、用量统计和生产 QA 已完成的工作继续保留。
5. 环境密钥保留在项目根目录 `.env.local`。同一台电脑继续开发可沿用已有文件；压缩包不包含密钥，在另一台电脑需要自行配置 `DEEPSEEK_API_KEY`。

**你只需要粘贴一份启动 prompt，其余材料让 Kiro 在项目内读取。** 若 Kiro 的对话界面支持文件引用，也可以同时引用 `.kiro/specs/touchline-lab/requirements.md`、`design.md`、`tasks.md` 和视觉文档；不需要把所有文档反复复制进聊天。

本项目默认是本地网页。当前可复现命令：

```sh
npm ci
npm test
npm run build
npm run dev
```

打开开发服务器实际输出的地址并进入 `/#scenario`。`npm ci` 仅在需要安装依赖时执行；不要覆盖现有 `.env.local`。原始交接时验证了 189 项测试；用户随后转述 Kiro 任务 5 后为 203 项测试通过。两者都不是本次文档更新时重新运行的结果，详情见 [CURRENT_STATE.md](CURRENT_STATE.md)。

## 当前工作区与历史备选

以本地 `touchline-lab` 的当前文件为准，不要用旧压缩包覆盖它。`touchline-lab-kiro` 和此前的重写规格包保留作备选资料，当前不执行。浏览器里的案例继续保留；换电脑时仍需显式导出/导入，复制源码不会搬走浏览器数据。

## 材料地图与阅读顺序

| 文件 | 用途 |
| --- | --- |
| [KIRO_JUDGE_DEMO_PROMPT.md](KIRO_JUDGE_DEMO_PROMPT.md) | 当前应粘贴的定向修正与评委体验版准备指令 |
| [JUDGE_DEMO_PLAN.md](JUDGE_DEMO_PLAN.md) | 选定发布范围、建议配置、费用估算与发布边界 |
| [KIRO_NEXT_PROMPT.md](KIRO_NEXT_PROMPT.md) | 历史前端改版与联调指令 |
| [前端阶段任务](../superpowers/plans/2026-11-25-kiro-frontend-refresh.md) | 三页改版、真实模型和浏览器验收的实施顺序 |
| [requirements.md](../../.kiro/specs/touchline-lab/requirements.md) | 用户、范围、页面、交互、必须满足的行为 |
| [design.md](../../.kiro/specs/touchline-lab/design.md) | 数据模型、AI 边界、模拟、反例、接口、保存逻辑 |
| [tasks.md](../../.kiro/specs/touchline-lab/tasks.md) | 逐阶段开发与验收任务；不是虚构的 Kiro 完工记录 |
| [VISUAL_REFERENCE.md](VISUAL_REFERENCE.md) | 截图、配色、字体、布局、允许变化和禁止退化的部分 |
| [AI_BEHAVIOR.md](AI_BEHAVIOR.md) | 每个 AI 环节的输入、输出、约束、纠错与真实性要求 |
| [ACCEPTANCE.md](ACCEPTANCE.md) | 可操作验收、坏结果场景、三分钟演示脚本 |
| [CURRENT_STATE.md](CURRENT_STATE.md) | 已实现内容、真实边界、源代码地图、需要继续做的工作 |
| [examples/coach-input.json](examples/coach-input.json) | 文本与手动摆位的具体输入；不保证某个战术获胜 |
| [examples/acceptance-scenarios.json](examples/acceptance-scenarios.json) | 不同位置、澄清、冲突和对照场景 |

阅读冲突时：用户的新要求优先；其次是这套日期为 2026-11-25 的交接规格；再看当前源代码确认实际状态。旧 `docs/design.md`、旧验证截图与历史计划只作背景，不能用旧页面名覆盖新流程。截图中的结果数字是某次案例，不是要写死的产品内容。

## 不希望 Kiro 改丢的东西

- 这是**足球局部决策训练工具**，不是整场胜负预测，也不是泛用聊天机器人。
- 文字和可拖动战术板共同输入；教练不用先把情景写成结构化表单。
- 主线只突出 **Set the situation → Test the options → Build a practice**。
- Frankenstein 核心是 **AI 生成可执行足球方案 × 软件性质测试/反例缩减 × 球员决策训练**。
- AI 必须真实生成和修订方案；确定性代码负责模拟、规则和证据，不能让 AI 编造测试结果。
- 足球、夜场、球衣、聚光灯、压缩大标题、荧光绿按钮构成视觉气质；同时保持清晰、少字、能马上看懂下一步。
- 不保证传中永远胜过内切。教练要训练的是识别条件，而不是背一个预定答案。

## 关于 Kiro 与比赛

本包采用 Kiro 官方的 requirements/design/tasks 三文件结构，并在 `.kiro/steering/` 保留项目约束。参见 [Kiro Specs](https://kiro.dev/docs/specs/) 与 [Kiro Steering](https://kiro.dev/docs/steering/)。

2026-11-25 核对的 [Kiroween 官方规则](https://kiroween.devpost.com/rules) 要求实际使用 Kiro 开发，提交可运行应用、公开 GitHub 源码与开源许可证，保留根目录 `.kiro`，并说明 Kiro 如何参与。Frankenstein 对应不同技术的实质结合。此处只列与交接直接相关的要求，提交前重新核对官网。

将来记录 Kiro 真正完成的改动、测试和设计决定。复制本包不等于已经使用 Kiro，已有原型阶段的工作也不应改名成为 Kiro 工作。包内未选择新的开源许可证、未发布仓库、未部署公开服务。
