# picgo-plugin-unique

PicGo 图片去重上传插件。它注册一个名为 `unique` 的 Uploader，在真正的图床 Uploader 前先判断图片是否已经上传过；如果命中缓存，直接返回上次的 URL，不再重复上传。

## 功能

- 包装真实 Uploader：选择 `unique` 作为当前图床，再在插件配置里选择真正执行上传的 Uploader。
- 固定使用 `hash-wasm` 的 xxHash3-128 内容 hash 作为缓存 key，不需要选择 hash 模式。
- 支持两种缓存检查时机：
  - Transform 后、beforeUpload 前：命中后直接移出上传队列，释放图片缓冲区，跳过后续 beforeUpload、uploader 和 afterUpload。
  - beforeUpload 后、uploader 前：适合 beforeUpload 会按配置改图的插件，先让 beforeUpload 完成，再判断缓存。
- 批量上传时保留原始顺序：重复图片直接补回缓存 URL，非重复图片交给真实 Uploader。
- 如果本批次全部命中缓存，会直接跳过真实 Uploader。
- 支持快捷键临时启用/关闭去重，默认：
  - Windows/Linux：`Ctrl+Shift+D`
  - macOS：`Command+Shift+D`
- PicGo GUI 插件菜单支持清空缓存。
- 缓存使用独立 JSON 文件保存，插件启动时会提前加载到内存，上传查重时不反复读取本地 JSON 文件。

## 使用方式

1. 在 PicGo 中安装并启用本插件。
2. 进入图床设置，选择 `Unique / 图片去重`。
3. 在 `unique` 的配置中选择真正执行上传的 Uploader，例如 `github`、`smms`、`qiniu` 等。
4. 如果目标 Uploader 配了多套配置，`目标 Uploader 配置名` 留空会使用该 Uploader 当前首选配置；也可以填配置名或配置 ID 强制使用指定配置。
5. 选择缓存检查时机。
6. 正常上传图片即可。

缓存不会写入 PicGo 配置文件。插件默认会在 PicGo 数据目录下创建 `picgo-plugin-unique/cache.json`；如果无法推断 PicGo 数据目录，则使用当前运行目录。也可以通过 `cacheJsonPath` 指定 JSON 文件路径。

插件启动时会把 JSON 里的缓存记录一次性加载到内存 Map，上传时直接用内存 Map 判断是否重复；新上传成功、裁剪缓存或清空缓存时才会写回 JSON。这样缓存量较大时不会拖慢 PicGo 配置读写，也避免每张图片都反复读写本地 JSON 文件。

包装真实 Uploader 时，插件只在本次上传的运行时上下文里读取目标配置，不会持久切换 PicGo 当前图床，也不会改写隐藏系统图床等 PicGo 全局设置。

对于会读取当前 active config 的插件，`unique` 会同时提供 `ctx.getConfig` 与 `ctx.uploaderConfig.getActiveConfig()` 的运行时配置镜像，确保真实 Uploader 能读取目标配置。真实 Uploader 上传前后，如果存在同名 `beforeUploadPlugins` / `afterUploadPlugins`，`unique` 会在目标 Uploader 上下文里主动执行它们，再缓存最终 URL；这用于兼容在 beforeUpload 改图或在 afterUpload 生成最终 URL 的插件，不是针对某个插件硬编码。缓存隔离也会包含 active config ID，避免同一个 Uploader 的不同配置互相复用 URL。

## 配置项

| 配置 | 说明 |
| --- | --- |
| `targetUploader` | 真正执行上传的 Uploader |
| `targetConfigName` | 目标 Uploader 的配置名或配置 ID，留空使用当前首选配置 |
| `cacheCheckStage` | 缓存检查时机：`beforeUpload` 或 `beforeUploader` |
| `scopeByUploader` | 是否按真实 Uploader 隔离缓存，默认开启 |
| `strictCacheByUploaderConfig` | 是否严格按真实 Uploader 的不同配置隔离缓存，默认开启 |
| `maxCacheEntries` | 最大缓存条数，默认 5000，`0` 表示不限制 |
| `cacheJsonPath` | JSON 缓存文件路径，留空使用默认位置 |

## 注意

缓存内部会分开保存 `uploader`、`uploaderConfigKey` 和图片 `key`。图片 `key` 固定为 xxHash3-128。`uploaderConfigKey` 来自目标 Uploader 的 active config ID/名称；关闭 `strictCacheByUploaderConfig` 后，同一 Uploader 的不同配置会共享缓存。

缓存文件是 JSON 数组，每条记录只保存 `uploader`、`uploaderConfigKey`、`key`、`url` 和 `cachedAt`。插件启动后缓存常驻内存，命中判断不会访问磁盘。
