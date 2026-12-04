# Public distribution note — December 3, 2026

This public source omits the Metrica derivative and importer discussed in the historical notes below. The coaching workflow uses synthetic recorded examples. See [asset credits](ASSET_CREDITS.md) for the included assets and licenses.

# 数据和依赖来源

## 数据

`public/data/metrica-example.json` 的位置观察和由此前观察计算的速度，来自 Metrica Sports 提供的 [sample-data 仓库](https://github.com/metrica-sports/sample-data)。具体文件：

- `data/Sample_Game_1/Sample_Game_1_RawTrackingData_Home_Team.csv`
- `data/Sample_Game_1/Sample_Game_1_RawTrackingData_Away_Team.csv`
- 时刻与焦点参考 `data/Sample_Game_1/Sample_Game_1_RawEventsData.csv` 的第 43132 帧事件。

提取时间：2026-11-16；场长 105 米，宽 68 米；坐标原点在左上角。源数据匿名，没有恢复真实姓名、俱乐部或比分。此数据遵循源仓库的使用说明，本项目代码许可不替第三方授予数据权利。

`src/data/scenarios.ts` 为人工构造的教学场景，所有时间和比分也属于构造情境。

## 软件

- React、Vite、TypeScript、Vitest：界面、构建和测试。
- fast-check：运行期反例生成、缩减和复现，不只是测试依赖。
- Lucide：界面图标。

各依赖的许可保留在其 npm 包中，版本固定于 package-lock.json。

## 方法参考

[Friends of Tracking / LaurieOnTracking](https://github.com/Friends-of-Tracking-Data-FoTD/LaurieOnTracking)用于了解 Metrica 的字段与坐标约定，以及空间/到达时间分析的背景。本项目是简化的局部运动与几何评分实现，不声称复现或达到专业的空间控制模型准确度。
