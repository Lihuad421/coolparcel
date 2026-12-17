# CoolParcel · 城市步行可达性实验室

**Plan the last walk to a public facility.** A local-first studio for constrained routing, capacity allocation and small-budget facility placement across multiple scenarios. One Rust kernel powers both an offline browser application and a headless CLI.

[![Rust, WebAssembly and UI](https://github.com/Lihuad421/coolparcel/actions/workflows/verify.yml/badge.svg)](https://github.com/Lihuad421/coolparcel/actions/workflows/verify.yml)
[![License MIT](https://img.shields.io/badge/license-MIT-197352)](LICENSE)

![CoolParcel 工作台](docs/studio.svg)

地图上看起来很近的场馆，可能隔着一座检修的桥，也可能只剩下 30 个名额。CoolParcel 在每条路段上同时计算步行时间和日晒负担，对可以抵达的场馆做容量分配，再比较有限预算下不同选址组合能承受的最差情景。

## 试一次规划

使用 Node.js 22.14+、npm 和带 `wasm32-unknown-unknown` 目标的 Rust 1.90+。也可以在 [Actions](https://github.com/Lihuad421/coolparcel/actions/workflows/verify.yml) 最近成功运行中下载 `coolparcel-offline`。

```sh
rustup target add wasm32-unknown-unknown
npm ci
npm test
```

双击 `dist/index.html`。页面内含地图、样例、字体、计算内核和独立 Worker，无须接入地图服务或填写密钥。

1. 点开「长堤花园」。316 人在两个场馆之间分流。去锦绣活动室时，切换「综合」和「最快」观察时间与日晒负担的变化。
2. 选择「桥梁检修」，两座桥与临时用于施工的体育馆将关闭。切换「人流」查看分配人数，或用路障工具在地图上重新开放一段路。
3. 调整「更多参数」里的预算或遮阴权重，再点「优化选址」。在散点图选择一组方案，对比三种情景和现状，确认后应用到地图。
4. 在「路网数据」筛选未满足的社区、满载的场馆和封闭的路段。调整容量或需求并重算，用 `Ctrl/⌘ + Z` 撤销。
5. 通过「评估报告」导出 PDF。右上角的本机快照以独立版本保存。跨设备请另存完整 GeoJSON，浏览器在 `file:` 地址下的存储策略可能不同。

## 能复现的数字

清汀市是专门为此项目生成的**虚构城区**。352 个路口，684 条双向路段，24 个社区共 8,157 人，8 处现有场馆和 9 处候选点。步行上限 720 秒，日晒负担上限 462 指标秒，遮阴权重 48%。预算为 85 个抽象建设点，最多增加 3 处。

| 方案 | 点数 | 晴日午间 | 强日晒 | 桥梁检修 | 三者最低 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 只用现有场馆 | 0 | 7,050 | 6,135 | 6,090 | 6,090 |
| 初始选址 | 63 | 7,404 | 6,704 | 6,921 | 6,704 |
| 绿荫学校、东桥书房、朝晖邻里站 | 84 | 7,693 | 7,314 | 7,360 | 7,314 |

表中人数是独立情景分配的结果。每一列可能服务不同的人。增长来自这份示例的规则与参数，不能外推成真实城市的建设收益。

## 自动化分析

```sh
node dist/plan.mjs --demo
node dist/plan.mjs --demo project > city.geojson
node dist/plan.mjs city.geojson plans > options.csv
node dist/plan.mjs city.geojson recommended > next.geojson
node dist/plan.mjs next.geojson routes > walks.geojson
node dist/plan.mjs next.geojson allocations > details.csv
```

`summary` 为默认输出，含基线、排序和建议组合。`project` 和 `recommended` 生成可重新导入的完整项目。`routes` 只包含分配到的路径。输入错误在标准错误流中报告，退出码为 2。请使用 UTF-8 保存输出。详见[数据规范与小型示例](docs/topology.md)。

## 从一次点击到一条可复核的路径

```mermaid
flowchart LR
  A[GeoJSON 或本机快照] --> B[TypeScript 结构与拓扑检查]
  B --> C[带历史记录的 Case]
  C --> D[专用 Worker 或 Node]
  D --> E[Rust · WebAssembly]
  E --> F[双指标非支配路径]
  F --> G[带容量的最小费用最大流]
  G --> H[三情景选址枚举]
  G --> I[路径和容量复核]
  H --> J[方案比选]
  I --> K[地图 / 报告 / CSV]
```

- **路径**　`kernel/routes.rs` 在每个路口保留时间和日晒都未被其他路径同时压过的标签，带前驱重建完整道路序列。详情模式保留超出日晒限额的步行证据，帮助区分日晒超限与超时。只需无台阶路线的社区会排除有台阶的路段和场馆。
- **分配**　`kernel/assignment.rs` 把社区到场馆的可行关系转成二分流网络。先最大化流量，重点社区优先时再尽可能满足该组，最后降低加权成本。代价使用 64 位整数。反向边允许撤回较早的分配，防止先到先得挤掉唯一选择。
- **选址**　`kernel/planning.rs` 只建三张路径表。枚举满足预算和数量的全部子集，包括不建设。在最差总覆盖相同的情况下，依次比较最差重点覆盖（可关闭）、三情景覆盖之和、较少投入、较低出行成本、较小掩码。
- **核验**　`src/bridge.ts` 在 Wasm 外重走已分配的路径，核对通行条件、耗时、日晒、每个场馆容量与总数。Rust 通过长度受限的整数帧通信，错误会阻止导出过期结果。前端更改参数时终止旧计算。
- **制图**　`src/cartography.ts` 使用程序生成的建筑、河岸、公园和标签避让。导入其他几何数据时仅显示其路网。画面里的建筑和树木不参与求解。

## 边界与验证

模型按静态需求计算，可分流到多处场馆。没有建模排队、个体行为、路段人流容量或实时天气。每段步行秒数为 `ceil(100 × 长度米 / 步速厘米每秒) + 等待秒数`。日晒负担为 `ceil(步行秒数 × (1 − 0.8 × 遮阴比例) × 情景系数)`，强日晒系数为 1.3，其余为 1。该指标供方案比较使用，未经人体或气象校准，不能用作安全暴露阈值或个人出行建议。

路网规模上限、候选点数和标签扩展量都有硬限制。超过边界会明确返回失败。没有把截断搜索当作最优结果。浏览器会在单次计算超过 30 秒时允许重试或撤销。

```sh
cargo fmt --check
cargo clippy --locked --all-targets -- -D warnings
npm test
```

Rust 单测在小规模图上独立枚举简单路径和人口分配，检查双指标路径前沿、余量回退、重点优先与资源约束。Node 测试直接实例化编译后的 Wasm，逐一重算样例的 67 组 × 3 个情景，也检查畸形拓扑、坐标往返、CSV、命令行和图层守恒。

## 来源与许可

本项目的城区、交互和求解代码由本仓库独立设计与实现，开发过程中使用了 AI 辅助。算法使用公开的图论与网络流方法。地图无需第三方瓦片。技术接口参考 [Rust WebAssembly 目标](https://doc.rust-lang.org/stable/rustc/platform-support/wasm32-unknown-unknown.html) 与 [GeoJSON RFC 7946](https://www.rfc-editor.org/rfc/rfc7946)。图标来自 [Lucide](https://lucide.dev/guide/react)，DM Sans 经 Fontsource 提供。第三方许可收录于应用「使用帮助」中。

[MIT](LICENSE) · Contributions welcome. For a solver bug, a minimal synthetic GeoJSON and the expected assignment are especially useful. Please remove actual addresses and personal records before sharing a test case.
