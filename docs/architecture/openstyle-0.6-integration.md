# GeoStyle Agent × OpenStyle 0.6 集成边界

## 当前真实链路

即刻创作不再使用 Studio 私有的 `OpenStyleMapBundle.entries[].model` 作为另一套样式协议。当前链路是：

```text
真实 VectorSource
  ↓ profileVectorSource
LayerProfile[]（来源、字段样本、置信度、localOnly）
  +
CartographyIntent（用户请求、媒介、受众、视觉约束）
  ↓ Cartography Agent / preset
OpenStyle 0.6（整图 root + layers[].selector + layers[].style）
  ↓ @openstyle/adapter
能力协商（native / emulated / unsupported）
  ↓ @openstyle/openlayers
真实 StyleFunction
  ↓ OpenLayers rendercomplete
CartographyRenderArtifact + lineage
```

RenderArtifact 血缘记录：

- OpenStyle schema version；
- intent ref；
- validator / compiler；
- adapter id 和目标；
- 原生与模拟能力；
- source snapshot、style model 名称、Agent run id。

Agent 工具 schema 不允许产生当前 OpenLayers 适配器明确不支持的 `maxDisplacement`、`group`、`autoWrap`。如果样式仍要求未声明能力，编译直接失败，不生成“看起来成功”的降级地图。

## 本地项目迁移

读取项目时会把历史结构：

```text
entries[].sourceLayers + entries[].model
```

迁移为：

```text
layers[].selector.sourceLayers + layers[].style
```

同时补齐 `schemaVersion`、`name`、结构化 `CartographyIntent` 和 `intentRef`。迁移后重新执行 OpenStyle schema 校验；损坏记录不会被伪装成有效项目。

## 仓库与发布边界

- OpenStyle 领域包和适配器只在 OpenStyle 主仓开发。
- Studio 的 `vendor/openstyle` 只保存可复现安装的构建产物，不是源代码副本。
- 后续适配器继续进入 OpenStyle `packages/<adapter>`。

## 尚未统一的部分

专业工作台仍是成熟的 GeoServer 单图层流程：

```text
GeoServer layer → StyleModel → SLD → WMS preview → guarded publish
```

它已通过应用级 `CartographyAdapter` 隔离 GeoServer API，但状态根仍是单图层 `StyleModel`。下一阶段应把选中图层作为整图 OpenStyle 的一个 layer，随后增加整图 SLD 编排和结构化 `ReviewReport → RepairPatch` 执行器。迁移完成前，两条链路共享领域契约但不宣称已经共享全部运行时状态。
