# 在当前项目继续使用 Kiro

**2026-11-25 最新决定：沿用现有代码，由 Kiro 完成前端改版与后续联调。** 打开当前 `touchline-lab`，在 Kiro 聊天中粘贴[下一阶段 Prompt](kiro-handoff/KIRO_NEXT_PROMPT.md)，执行[前端改版与联调任务](superpowers/plans/2026-11-25-kiro-frontend-refresh.md)。保留任务 5；不要切换到 `touchline-lab-kiro` 从零搭建。

**2026-11-25：用户已决定转到 Kiro 开发。完整交接包已更新到当前原型。**

请从 [交接使用说明](kiro-handoff/START_HERE.md) 开始。原始完整启动 prompt 保留为历史参考，当前以新的阶段 Prompt 为准。在 Kiro 中打开整个 touchline-lab 项目，以便读取源代码、视觉资产和 .kiro 规格。

当前主线是 **Set the situation → Test the options → Build a practice**，包含自然语言与可拖动战术板输入，以及可见的软件测试工作台。旧的四页/六个平级页面操作说明已不再是当前导航规范。

- 产品需求：[requirements.md](../.kiro/specs/touchline-lab/requirements.md)
- 架构与数据：[design.md](../.kiro/specs/touchline-lab/design.md)
- 分阶段任务：[tasks.md](../.kiro/specs/touchline-lab/tasks.md)
- 视觉参考：[VISUAL_REFERENCE.md](kiro-handoff/VISUAL_REFERENCE.md)
- AI 行为：[AI_BEHAVIOR.md](kiro-handoff/AI_BEHAVIOR.md)
- 验收与演示：[ACCEPTANCE.md](kiro-handoff/ACCEPTANCE.md)
- 已实现内容、边界与代码地图：[CURRENT_STATE.md](kiro-handoff/CURRENT_STATE.md)

原型和本交接文档在 Kiro 接手前以 AI 辅助方式完成；后续由 Kiro 实际进行的开发应单独、如实记录。仅复制 .kiro 文件不代表已经使用 Kiro 开发。密钥保留在本地 .env.local，不包含在便携交接包中。
